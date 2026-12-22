import { randomUUID } from "node:crypto";
import { allowFiling } from "./release.ts";
import type { FilingState } from "../filing.ts";
import { asActor, elevate, type Actor, type Q } from "./db.ts";
import { intake, quarantine, sampleUpload, type EvidenceRow } from "./documents.ts";
import { fingerprint } from "./offers.ts";
import { enqueue } from "./queue.ts";
import { Denied } from "./trips.ts";
import {
  audit,
  staffCheck,
  stale,
  unavailable,
  validId,
  withCase,
  type Application,
  type Context,
  type Desk,
} from "./review-context.ts";
import { requireFiling, testProvider, type Message, type Simulated, type Slot } from "./filing-provider.ts";
import {
  activeFiling,
  answer,
  contextOrNull,
  ended,
  finalTerms,
  label,
  one,
  provider,
  receive,
  reconcileFiling,
  type Appointment,
  type Filing,
  type FollowUp,
} from "./filing.ts";

// What happens around a filing: status, appointments, follow-ups and the
// screens for the traveler and the coordinator.
export async function checkFiling(s: Desk, actor: Actor, id: string) {
  requireFiling(s.cfg);
  if (!validId(id)) throw unavailable();
  let filing: string | undefined;
  if (actor.staffRole === "coordinator")
    filing = await asActor(s.db, actor, async (q) => {
      await staffCheck(q, actor);
      await elevate(q);
      return (await activeFiling(q, id))?.id;
    });
  else if (!actor.staffRole) filing = await withCase(s, actor, id, async (q) => (await activeFiling(q, id))?.id);
  if (!filing) throw unavailable();
  if ((await reconcileFiling(s, filing)) === "unconfirmed")
    throw new Denied("The provider has not confirmed this yet. Nothing will be sent again while we wait.");
}

const slotToken = (s: Desk, f: Filing, slot: Slot, replaces: string | null) =>
  fingerprint(s.cfg, ["slot", f.id, slot, replaces]);
const confirmedAppointment = (q: Q, id: string) =>
  one<Appointment>(q, "select * from filing_appointments where filing_id=$1 and state='confirmed'", id);
const bookable = (f: Filing) =>
  (f.state === "filed" || f.state === "info_requested") && f.terms.route.actions.includes("appointments");

export async function bookAppointment(s: Desk, actor: Actor, id: string, slotId: string, token: string) {
  if (actor.staffRole) throw new Denied("Only the traveler can approve an appointment.");
  requireFiling(s.cfg);
  const seen = await withCase(s, actor, id, (q) => activeFiling(q, id));
  if (!seen || !bookable(seen)) throw unavailable();
  const offered = (await provider(s, seen.terms.route).slots(seen.id)).find((x) => x.id === slotId);
  if (!offered) throw new Denied("That time is no longer available. Choose another.");
  const booking = await withCase(s, actor, id, async (q, c) => {
    const f = await activeFiling(q, id);
    if (!f || f.id !== seen.id || !bookable(f)) throw stale();
    await allowFiling(q, f);
    const current = (await confirmedAppointment(q, f.id))?.id ?? null;
    if (slotToken(s, f, offered, current) !== token) throw stale();
    if (await one(q, "select 1 from filing_appointments where filing_id=$1 and state='unconfirmed'", f.id))
      throw new Denied("Your last booking request is still unconfirmed. Check its status first.");
    const operation = randomUUID();
    await q.query(
      `insert into filing_appointments(id,filing_id,slot,digest,replaces,approved_by) values ($1,$2,$3,$4,$5,$6)`,
      [operation, f.id, JSON.stringify(offered), token, current, actor.accountId],
    );
    await enqueue(q, "filing.check", { filing: f.id }, "check:" + operation, 120);
    await audit(q, c, actor, "Approved an appointment time", { filing: f.id, appointment: operation });
    return { filing: f.id, operation, digest: token, slot: offered };
  });
  await receive(s, seen.id, await answer(() => provider(s, seen.terms.route).book(booking)));
}

