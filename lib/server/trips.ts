import { asActor, asSystem, elevate, restrict, type Actor, type Db, type Q } from "./db.ts";
import { sha256, token } from "./crypto.ts";
import { normalEmail } from "./auth.ts";
import { readDraft } from "../draft.ts";
import type { Itinerary } from "../itinerary.ts";
import { countryByCode, type Location } from "../geo.ts";
import { purposes } from "../visa/form.ts";
import { statusLabel, type Status } from "../visa/case.ts";

export class Denied extends Error {}
export const inviteDays = 7;

// Serialize roster and private fact changes with a checkout snapshot. This
// does not require giving travelers UPDATE permission on another adult's rows.
export async function lockTripChanges(q: Q, trip: string) {
  await q.query("select pg_advisory_xact_lock(hashtextextended($1::uuid::text, 0))", [trip]);
}

// Only the route, planning preferences and an edited day plan are accepted. Traveler identity,
// checklist progress, consent and approvals are never read from a draft.
export type ImportInput = { draft: unknown; confirmFrom?: boolean; confirmTo?: boolean };
export function parseImport(input: ImportInput) {
  let raw: string;
  try {
    raw = JSON.stringify(input.draft);
    if (raw.length > 400000) return null;
  } catch {
    return null;
  }
  let d;
  try {
    d = readDraft(raw, false);
  } catch {
    return null;
  }
  const t = d.trip;
  const from = t.from ?? (input.confirmFrom ? (d.confirm.from ?? null) : null);
  const to = t.to ?? (input.confirmTo ? (d.confirm.to ?? null) : null);
  const rawStops = (input.draft as { trip?: { stops?: unknown[] } })?.trip?.stops;
  if (!from || !to || from.id === to.id || (rawStops && (!Array.isArray(rawStops) || rawStops.length !== t.stops.length))) return null;
  return {
    from,
    to,
    stops: t.stops,
    start: t.start || null,
    end: t.end && t.start && t.end >= t.start ? t.end : null,
    budget: Math.round(Math.min(t.budget, 1_000_000) * 100),
    pace: t.pace,
    themes: [...t.themes],
    // Present only when the traveler edited the starter plan for this route.
    ...(t.itinerary?.rev ? { itinerary: t.itinerary } : {}),
  };
}
export type TripInput = NonNullable<ReturnType<typeof parseImport>> & { itinerary?: Itinerary };

