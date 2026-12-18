import { createHmac } from "node:crypto";
import { assess, registry, type Channel, type Coverage, type Facts, type Journey } from "../coverage.ts";
import { passPrice, type Trip, defaults, emptyTraveler, type Theme } from "../travel.ts";
import type { Config } from "./config.ts";
import { elevate, type Actor, type Db, type Q } from "./db.ts";
import { Denied, lockTripChanges, type TripView } from "./trips.ts";
import type { Order } from "./provider.ts";

export type Commerce = { db: Db; cfg: Config };
export type Agreement = Omit<Coverage, "channels"> & {
  channel: Channel | null;
  planning: true;
  includedReviews: 1;
  correctionsIncluded: true;
};
export type Allocation = {
  id: string;
  order_id: string;
  account_id: string;
  amount_minor: number;
  currency: string;
  agreement: Agreement;
  facts_hash: string;
  state: "pending" | "expired" | "active" | "paused" | "refunding" | "refunded";
  attempt: "none" | "unknown" | "not_sent" | "filed" | "refused";
  replacement: Channel | null;
  lost_channels: string[];
};
export function planFor(trip: TripView): Trip {
  const places = trip.legs.map((l) => ({
    id: l.id,
    name: l.name,
    kind: l.placeKind,
    code: l.country,
    detail: l.detail ?? undefined,
  }));
  const people = trip.members.filter((m) => m.traveler).length;
  const travelers = Array.from({ length: people }, emptyTraveler);
  // Include only the viewer's own lodging preference in their estimate.
  if (trip.details && travelers.length) travelers[0].hostAddress = trip.details.hostAddress;
  return {
    ...defaults,
    from: places[0],
    to: places.at(-1)!,
    stops: places.slice(1, -1),
    start: trip.start ?? "",
    end: trip.end ?? "",
    people,
    travelers,
    budget: trip.budget,
    pace: trip.pace as Trip["pace"],
    themes: trip.themes as Theme[],
  };
}

// Called inside asActor. First apply Phase 2 policies, then lock and recheck
// membership. Group calculations below never return another adult's facts.
export async function authorize(q: Q, actor: Actor, trip: string) {
  if (actor.staffRole || !(await q.query<{ ok: boolean }>("select poros_member($1) ok", [trip])).rows[0].ok)
    throw new Denied("Trip unavailable.");
  await elevate(q);
  await lockTripChanges(q, trip);
  const me = (
    await q.query<{ organizer: boolean }>(
      `select m.organizer from memberships m join accounts a on a.id=m.account_id where m.trip_id=$1 and m.account_id=$2
     and m.traveler and m.removed_at is null and a.deleted_at is null and a.staff_role is null for update of m`,
      [trip, actor.accountId],
    )
  ).rows[0];
  if (!me) throw new Denied("Trip unavailable.");
  return { organizer: me.organizer, journey: await journeyFor(q, trip) };
}

export async function journeyFor(q: Q, trip: string) {
  const t = (
    await q.query<{ start: string; end: string }>(
      "select coalesce(start_date::text,'') as start,coalesce(end_date::text,'') as end from trips where id=$1 and deleted_at is null",
      [trip],
    )
  ).rows[0];
  if (!t) throw new Denied("Trip unavailable.");
  const legs = (
    await q.query<NonNullable<Journey["from"]>>(
      "select place_id as id, place_name as name, country_code as code, place_kind as kind from trip_legs where trip_id=$1 order by position",
      [trip],
    )
  ).rows;
  const journey: Journey = { ...t, from: legs[0], to: legs.at(-1)!, stops: legs.slice(1, -1) };
  return journey;
}

export async function history(
  q: Q,
  trip: string,
  actor: string | null,
  action: string,
  refs: object,
  personal = false,
) {
  await q.query(
    "insert into events (actor_id,actor_role,trip_id,action,refs,private_to) values ($1,$2,$3,$4,$5,$6)",
    [actor, actor ? "traveler" : "test provider", trip, action, JSON.stringify(refs), personal ? actor : null],
  );
}
export function fingerprint(cfg: Config, data: unknown) {
  return createHmac("sha256", cfg.secretKey!)
    .update("pass-v1\n" + JSON.stringify(data))
    .digest("hex");
}
export async function currentOrder(q: Q, trip: string): Promise<Order | undefined> {
  return (
    await q.query<Order>("select * from pass_orders where trip_id=$1 and status <> 'expired' for update", [trip])
  ).rows[0];
}
export async function allocations(q: Q, order: Order) {
  return (await q.query<Allocation>("select * from trip_passes where order_id=$1 order by account_id", [order.id]))
    .rows;
}

export async function quote(q: Q, cfg: Config, trip: string, journey: Journey) {
  const people = (
    await q.query<{
      id: string;
      name: string;
      consent: string | null;
      facts: Facts;
    }>(
      `select m.account_id id, a.display_name as name, c.fingerprint consent,
      jsonb_build_object('passport',coalesce(d.passport_issuer,''),'docType',coalesce(d.document_type,''),
        'nationality',coalesce(d.nationality,''),'residence',coalesce(d.residence,''),'purpose',coalesce(d.purpose,''),
        'existingPermission',coalesce(d.existing_permission,''),'transit',coalesce(d.transit,'{}')) facts
      from memberships m join accounts a on a.id=m.account_id
      left join traveler_details d using (trip_id,account_id)
      left join pass_consents c using (trip_id,account_id)
      where m.trip_id=$1 and m.traveler and m.removed_at is null and a.deleted_at is null and a.staff_role is null
      order by m.joined_at,m.account_id for update of m`,
      [trip],
    )
  ).rows;
  const price = passPrice(people.length);
  const roster = people.map((p) => [p.id, p.name]);
  const items = people.map((p, i) => {
    const { channels, ...coverage } = assess(journey, p.facts, registry(cfg.testMode));
    const agreement: Agreement = {
      ...coverage,
      channel: channels[0] ?? null,
      planning: true,
      includedReviews: 1,
      correctionsIncluded: true,
    };
    const factsHash = fingerprint(cfg, [journey, p.facts]);
    const token = fingerprint(cfg, [trip, roster, price, p.id, factsHash, agreement]);
    return {
      id: p.id,
      facts: p.facts,
      name: p.name || "Traveler " + (i + 1),
      token,
      factsHash,
      agreement,
      channels,
      accepted: p.consent === token,
    };
  });
  return { price, items, token: fingerprint(cfg, [cfg.checkout, items.map((i) => i.token)]) };
}
export function replacementFor(
  cfg: Config,
  pass: Allocation,
  item: Awaited<ReturnType<typeof quote>>["items"][number],
) {
  const original = pass.replacement ?? pass.agreement.channel;
  const channels = pass.facts_hash === item.factsHash ? item.channels : [];
  const lost = !!original && !channels.some((c) => c.id === original.id && c.version === original.version);
  const alternative = channels.find((c) => c.id !== original?.id && !pass.lost_channels.includes(c.id));
  return {
    lost,
    alternative: alternative
      ? { channel: alternative, token: fingerprint(cfg, [pass.id, item.token, alternative]) }
      : null,
  };
}