// Corrections after filing never touch the filed record.
export async function startFollowUp(s: Desk, actor: Actor, id: string, topic: string) {
  if (actor.staffRole) throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const f = await activeFiling(q, id);
    if (
      !f?.filed_at ||
      f.decision ||
      !f.terms.route.actions.includes("evidence") ||
      !f.terms.documents.some((d) => d.kind === topic)
    )
      throw unavailable();
    const added = await q.query<{ id: string }>(
      `insert into filing_followups(filing_id,origin,topic,detail) values ($1,'traveler',$2,$3)
       on conflict do nothing returning id`,
      [f.id, topic, "Correction you started after filing."],
    );
    if (!added.rows.length) throw new Denied("A follow-up for this document is already open.");
    await audit(q, c, actor, "Started a separate follow-up", {
      filing: f.id,
      followup: added.rows[0].id,
      kind: topic,
    });
  });
}
async function openFollowUp(q: Q, id: string, followup: string) {
  const f = await activeFiling(q, id);
  const u =
    f &&
    (await one<FollowUp>(
      q,
      "select * from filing_followups where id::text=$1 and filing_id=$2 for update",
      followup,
      f.id,
    ));
  if (!u || u.state !== "open" || f.decision || !f.terms.route.actions.includes("evidence")) throw stale();
  return { f, u };
}
export async function addFollowUpFile(s: Desk, actor: Actor, id: string, followup: string, sample: string) {
  if (actor.staffRole) throw unavailable();
  const { kind, bytes } = await intake(sampleUpload(sample));
  const object = await s.store.put(bytes);
  try {
    await withCase(s, actor, id, async (q, c) => {
      const { f, u } = await openFollowUp(q, id, followup);
      if (u.topic !== kind) throw new Denied("Choose the document this follow-up asks for.");
      const file = await quarantine(q, id, kind, object);
      await q.query("update filing_followups set evidence_id=$2 where id=$1", [u.id, file.id]);
      await audit(q, c, actor, "Added follow-up evidence privately", {
        filing: f.id,
        kind,
        version: file.version,
      });
    });
  } catch (e) {
    await s.store.delete(object.key);
    throw e;
  }
}
const followUpFile = (q: Q, u: FollowUp) =>
  one<EvidenceRow>(q, "select *,expires_at<=now() as expired from evidence where id=$1", u.evidence_id);
const sendable = (e?: EvidenceRow): e is EvidenceRow => !!e && e.scan === "clean" && !e.expired;
const replyToken = (s: Desk, f: Filing, u: FollowUp, e: EvidenceRow) =>
  fingerprint(s.cfg, ["reply", f.id, u.id, u.origin, u.detail, e.id, e.version, e.sha256, f.recipient]);
export async function sendFollowUp(s: Desk, actor: Actor, id: string, followup: string, token: string) {
  if (actor.staffRole) throw new Denied("Only the traveler can approve a response.");
  requireFiling(s.cfg);
  const { f, call } = await withCase(s, actor, id, async (q, c) => {
    const { f, u } = await openFollowUp(q, id, followup);
    await allowFiling(q, f);
    const e = await followUpFile(q, u);
    if (!sendable(e) || replyToken(s, f, u, e) !== token) throw stale();
    const operation = randomUUID();
    const response = { digest: token, evidence: e.id, kind: e.kind, version: e.version, sha256: e.sha256 };
    await q.query(
      "update filing_followups set state='unconfirmed',operation=$2,response=$3,approved_at=now() where id=$1",
      [u.id, operation, JSON.stringify(response)],
    );
    await enqueue(q, "filing.check", { filing: f.id }, "check:" + operation, 120);
    await audit(q, c, actor, "Approved a follow-up response", { filing: f.id, kind: e.kind, version: e.version });
    return { f, call: { filing: f.id, operation, digest: token, response } };
  });
  await receive(s, f.id, await answer(() => provider(s, f.terms.route).respond(call)));
}