const leg = (trip: string, i: number, kind: string, p: Location) => [
  trip,
  i,
  kind,
  p.id.slice(0, 80),
  p.name.slice(0, 120),
  p.code,
  p.kind,
  p.detail?.slice(0, 120) ?? null,
];
export async function createTrip(db: Db, actor: Actor, input: TripInput, imported = false) {
  for (const p of [input.from, input.to, ...input.stops])
    if (!countryByCode(p.code)) throw new Denied("Unknown place");
  return asActor(db, actor, async (q) => {
    const title = input.from.name + " to " + input.to.name;
    const trip = (
      await q.query<{ id: string }>(
        `insert into trips (created_by, title, start_date, end_date, budget_minor, pace, themes, imported)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [actor.accountId, title.slice(0, 120), input.start, input.end, input.budget, input.pace, input.themes, imported],
      )
    ).rows[0].id;
    await q.query("insert into memberships (trip_id, account_id, organizer, traveler) values ($1, $2, true, true)", [
      trip,
      actor.accountId,
    ]);
    const places = [input.from, ...input.stops, input.to];
    for (let i = 0; i < places.length; i++)
      await q.query(
        "insert into trip_legs (trip_id, position, kind, place_id, place_name, country_code, place_kind, detail) values ($1,$2,$3,$4,$5,$6,$7,$8)",
        leg(trip, i, i === 0 ? "origin" : i === places.length - 1 ? "destination" : "stop", places[i]),
      );
    if (input.itinerary) {
      await elevate(q);
      await q.query("insert into itineraries (trip_id, rev, plan) values ($1, $2, $3)", [
        trip,
        input.itinerary.rev,
        JSON.stringify(input.itinerary),
      ]);
      await restrict(q);
    }
    await q.query(
      "insert into events (actor_id, actor_role, trip_id, action, refs) values ($1, 'traveler', $2, $3, '{}')",
      [actor.accountId, trip, imported ? "Imported a trip from this browser" : "Created a trip"],
    );
    return trip;
  });
}

export type Leg = { id: string; placeKind: Location["kind"]; kind: string; name: string; country: string; detail: string | null };
export type CaseSummary = { id: string; status: string; next: string; destination: string; created: string };
export type TripView = {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  budget: number;
  pace: string;
  themes: string[];
  legs: Leg[];
  members: { name: string; you: boolean; organizer: boolean; traveler: boolean }[];
  you: { organizer: boolean; traveler: boolean; sample: boolean };
  details: Details | null;
  cases: CaseSummary[];
  invitations: { email: string; expires: string; organizer: boolean }[];
};
export type Details = {
  passportIssuer: string;
  documentType: string;
  nationality: string;
  residence: string;
  purpose: string;
  hostAddress: string;
  existingPermission: string;
  transit: string[];
};

async function membership(q: Q, actor: Actor, trip: string) {
  return (
    await q.query<{ organizer: boolean; traveler: boolean; sample_fixture: string | null }>(
      "select organizer, traveler, sample_fixture from memberships where trip_id = $1 and account_id = $2 and removed_at is null",
      [trip, actor.accountId],
    )
  ).rows[0];
}
export async function listTrips(db: Db, actor: Actor) {
  return asActor(db, actor, async (q) => {
    const trips = (
      await q.query<{ id: string; title: string; start_date: string | null; end_date: string | null; organizer: boolean; traveler: boolean }>(
        `select t.id, t.title, t.start_date::text, t.end_date::text, m.organizer, m.traveler
         from trips t join memberships m on m.trip_id = t.id and m.account_id = $1 and m.removed_at is null
         where t.deleted_at is null order by t.start_date nulls last, t.created_at`,
        [actor.accountId],
      )
    ).rows;
    const cases = (
      await q.query<{ id: string; trip_id: string; status: string; next_action: string; updated_at: string }>(
        "select id, trip_id, status, next_action, updated_at::text from cases where account_id = $1 order by updated_at desc",
        [actor.accountId],
      )
    ).rows;
    const details = (
      await q.query<{ trip_id: string; passport_issuer: string | null; residence: string | null; purpose: string | null }>(
        "select trip_id, passport_issuer, residence, purpose from traveler_details where account_id = $1",
        [actor.accountId],
      )
    ).rows;
    return trips.map((t) => {
      const mine = cases.filter((c) => c.trip_id === t.id);
      const d = details.find((x) => x.trip_id === t.id);
      const open = mine.find((c) => c.status !== "final-review");
      const next = open
        ? open.next_action
        : t.traveler && !(d?.passport_issuer && d?.residence && d?.purpose)
          ? "Add your passport, residence and visit purpose"
          : "Keep planning your days";
      return {
        id: t.id,
        title: t.title,
        start: t.start_date,
        end: t.end_date,
        organizer: t.organizer,
        next,
        caseId: open?.id ?? null,
      };
    });
  });
}
export async function getTrip(db: Db, actor: Actor, trip: string): Promise<TripView | null> {
  return asActor(db, actor, async (q) => {
    const me = await membership(q, actor, trip);
    if (!me) return null;
    const t = (
      await q.query<Record<string, unknown>>(
        "select id, title, start_date::text, end_date::text, budget_minor, pace, themes from trips where id = $1 and deleted_at is null",
        [trip],
      )
    ).rows[0];
    if (!t) return null;
    const legs = (
      await q.query<{ place_id: string; place_kind: Location["kind"]; kind: string; place_name: string; country_code: string; detail: string | null }>(
        "select place_id, place_kind, kind, place_name, country_code, detail from trip_legs where trip_id = $1 order by position",
        [trip],
      )
    ).rows.map((l) => ({ id: l.place_id, placeKind: l.place_kind, kind: l.kind, name: l.place_name, country: l.country_code, detail: l.detail }));
    // Display names and roles only. No email, details or applications of others.
    const members = (
      await q.query<{ account_id: string; display_name: string; organizer: boolean; traveler: boolean }>(
        `select m.account_id, a.display_name, m.organizer, m.traveler from memberships m
         join accounts a on a.id = m.account_id where m.trip_id = $1 and m.removed_at is null order by m.joined_at`,
        [trip],
      )
    ).rows.map((m, i) => ({
      name: m.display_name || "Traveler " + (i + 1),
      you: m.account_id === actor.accountId,
      organizer: m.organizer,
      traveler: m.traveler,
    }));
    const d = (
      await q.query<Record<string, string | null> & { transit: string[] }>(
        "select passport_issuer, document_type, nationality, residence, purpose, host_address, existing_permission, transit from traveler_details where trip_id = $1 and account_id = $2",
        [trip, actor.accountId],
      )
    ).rows[0];
    const cases = (
      await q.query<{ id: string; status: string; next_action: string; destination_code: string; created_at: string }>(
        "select id, status, next_action, destination_code, created_at::text from cases where trip_id = $1 and account_id = $2 order by created_at",
        [trip, actor.accountId],
      )
    ).rows.map((c) => ({
      id: c.id,
      status: statusLabel[c.status as Status] ?? c.status,
      next: c.next_action,
      destination: c.destination_code,
      created: c.created_at.slice(0, 10),
    }));
    const invitations = me.organizer
      ? (
          await q.query<{ email: string; expires_at: string; organizer: boolean }>(
            "select email, expires_at::text, organizer from invitations where trip_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()",
            [trip],
          )
        ).rows.map((i) => ({ email: i.email, expires: i.expires_at, organizer: i.organizer }))
      : [];
    return {
      id: t.id as string,
      title: t.title as string,
      start: (t.start_date as string | null) ?? null,
      end: (t.end_date as string | null) ?? null,
      budget: (t.budget_minor as number) / 100,
      pace: t.pace as string,
      themes: t.themes as string[],
      legs,
      members,
      you: { organizer: me.organizer, traveler: me.traveler, sample: !!me.sample_fixture },
      details: d
        ? {
            passportIssuer: d.passport_issuer ?? "",
            documentType: d.document_type ?? "",
            nationality: d.nationality ?? "",
            residence: d.residence ?? "",
            purpose: d.purpose ?? "",
            hostAddress: d.host_address ?? "",
            existingPermission: d.existing_permission ?? "",
            transit: d.transit,
          }
        : null,
      cases,
      invitations,
    };
  });
}

export async function saveDetails(db: Db, actor: Actor, trip: string, d: Details) {
  const code = (v: string) => (v && countryByCode(v) ? v : null);
  const docTypes = ["Ordinary passport", "Diplomatic passport", "Official or service passport", "Other travel document"];
  return asActor(db, actor, async (q) => {
    await lockTripChanges(q, trip);
    const me = await membership(q, actor, trip);
    if (!me?.traveler) throw new Denied("Only a traveler on this trip can save their details");
    const purpose = purposes.includes(d.purpose) ? d.purpose : null;
    await q.query(
      `insert into traveler_details (trip_id, account_id, passport_issuer, document_type, nationality, residence, purpose, host_address, existing_permission, transit, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
       on conflict (trip_id, account_id) do update set passport_issuer = $3, document_type = $4, nationality = $5,
         residence = $6, purpose = $7, host_address = $8, existing_permission = $9, transit = $10, updated_at = now()`,
      [
        trip,
        actor.accountId,
        code(d.passportIssuer),
        docTypes.includes(d.documentType) ? d.documentType : null,
        d.nationality === "unknown" ? "unknown" : code(d.nationality),
        code(d.residence),
        purpose,
        purpose === "Visiting family or friends" ? d.hostAddress.trim().slice(0, 180) || null : null,
        ["yes", "no", "unsure"].includes(d.existingPermission) ? d.existingPermission : null,
        (d.transit ?? []).map((v) => ["airside", "enter", "unsure"].includes(v) ? v : ""),
      ],
    );
    await q.query(
      "insert into events (actor_id, actor_role, trip_id, case_id, action, refs) values ($1, 'traveler', $2, null, 'Updated their private traveler details', '{}')",
      [actor.accountId, trip],
    );
  });
}

// Organizer only. The link expires and only works for the invited address.
export async function invite(db: Db, actor: Actor, trip: string, email: string, organizer: boolean, appUrl: string, testMode: boolean) {
  const e = normalEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Denied("Enter a valid email address");
  return asActor(db, actor, async (q) => {
    const me = await membership(q, actor, trip);
    if (!me?.organizer) throw new Denied("Only the organizer can invite people");
    const t = token();
    await q.query(
      "insert into invitations (trip_id, email, organizer, token_hash, created_by, expires_at) values ($1,$2,$3,$4,$5, now() + make_interval(days => $6))",
      [trip, e, organizer, sha256(t), actor.accountId, inviteDays],
    );
    if (testMode)
      await q.query("insert into outbox (to_email, subject, body) values ($1, $2, $3)", [
        e,
        "You're invited to plan a trip on Poros",
        "Join within " + inviteDays + " days: " + appUrl + "/invite/" + t,
      ]);
    await q.query(
      "insert into events (actor_id, actor_role, trip_id, action, refs) values ($1, 'organizer', $2, 'Invited a traveler', '{}')",
      [actor.accountId, trip],
    );
    return t;
  });
}
// Runs as the system after checking the token, expiry and invited address.
export async function acceptInvite(db: Db, actor: Actor, inviteToken: string) {
  if (!/^[\w-]{30,80}$/.test(inviteToken)) return { ok: false as const, reason: "This invitation link isn't valid." };
  return asSystem(db, async (q) => {
    const inv = (
      await q.query<{ id: string; trip_id: string; email: string; organizer: boolean; expired: boolean; done: boolean }>(
        `select i.id, i.trip_id, i.email, i.organizer, i.expires_at <= now() expired,
           (i.accepted_at is not null or i.revoked_at is not null or t.deleted_at is not null) done
         from invitations i join trips t on t.id = i.trip_id where i.token_hash = $1 for update of i`,
        [sha256(inviteToken)],
      )
    ).rows[0];
    if (!inv || inv.done) return { ok: false as const, reason: "This invitation has already been used or withdrawn." };
    if (inv.expired) return { ok: false as const, reason: "This invitation has expired. Ask the organizer for a new one." };
    if (normalEmail(inv.email) !== normalEmail(actor.email))
      return { ok: false as const, reason: "This invitation was sent to a different email address." };
    await lockTripChanges(q, inv.trip_id);
    await q.query("update invitations set accepted_at = now(), accepted_by = $2 where id = $1", [inv.id, actor.accountId]);
    await q.query(
      `insert into memberships (trip_id, account_id, organizer, traveler) values ($1, $2, $3, true)
       on conflict (trip_id, account_id) do update set removed_at = null, organizer = memberships.organizer or $3`,
      [inv.trip_id, actor.accountId, inv.organizer],
    );
    await q.query(
      "insert into events (actor_id, actor_role, trip_id, action, refs) values ($1, 'traveler', $2, 'Joined the trip', '{}')",
      [actor.accountId, inv.trip_id],
    );
    return { ok: true as const, trip: inv.trip_id };
  });
}
// Removing someone ends their access to the trip. Their own applications stay theirs.
export async function removeMember(db: Db, actor: Actor, trip: string, account: string) {
  return asActor(db, actor, async (q) => {
    await lockTripChanges(q, trip);
    const me = await membership(q, actor, trip);
    if (!me?.organizer || account === actor.accountId) throw new Denied("Only the organizer can remove another member");
    await q.query("update memberships set removed_at = now() where trip_id = $1 and account_id = $2", [trip, account]);
  });
}
export const legLabel = (l: Leg) => l.name + (l.country ? ", " + l.country : "");
