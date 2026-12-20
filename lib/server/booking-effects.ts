import type { Journey } from "../coverage.ts";
import { apply, cleanPersonal, noNeeds, starter, type Frame, type Itinerary, type Personal } from "../itinerary.ts";
import type { Theme } from "../travel.ts";
import type { Q } from "./db.ts";
import type { Order, Party, Shop } from "./bookings.ts";
import { contextOrNull, one } from "./filing.ts";
import { checkDraft, invalidate, lockCase, saveCase } from "./review-context.ts";
import { zoneOf } from "./suppliers.ts";

// What a confirmed booking changes elsewhere. Runs once per booking, in the
// same transaction that records the confirmation, under the trip lock.
export async function settle(q: Q, s: Shop, o: Order, party: Party[], j: Journey) {
  await q.query(
    `insert into separate_charges(trip_id,account_id,kind,payee,terms,amount_minor,currency,booking_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict(booking_id) do nothing`,
    [o.trip_id, o.payer_id, o.service === "flight" ? "flight" : "lodging", o.offer.supplier.name, o.offer.cancel.text, o.offer.total, o.offer.currency, o.id],
  );
  // Payment belongs in the budget immediately. Flight times only become
  // itinerary facts after the supplier issues a ticket.
  if (o.state === "paid") return;
  const text = o.service === "flight" ? await planFlight(q, s, o, party, j) : await moveStay(q, s, o, party);
  await q.query("update booking_orders set applied_at=now(), plan_note=$2 where id=$1", [o.id, text]);
}

async function planFlight(q: Q, s: Shop, o: Order, party: Party[], j: Journey) {
  const keep = "Your day plan keeps its own flight times: ";
  const { out, back, start, end } = o.offer;
  const group = await one<{ n: number }>(
    q, "select count(*)::int n from memberships where trip_id=$1 and traveler and removed_at is null", o.trip_id,
  );
  if (party.length !== group!.n) return keep + "this flight doesn’t cover everyone on the trip.";
  if (!out || !back) return keep + "the supplier gave no times.";
  if (start !== j.start || end !== j.end) return keep + "this flight is on different dates from your trip.";
  const t = (await one<{ pace: string; themes: string[] }>(q, "select pace,themes from trips where id=$1", o.trip_id))!;
  const trip: Frame = { ...j, people: group!.n, pace: t.pace as Frame["pace"], themes: t.themes as Theme[] };
  const saved = await one<{ plan: Itinerary }>(q, "select plan from itineraries where trip_id=$1", o.trip_id);
  const plan = saved?.plan ?? starter(trip, s.cfg.testMode);
  const places = [j.from!, ...j.stops, j.to!];
  const settings = { ...plan.settings, zones: places.map((p, i) => plan.settings.zones[i] || zoneOf(p)), out, back };
  const r = apply(
    plan,
    { id: "booking-" + o.id, type: "setup", settings },
    { trip, sandbox: s.cfg.testMode, personal: noNeeds, now: new Date().toISOString() },
  );
  if ("error" in r) return keep + r.error;
  if (!r.repeat)
    await q.query(
      `insert into itineraries (trip_id, rev, plan) values ($1,$2,$3)
       on conflict (trip_id) do update set rev=$2, plan=$3, updated_at=now()`,
      [o.trip_id, r.plan.rev, JSON.stringify(r.plan)],
    );
  return "Your shared day plan now uses these flight times.";
}

const preferences = async (q: Q, trip: string, account: string) =>
  cleanPersonal(
    (await one<{ data: Personal }>(q, "select data from trip_preferences where trip_id=$1 and account_id=$2", trip, account))?.data ?? noNeeds,
  );
const saveStay = (q: Q, trip: string, account: string, data: Personal) =>
  q.query(
    `insert into trip_preferences (trip_id, account_id, data) values ($1,$2,$3)
     on conflict (trip_id, account_id) do update set data=$3, updated_at=now()`,
    [trip, account, JSON.stringify(data)],
  );
async function moveStay(q: Q, s: Shop, o: Order, party: Party[]) {
  const { title, address, near } = o.offer;
  for (const p of party.filter((t) => t.on_trip)) {
    const data = await preferences(q, o.trip_id, p.account_id);
    await saveStay(q, o.trip_id, p.account_id, { ...data, stay: { kind: "hotel", label: title, address: address!, near } });
    await flagDrafts(q, s, o, p.account_id, address!);
  }
  return "Daily routes now start and end here, for the travelers on this booking.";
}
// Tells one traveler's own draft about the stay. The organizer isn't told that
// a draft exists. A filed copy can't change; the note says so instead.
async function flagDrafts(q: Q, s: Shop, o: Order, account: string, address: string | null) {
  const rows = (
    await q.query<{ id: string }>(
      `select id from cases where trip_id=$1 and account_id=$2 and fixture='documents' and destination_code=
         (select country_code from trip_legs where trip_id=$1 order by position desc limit 1) order by id`,
      [o.trip_id, account],
    )
  ).rows;
  for (const { id } of rows) {
    const c = await lockCase(q, id);
    if (!c || c.state.side) continue;
    const filed = !!(await one(q, "select 1 from filings where case_id=$1 and sent_at is not null and state<>'not_sent'", id));
    c.state.stay = { label: o.offer.title, address, filed };
    invalidate(c);
    const r = await contextOrNull(q, s, c);
    if (r) await checkDraft(q, c, r);
    await saveCase(q, c, null, address ? "Your place to stay changed · check this application" : "Your stay was cancelled · check this application");
  }
}

// The supplier recorded a cancellation that the traveler made with them.
export async function unsettle(q: Q, s: Shop, o: Order, party: Party[], refund: number, event: string) {
  await q.query("update separate_charges set refunded_minor=$2, refund_ref=$3 where booking_id=$1", [o.id, refund, event]);
  if (o.service === "flight") {
    await q.query("update booking_orders set plan_note=$2 where id=$1", [o.id, "Your day plan may still show these flights. Update it when you know your new times."]);
    return;
  }
  let moved = false;
  for (const p of party.filter((t) => t.on_trip)) {
    const data = await preferences(q, o.trip_id, p.account_id);
    if (data.stay?.address !== o.offer.address || data.stay?.label !== o.offer.title) continue;
    await saveStay(q, o.trip_id, p.account_id, { ...data, stay: null });
    await flagDrafts(q, s, o, p.account_id, null);
    moved = true;
  }
  await q.query("update booking_orders set plan_note=$2 where id=$1", [
    o.id, moved ? "This place was removed from your daily routes." : "Your daily routes use a different place.",
  ]);
}