function changesSince(c: Application, r: Context) {
  const b = c.state.baseline;
  if (!b) return null;
  return {
    by: b.by,
    revision: b.revision,
    at: b.at,
    fields: r.draft.rows
      .filter((row) => row.label !== "Personal declaration")
      .map((row) => ({ label: row.label, to: row.value, from: b.rows.find((p) => p.label === row.label)?.value }))
      .filter((x) => x.from !== x.to),
    documents: r.current
      .filter((d) => !b.docs.some((p) => p.kind === d.kind && p.version === d.version))
      .map(({ kind, version }) => ({ kind, version })),
  };
}
async function currentView(q: Q, s: Desk, f: Filing) {
  const list = async <T>(sql: string) => (await q.query<T>(sql, [f.id])).rows;
  const followups = [];
  for (const u of await list<FollowUp>("select * from filing_followups where filing_id=$1 order by created_at")) {
    const e = await followUpFile(q, u);
    followups.push({
      id: u.id,
      origin: u.origin,
      topic: u.topic,
      detail: u.detail,
      due: u.due_at,
      state: u.state,
      sent: u.response && { kind: u.response.kind, version: u.response.version },
      file: e && { id: e.id, version: e.version, scan: e.expired ? ("removed" as const) : e.scan },
      token: u.state === "open" && sendable(e) ? replyToken(s, f, u, e) : null,
    });
  }
  const steps = await list<{ step: string; label: string; completed_at: Date | null }>(
    "select step,label,completed_at from filing_steps where filing_id=$1",
  );
  const appointments = await list<Appointment>(
    "select * from filing_appointments where filing_id=$1 order by approved_at desc",
  );
  const [desk] = await list<{ desk_reference: string | null }>(
    "select desk_reference from sandbox_filing_ops where operation_id=$1",
  );
  const { route } = f.terms;
  return {
    id: f.id,
    state: f.state,
    route,
    revision: f.revision,
    approvedAt: f.approved_at,
    filedAt: f.filed_at,
    reference: f.reference,
    decision: f.decision,
    package: f.package,
    digest: f.package_hash,
    steps: route.steps.flatMap((x) => steps.filter((p) => p.step === x.id)),
    followups,
    appointments: appointments.map(({ id, slot, state, reference }) => ({ id, slot, state, reference })),
    slip: desk?.desk_reference,
  };
}
export async function filingView(s: Desk, actor: Actor, id: string) {
  if (actor.staffRole) throw unavailable();
  requireFiling(s.cfg);
  const { f, ...view } = await withCase(s, actor, id, async (q, c) => {
    const all = (await q.query<Filing>("select * from filings where case_id=$1 order by approved_at desc", [id]))
      .rows;
    const f = all.find((x) => !ended(x.state));
    const messages = (
      await q.query<{ effect: string; payload: Message; revision: number }>(
        `select m.effect,m.payload,f.revision from filing_messages m join filings f on f.id=m.filing_id
         where f.case_id=$1 order by m.id`,
        [id],
      )
    ).rows;
    const r = f ? null : await contextOrNull(q, s, c);
    const final = r && finalTerms(s, c, r);
    return {
      f,
      id,
      trip: c.trip_id,
      past: all
        .filter((x) => ended(x.state))
        .map((x) => ({
          state: x.state,
          reason: x.reason,
          revision: x.revision,
          at: x.approved_at,
          recipient: x.recipient,
        })),
      messages: messages.map(({ effect, payload: m, revision }) => ({
        title: label(m, effect),
        source: m.source,
        reference: effect === "not_proof" ? undefined : m.reference,
        at: m.at,
        revision,
      })),
      current: f ? await currentView(q, s, f) : null,
      preview:
        r && final?.terms
          ? {
              token: final.token,
              route: final.terms.route,
              revision: c.version,
              package: final.pkg,
              changes: changesSince(c, r),
            }
          : null,
      // Nothing is selected for the traveler when no route matches.
      unavailable: !f && (!final || !!final.unavailable),
      blocked: f
        ? null
        : final
          ? (final.blocked ?? null)
          : "Your pass, trip or filing route needs attention before anything can be filed.",
    };
  });
  // Ask for times after the transaction. A failed lookup shows none.
  let slots: (Slot & { token: string })[] | null = null;
  if (f && bookable(f)) {
    const booked = view.current!.appointments.find((a) => a.state === "confirmed")?.id ?? null;
    const list = await provider(s, f.terms.route)
      .slots(f.id)
      .catch(() => []);
    slots = list.map((x) => ({ ...x, token: slotToken(s, f, x, booked) }));
  }
  return { ...view, slots };
}

// Coordinators follow up on timing. No answers, files or references.
export async function filingQueue(s: Desk, actor: Actor) {
  if (s.cfg.filing === "off" || actor.staffRole !== "coordinator") return [];
  return asActor(s.db, actor, async (q) => {
    await staffCheck(q, actor);
    await elevate(q);
    return (
      await q.query<{
        id: string;
        destination: string;
        recipient: string;
        state: FilingState;
        sent: Date | null;
        conflict: boolean;
        waiting: boolean;
      }>(
        `select * from (select f.case_id as id,c.destination_code as destination,f.recipient,f.state,f.sent_at as sent,
          exists(select 1 from filing_messages m where m.filing_id=f.id and m.effect='conflict') as conflict,
          (exists(select 1 from filing_appointments a where a.filing_id=f.id and a.state='unconfirmed')
           or exists(select 1 from filing_followups u where u.filing_id=f.id and u.state='unconfirmed')) as waiting
          from filings f join cases c on c.id=f.case_id) x
         where state in ('unconfirmed','with_partner','info_requested') or conflict or waiting order by sent`,
      )
    ).rows;
  });
}

// Test controls. They ask the stand-in provider to send a signed message, which
// then goes through the same checks as any other.
export async function simulateFiling(s: Desk, actor: Actor, id: string, event: Simulated) {
  if (actor.staffRole) throw unavailable();
  requireFiling(s.cfg);
  const { f, appointment } = await withCase(s, actor, id, async (q) => {
    const f = await activeFiling(q, id);
    if (!f) throw unavailable();
    return { f, appointment: (await confirmedAppointment(q, f.id))?.id };
  });
  if ((event === "desk_visit") !== (f.mode === "personal" && !f.filed_at)) throw unavailable();
  await testProvider(s.db, s.cfg, f.terms.route).simulate(f.id, f.package_hash, event, appointment);
  if (event !== "desk_visit") await reconcileFiling(s, f.id);
}
