import { randomUUID } from "node:crypto";
import {
  bookingDate,
  limits,
  offerTerms,
  price,
  secured,
  shares,
  type BookingState,
  type Offer,
  type Permission,
  type Service,
} from "../booking.ts";
import type { Journey } from "../coverage.ts";
import { asActor, asSystem, type Actor, type Q } from "./db.ts";
import { authorize, fingerprint, journeyFor } from "./offers.ts";
import { logEvent } from "./log.ts";
import { enqueue } from "./queue.ts";
import { validId, type Desk } from "./review-context.ts";
import { one } from "./filing.ts";
import { settle, unsettle } from "./booking-effects.ts";
import {
  openMessage,
  rehearsals,
  requireBookings,
  sameTerms,
  termsDigest,
  testSupplier,
  type Envelope,
  type Query,
  type Rehearsal,
  type Supplier,
  type SupplierRequest,
} from "./suppliers.ts";
import { Denied, lockTripChanges } from "./trips.ts";
import { watch } from "./watch.ts";
import { allowDispatch } from "./release.ts";

// Travel bookings. A purchase needs, at the moment it is sent: the current
// offer, a current yes from every traveler (direct, or a permission that covers
// it) and the payer's approval of the exact total. Supplier calls happen
// outside the transaction, after the request is saved.
export type Shop = Desk & { supplier?: Supplier };
export type Order = {
  id: string;
  trip_id: string;
  service: Service;
  supplier: string;
  created_by: string;
  payer_id: string;
  replaces: string | null;
  offer: Offer;
  token: string;
  attempt: number;
  state: BookingState;
  reason: string | null;
  payer_token: string | null;
  hold_reference: string | null;
  hold_until: Date | null;
  reference: string | null;
  confirmed_at: Date | null;
  refund_minor: number;
  applied_at: Date | null;
  plan_note: string | null;
  created_at: Date;
};
export type Member = { id: string; key: string; name: string; organizer: boolean };
export type Party = { account_id: string; name: string; share_minor: number; approved_token: string | null; on_trip: boolean };
type Request = { id: string; kind: "hold" | "book" | "redirect"; digest: string; state: string };
export const closed = () => new Denied("Booking unavailable.");
export const changed = () => new Denied("This booking changed. Check the current details and try again.");

export const supplierFor = (s: Shop): Supplier => {
  requireBookings(s.cfg);
  return s.supplier ?? testSupplier(s.db, s.cfg);
};
export const offerToken = (s: Shop, trip: string, o: Offer) => fingerprint(s.cfg, ["offer", trip, offerTerms(o)]);
export function queryOf(trip: string, j: Journey): Query {
  if (!j.from || !j.to) throw closed();
  if (!j.start || !j.end) throw new Denied("Set your trip dates before looking at offers.");
  return { trip, from: j.from, stops: j.stops, to: j.to, start: j.start, end: j.end };
}
// Forms carry an opaque key for each member, never an account id.
export async function members(q: Q, s: Shop, trip: string): Promise<Member[]> {
  const rows = (
    await q.query<{ id: string; name: string; organizer: boolean }>(
      `select m.account_id id, a.display_name as name, m.organizer from memberships m join accounts a on a.id=m.account_id
       where m.trip_id=$1 and m.traveler and m.removed_at is null and a.deleted_at is null and a.staff_role is null
       order by m.joined_at, m.account_id`,
      [trip],
    )
  ).rows;
  return rows.map((r, i) => ({
    ...r,
    name: r.name || "Traveler " + (i + 1),
    key: fingerprint(s.cfg, ["member", trip, r.id]).slice(0, 20),
  }));
}
export const partyOf = async (q: Q, order: string) =>
  (
    await q.query<Party>(
      `select t.account_id, coalesce(nullif(a.display_name,''),'Traveler') as name, t.share_minor::int share_minor, t.approved_token,
         exists (select 1 from memberships m join booking_orders o on o.id=t.order_id where m.trip_id=o.trip_id
           and m.account_id=t.account_id and m.traveler and m.removed_at is null and a.deleted_at is null) on_trip
       from booking_travelers t join accounts a on a.id=t.account_id where t.order_id=$1 order by t.account_id`,
      [order],
    )
  ).rows;
const involved = (o: Order, party: Party[]) => [
  ...new Set([o.created_by, o.payer_id, ...party.map((p) => p.account_id)]),
];
// Trip events are readable by the whole group, so a booking writes one private
// row for each person who takes part in it.
export async function note(q: Q, trip: string, people: string[], actor: Actor | null, action: string, refs: object) {
  for (const p of new Set(people))
    await q.query(
      "insert into events (actor_id,actor_role,trip_id,action,refs,private_to) values ($1,$2,$3,$4,$5,$6)",
      [actor?.accountId ?? null, actor ? "traveler" : "test supplier", trip, action, JSON.stringify(refs), p],
    );
}

type Access = { me: string; organizer: boolean; journey: Journey };
export async function withTrip<T>(s: Shop, actor: Actor, trip: string, fn: (q: Q, a: Access) => Promise<T>) {
  requireBookings(s.cfg);
  if (!validId(trip)) throw closed();
  return asActor(s.db, actor, async (q) => {
    const a = await authorize(q, actor, trip);
    return fn(q, { ...a, me: actor.accountId });
  });
}
async function withOrder<T>(
  s: Shop,
  actor: Actor,
  trip: string,
  id: string,
  fn: (q: Q, o: Order, party: Party[], a: Access) => Promise<T>,
) {
  if (!validId(id)) throw closed();
  return withTrip(s, actor, trip, async (q, a) => {
    const o = await one<Order>(q, "select * from booking_orders where id=$1 and trip_id=$2 for update", id, trip);
    const party = o ? await partyOf(q, id) : [];
    if (!o || !involved(o, party).includes(actor.accountId)) throw closed();
    return fn(q, o, party, a);
  });
}

// ---------------------------------------------------------------- Permissions
type PermissionRow = {
  id: string;
  account_id: string;
  organizer_id: string;
  service: Service;
  from_id: string | null;
  from_name: string | null;
  via: string[];
  to_id: string;
  to_name: string;
  start: string;
  end: string;
  max_minor: number;
  currency: string;
  free: string | null;
  expires_at: Date;
  revoked_at: Date | null;
  used_by: string | null;
};
export type Granted = Permission & { account: string; organizer: string };
export async function permissionsFor(q: Q, trip: string): Promise<Granted[]> {
  const rows = (
    await q.query<PermissionRow>(
      `select p.*, p.max_minor::int max_minor, p.start_date::text as start, p.end_date::text as "end", p.free_until::text free
       from booking_permissions p where p.trip_id=$1 order by p.created_at desc, p.id`,
      [trip],
    )
  ).rows;
  return rows.map((p) => ({
    id: p.id,
    account: p.account_id,
    organizer: p.organizer_id,
    service: p.service,
    from: p.from_id ? { id: p.from_id, name: p.from_name! } : null,
    via: p.via,
    to: { id: p.to_id, name: p.to_name },
    start: p.start,
    end: p.end,
    max: { amount: p.max_minor, currency: p.currency },
    freeUntil: p.free,
    expiresAt: new Date(p.expires_at).toISOString(),
    revoked: !!p.revoked_at,
    used: !!p.used_by,
  }));
}
export type Grant = {
  organizer: string;
  service: string;
  start: string;
  end: string;
  max: number;
  currency: string;
  freeUntil: string;
  days: number;
};
export async function grantPermission(s: Shop, actor: Actor, trip: string, g: Grant) {
  return withTrip(s, actor, trip, async (q, { me, journey }) => {
    const j = queryOf(trip, journey);
    const to = (await members(q, s, trip)).find((m) => m.key === g.organizer);
    if (!to?.organizer || to.id === me) throw new Denied("Choose another organizer on this trip.");
    if (g.service !== "flight" && g.service !== "stay") throw new Denied("Choose a flight or a place to stay.");
    if (!bookingDate(g.start) || !bookingDate(g.end) || g.end < g.start || (g.service === "stay" && g.start === g.end))
      throw new Denied("Check the dates.");
    if (!Number.isInteger(g.max) || g.max < 100 || g.max > 100_000_000) throw new Denied("Enter the most you agree to pay.");
    if (!/^[A-Z]{3}$/.test(g.currency)) throw new Denied("Choose a currency.");
    if (g.freeUntil && (!bookingDate(g.freeUntil) || g.freeUntil > g.end)) throw new Denied("Check the cancellation date.");
    if (![1, 3, 7].includes(g.days)) throw new Denied("Choose how long this permission lasts.");
    // A new limit takes the place of the old one. Two never apply at once.
    await q.query(
      `update booking_permissions set revoked_at=now() where trip_id=$1 and account_id=$2 and organizer_id=$3
       and service=$4 and revoked_at is null and used_by is null`,
      [trip, me, to.id, g.service],
    );
    const flight = g.service === "flight";
    const row = await one<{ id: string }>(
      q,
      `insert into booking_permissions(trip_id,account_id,organizer_id,service,from_id,from_name,to_id,to_name,
         start_date,end_date,max_minor,currency,free_until,expires_at,via)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now()+make_interval(days=>$14),$15) returning id`,
      trip, me, to.id, g.service, flight ? j.from.id : null, flight ? j.from.name : null, j.to.id, j.to.name,
      g.start, g.end, g.max, g.currency, g.freeUntil || null, g.days,
      JSON.stringify(flight ? j.stops.map((stop) => stop.name) : []),
    );
    await note(q, trip, [me, to.id], actor, "Gave a booking permission", { permission: row!.id, service: g.service });
    return row!.id;
  });
}
export async function revokePermission(s: Shop, actor: Actor, trip: string, id: string) {
  if (!validId(id)) throw closed();
  return withTrip(s, actor, trip, async (q, { me }) => {
    const p = await one<{ organizer_id: string; used_by: string | null }>(
      q,
      `update booking_permissions set revoked_at=now() where id=$1 and trip_id=$2 and account_id=$3 and revoked_at is null
       returning organizer_id, used_by`,
      id, trip, me,
    );
    if (!p) throw new Denied("This permission already ended.");
    await note(q, trip, [me, p.organizer_id], actor, "Withdrew a booking permission", { permission: id });
    return { used: !!p.used_by };
  });
}

// Whether this traveler agrees to this exact booking right now.
export type Cover = { ok: boolean; authority?: "self" | "permission"; permission?: string; why: string[] };
export function coverFor(o: Order, t: Party, perms: Granted[], organizers: string[], now = new Date()): Cover {
  if (!t.on_trip) return { ok: false, why: ["No longer on this trip"] };
  if (t.approved_token === o.token) return { ok: true, authority: "self", why: [] };
  const mine = perms.filter((p) => p.account === t.account_id && p.organizer === o.created_by && p.service === o.service);
  if (!mine.length || !organizers.includes(o.created_by)) return { ok: false, why: ["No approval yet"] };
  const checked = mine.map((p) => ({ p, why: limits(p, o.offer, t.share_minor, now) }));
  const fit = checked.find((c) => !c.why.length);
  if (fit && (o.attempt > 1 || o.replaces))
    return { ok: false, why: ["The traveler must approve this revised offer personally"] };
  if (fit) return { ok: true, authority: "permission", permission: fit.p.id, why: [] };
  return { ok: false, why: checked[0].why };
}

// ------------------------------------------------------------------- Bookings
const tokenFor = (s: Shop, o: Pick<Order, "id" | "attempt" | "offer" | "payer_id">, party: Pick<Party, "account_id" | "share_minor">[]) =>
  fingerprint(s.cfg, ["booking", o.id, o.attempt, offerTerms(o.offer), o.payer_id, party.map((p) => [p.account_id, p.share_minor]).sort()]);
async function retoken(q: Q, s: Shop, o: Order) {
  await watch(q, "supplier", o.trip_id, o.id, o.attempt);
  const party = await partyOf(q, o.id);
  o.token = tokenFor(s, o, party);
  o.payer_token = null;
  await q.query("update booking_travelers set approved_token=null, authority=null, permission_id=null where order_id=$1", [o.id]);
  await q.query("update booking_permissions set used_by=null where used_by=$1", [o.id]);
  await q.query(
    "update booking_orders set token=$2,payer_token=null,attempt=$3,state=$4,reason=$5,hold_reference=null,hold_until=null where id=$1",
    [o.id, o.token, o.attempt, o.state, o.reason],
  );
}
// Nothing was bought. The next try is a new attempt, so old approvals end.
async function reopen(q: Q, s: Shop, o: Order, state: "draft" | "sold_out" | "cancelled", reason: string) {
  o.attempt++;
  o.state = state;
  o.reason = reason;
  await retoken(q, s, o);
}
async function reprice(q: Q, s: Shop, o: Order, next: Offer) {
  const was = o.offer;
  const parts: string[] = [];
  if (price(was) !== price(next)) parts.push(price(was) + " is now " + price(next));
  if (was.start !== next.start || was.end !== next.end) parts.push("the dates moved");
  if (!parts.length) parts.push("the terms changed");
  o.attempt++;
  o.offer = next;
  o.state = "draft";
  o.reason = "The supplier changed this offer: " + parts.join(" and ") + ". Earlier approvals no longer apply.";
  const people = await partyOf(q, o.id);
  const split = shares(next.total, people.length);
  for (const [i, p] of people.entries())
    await q.query("update booking_travelers set share_minor=$3 where order_id=$1 and account_id=$2", [o.id, p.account_id, split[i]]);
  await q.query(
    "update booking_orders set offer=$2,total_minor=$3,currency=$4,start_date=$5,end_date=$6 where id=$1",
    [o.id, JSON.stringify(next), next.total, next.currency, next.start, next.end],
  );
  await retoken(q, s, o);
}
// One open or confirmed booking per traveler and service. A replaced stay
// stays on record until its own supplier cancels it.
async function duplicate(q: Q, trip: string, service: Service, people: string[], except: (string | null)[]) {
  return !!(await one(
    q,
    `select 1 from booking_orders o join booking_travelers t on t.order_id=o.id
     where o.trip_id=$1 and o.service=$2 and t.account_id=any($3::uuid[]) and not (o.id=any($4::uuid[]))
       and o.state in ('draft','held','redirected','unconfirmed','paid','ticketed','confirmed')
       and not exists (select 1 from booking_orders n where n.replaces=o.id and n.state in ('paid','ticketed','confirmed')) limit 1`,
    trip, service, people, except.filter(Boolean),
  ));
}
const busy = (service: Service) =>
  new Denied(
    "A traveler in this booking already has an open or confirmed " + (service === "flight" ? "flight" : "stay") + ". Finish or close that one first.",
  );

export type Choice = { ref: string; token: string; travelers: string[]; payer: string; replaces?: string };
export async function startBooking(s: Shop, actor: Actor, trip: string, c: Choice) {
  const pick = async (q: Q, a: Access) => {
    const all = await members(q, s, trip);
    const people = all.filter((m) => c.travelers.includes(m.key));
    if (!people.length || people.length !== new Set(c.travelers).size) throw new Denied("Choose who is traveling.");
    if (!a.organizer && people.some((p) => p.id !== a.me)) throw new Denied("Only an organizer can book for someone else.");
    return { people, all, query: queryOf(trip, a.journey) };
  };
  const seen = await withTrip(s, actor, trip, pick);
  const offer = await supplierFor(s).quote(seen.query, c.ref, seen.people.length);
  if (!offer) throw new Denied("That offer is no longer available. Choose another.");
  if (!(Date.parse(offer.expiresAt) > Date.now()) || offer.travelers !== seen.people.length) throw changed();
  if (offerToken(s, trip, offer) !== c.token) throw new Denied("That offer changed. Check the new price and terms.");
  return withTrip(s, actor, trip, async (q, a) => {
    const { people, all, query } = await pick(q, a);
    if (JSON.stringify(query) !== JSON.stringify(seen.query)) throw changed();
    const away = offer.checkout === "supplier";
    if (away && people.length > 1)
      throw new Denied("This supplier takes one traveler at a time, on its own site. Choose one traveler.");
    // Without enforceable limits, checkout belongs to the traveler.
    const payer = away ? people[0] : all.find((m) => m.key === c.payer);
    if (!payer) throw new Denied("Choose who pays.");
    let old: Order | undefined;
    if (c.replaces) {
      old = validId(c.replaces)
        ? await one<Order>(q, "select * from booking_orders where id=$1 and trip_id=$2 for update", c.replaces, trip)
        : undefined;
      const party = old ? await partyOf(q, old.id) : [];
      const same = party.length === people.length && party.every((p) => people.some((m) => m.id === p.account_id));
      if (!old || !involved(old, party).includes(a.me) || old.state !== "confirmed" || offer.service !== "stay" || !same)
        throw new Denied("That booking can’t be replaced.");
      if (old.offer.ref === offer.ref) throw new Denied("You already booked this one.");
    }
    if (await duplicate(q, trip, offer.service, people.map((p) => p.id), [old?.id ?? null])) throw busy(offer.service);
    const id = randomUUID();
    const split = shares(offer.total, people.length);
    const ordered = people.toSorted((x, y) => (x.id < y.id ? -1 : 1));
    const party = ordered.map((p, i) => ({ account_id: p.id, share_minor: split[i] }));
    const token = tokenFor(s, { id, attempt: 1, offer, payer_id: payer.id }, party);
    await q.query(
      `insert into booking_orders(id,trip_id,service,supplier,created_by,payer_id,replaces,offer,token,total_minor,currency,start_date,end_date)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id, trip, offer.service, offer.supplier.id, a.me, payer.id, old?.id ?? null, JSON.stringify(offer), token, offer.total, offer.currency, offer.start, offer.end],
    );
    // Choosing an offer for yourself is your approval of it. Paying is separate.
    for (const p of party)
      await q.query("insert into booking_travelers(order_id,account_id,share_minor,approved_token) values ($1,$2,$3,$4)", [
        id, p.account_id, p.share_minor, p.account_id === a.me ? token : null,
      ]);
    await note(q, trip, [a.me, payer.id, ...party.map((p) => p.account_id)], actor, "Chose an offer to book", { booking: id });
    return id;
  });
}
const open = (o: Order) => o.state === "draft" || o.state === "held";
export async function approveBooking(s: Shop, actor: Actor, trip: string, id: string, token: string, what: "share" | "payment") {
  return withOrder(s, actor, trip, id, async (q, o, party) => {
    if (!open(o) || o.token !== token) throw changed();
    if (o.offer.checkout !== "poros") throw new Denied("Approve and pay on the supplier’s own site.");
    if (what === "payment") {
      if (o.payer_id !== actor.accountId) throw new Denied("Only the payer can approve the payment.");
      await q.query("update booking_orders set payer_token=$2 where id=$1", [id, token]);
    } else {
      if (!party.some((p) => p.account_id === actor.accountId)) throw closed();
      await q.query("update booking_travelers set approved_token=$3 where order_id=$1 and account_id=$2", [id, actor.accountId, token]);
    }
    await note(q, trip, involved(o, party), actor, what === "payment" ? "Approved the final payment" : "Approved their own place", { booking: id });
  });
}
export async function closeBooking(s: Shop, actor: Actor, trip: string, id: string) {
  return withOrder(s, actor, trip, id, async (q, o, party) => {
    if (!open(o) && o.state !== "sold_out") throw new Denied("This booking was already sent. Check its status first.");
    await reopen(q, s, o, "cancelled", "Closed before anything was bought.");
    await note(q, trip, involved(o, party), actor, "Closed an unfinished booking", { booking: id });
  });
}

// Fresh price, then every check again under the trip lock, then one saved
// request. Returns null when the offer changed, with the booking updated.
async function prepare(
  s: Shop,
  actor: Actor,
  trip: string,
  id: string,
  token: string,
  kind: Request["kind"],
  rehearsal: Rehearsal,
): Promise<{ request: SupplierRequest; query: Query } | null> {
  const check = (o: Order, party: Party[]) => {
    if (o.token !== token) throw changed();
    if (kind === "redirect") {
      if (o.offer.checkout !== "supplier") throw closed();
      if (party[0].account_id !== actor.accountId)
        throw new Denied("This supplier can’t apply a limit, so only the traveler can open its checkout.");
      if (o.state !== "draft") throw changed();
      return;
    }
    if (o.offer.checkout !== "poros") throw new Denied("Finish this booking on the supplier’s own site.");
    if (o.created_by !== actor.accountId) throw new Denied("Only the person who started this booking can send it.");
    if (!open(o) || (kind === "hold" && (o.state === "held" || !o.offer.holds)))
      throw new Denied("This booking was already sent. Check its status first.");
  };
  const seen = await withOrder(s, actor, trip, id, async (_q, o, party, a) => {
    check(o, party);
    return { query: queryOf(trip, a.journey), ref: o.offer.ref, people: party.length };
  });
  const fresh = await supplierFor(s).quote(seen.query, seen.ref, seen.people, id);
  return withOrder(s, actor, trip, id, async (q, o, party, a) => {
    check(o, party);
    if (JSON.stringify(queryOf(trip, a.journey)) !== JSON.stringify(seen.query)) throw changed();
    await allowDispatch(q, "booking", o.supplier);
    if (!fresh) {
      await reopen(q, s, o, "sold_out", "This sold out before you booked. Nothing was bought.");
      return null;
    }
    if (fresh.supplier.id !== o.supplier || fresh.service !== o.service || fresh.travelers !== party.length ||
        fresh.checkout !== o.offer.checkout) throw new Denied("The supplier or checkout changed. Close this draft and choose again.");
    if (o.state === "held" && (!o.hold_until || new Date(o.hold_until) <= new Date())) {
      await reopen(q, s, o, "draft", "The hold ended. Check the offer and approve again.");
      return null;
    }
    if (!sameTerms(fresh, o.offer)) {
      await reprice(q, s, o, fresh);
      await note(q, trip, involved(o, party), null, "The supplier changed an offer before purchase", { booking: id });
      return null;
    }
    if (!(Date.parse(fresh.expiresAt) > Date.now()) && o.state !== "held") throw changed();
    const people = party.map((p) => p.account_id);
    if (await duplicate(q, trip, o.service, people, [id, o.replaces])) throw busy(o.service);
    const perms = await permissionsFor(q, trip);
    const all = await members(q, s, trip);
    const organizers = all.filter((m) => m.organizer).map((m) => m.id);
    if (people.some((p) => p !== actor.accountId) && !a.organizer) throw new Denied("Only an organizer can book for someone else.");
    const operation = randomUUID();
    const travelers: SupplierRequest["travelers"] = [];
    for (const t of party) {
      const c: Cover = kind === "redirect" ? { ok: t.on_trip, authority: "self", why: [] } : coverFor(o, t, perms, organizers);
      if (!c.ok) throw new Denied("Nothing was booked. " + c.why.join(". ") + ".");
      const limit = perms.find((p) => p.id === c.permission)?.max.amount ?? t.share_minor;
      travelers.push({ name: t.name, max: limit });
      if (kind === "hold") continue; // A hold buys nothing, so it uses nothing up.
      await q.query("update booking_travelers set authority=$3, permission_id=$4 where order_id=$1 and account_id=$2", [
        id, t.account_id, c.authority, c.permission ?? null,
      ]);
      if (c.permission) await q.query("update booking_permissions set used_by=$2 where id=$1", [c.permission, id]);
    }
    if (kind === "book") {
      if (!all.some((m) => m.id === o.payer_id)) throw new Denied("The payer is no longer on this trip.");
      if (o.payer_token !== o.token) throw new Denied("The payer hasn’t approved the final " + price(o.offer) + " yet.");
    }
    await q.query("insert into booking_requests(id,order_id,kind,digest) values ($1,$2,$3,$4)", [operation, id, kind, o.token]);
    await q.query("update booking_orders set state=$2, reason=null where id=$1", [id, kind === "redirect" ? "redirected" : "unconfirmed"]);
    await watch(q, "supplier", trip, id, o.attempt);
    if (kind !== "redirect") await enqueue(q, "booking.check", { booking: id }, "check:" + operation, 120);
    await note(q, trip, involved(o, party), actor, kind === "redirect" ? "Opened the supplier’s checkout" : kind === "hold" ? "Asked for a hold" : "Sent the booking request", { booking: id });
    return {
      query: seen.query,
      request: {
        operation, order: id, digest: o.token, offer: o.offer.ref, terms: termsDigest(o.offer),
        total: o.offer.total, currency: o.offer.currency, travelers,
        ...(o.hold_reference ? { hold: o.hold_reference } : {}),
        rehearsal,
      },
    };
  });
}
export async function sendBooking(s: Shop, actor: Actor, trip: string, id: string, token: string, kind: "hold" | "book", rehearsal = "normal") {
  if (!Object.hasOwn(rehearsals, rehearsal) || (kind !== "hold" && kind !== "book")) throw closed();
  const ready = await prepare(s, actor, trip, id, token, kind, rehearsal as Rehearsal);
  if (ready) await receive(s, id, await ask(() => supplierFor(s)[kind](ready.request, ready.query)));
  return (await one<{ state: BookingState }>(s.db, "select state from booking_orders where id=$1", id))!.state;
}
// Opening the supplier's page records only that it was opened.
export async function openCheckout(s: Shop, actor: Actor, trip: string, id: string, token: string) {
  const ready = await prepare(s, actor, trip, id, token, "redirect", "normal");
  return ready?.request.operation ?? null;
}
// Any failure while waiting leaves the booking unconfirmed. It isn't reported
// as booked or failed, and it isn't sent again.
async function ask(call: () => Promise<Envelope[]>) {
  try {
    return await call();
  } catch {
    logEvent("booking.no_answer");
    return [];
  }
}
const pending = async (q: Q, id: string, redirects: boolean) =>
  (
    await q.query<Request>("select id,kind,digest,state from booking_requests where order_id=$1 and state='open'", [id])
  ).rows
    .filter((r) => (r.kind === "redirect") === redirects)
    .map((r) => ({ operation: r.id, digest: r.digest }));
// Worker step. Asks about the saved request and never repeats it.
export async function reconcileBooking(s: Shop, id: string): Promise<BookingState | "missing"> {
  requireBookings(s.cfg);
  if (!validId(id)) return "missing";
  const o = await one<{ supplier: string }>(s.db, "select supplier from booking_orders where id=$1", id);
  if (!o) return "missing";
  const waiting = await pending(s.db, id, false);
  await receive(s, id, await ask(() => supplierFor(s).lookup(id, waiting, o.supplier)));
  return (await one<{ state: BookingState }>(s.db, "select state from booking_orders where id=$1", id))?.state ?? "missing";
}
export async function checkBooking(s: Shop, actor: Actor, trip: string, id: string) {
  await withOrder(s, actor, trip, id, async () => {});
  if ((await reconcileBooking(s, id)) === "unconfirmed")
    throw new Denied("The supplier hasn’t answered yet. Nothing will be booked again while we wait.");
}
// The traveler types the code from the supplier's page. Only the supplier's
// own record of it counts.
export async function confirmCode(s: Shop, actor: Actor, trip: string, id: string, code: string) {
  await withOrder(s, actor, trip, id, async (_q, o, party) => {
    if (o.state !== "redirected" || party[0].account_id !== actor.accountId) throw changed();
  });
  const found = /^[A-Z0-9-]{4,30}$/.test(code) ? await ask(() => supplierFor(s).verify(id, code)) : [];
  await receive(s, id, found);
  const o = await one<{ state: BookingState }>(s.db, "select state from booking_orders where id=$1", id);
  if (o?.state === "redirected") throw new Denied("The supplier has no booking with that code. Nothing was recorded.");
}
export async function closeCheckout(s: Shop, actor: Actor, trip: string, id: string) {
  const seen = await withOrder(s, actor, trip, id, async (q, o, party) => {
    if (o.state !== "redirected" || party[0].account_id !== actor.accountId) throw changed();
    return { supplier: o.supplier, waiting: await pending(q, id, true) };
  });
  await receive(s, id, await ask(() => supplierFor(s).lookup(id, seen.waiting, seen.supplier)));
  const o = await one<{ state: BookingState }>(s.db, "select state from booking_orders where id=$1", id);
  if (o?.state === "redirected")
    throw new Denied("The supplier may have a booking for you. Add your confirmation code, or ask the supplier before closing this.");
}

// ---------------------------------------------------------- Supplier messages
export async function receive(s: Shop, id: string, envelopes: Envelope[]) {
  let added = 0;
  for (const e of envelopes) {
    try {
      const fresh = await asSystem(s.db, async (q) => {
        const ref = await one<{ trip_id: string }>(q, "select trip_id from booking_orders where id=$1", id);
        if (!ref) return false;
        await lockTripChanges(q, ref.trip_id);
        return ingest(q, s, (await one<Order>(q, "select * from booking_orders where id=$1 for update", id))!, e);
      });
      if (fresh) added++;
    } catch (error) {
      if (!(error instanceof Denied)) throw error;
      // One bad message must not hide a valid one behind it.
      logEvent("booking.message_rejected", { reason: error.message });
    }
  }
  return added;
}
async function ingest(q: Q, s: Shop, o: Order, e: Envelope) {
  const m = openMessage(s.cfg, e);
  if (m.order !== o.id || m.supplier !== o.supplier) throw new Denied("Message for another booking.");
  const r = await one<Request>(q, "select id,kind,digest,state from booking_requests where id=$1 and order_id=$2 for update", m.operation, o.id);
  if (!r || r.digest !== m.digest) throw new Denied("Unknown booking reference.");
  const fresh = await one<{ id: string }>(
    q,
    `insert into booking_messages(order_id,supplier,event_id,kind,effect,occurred_at) values ($1,$2,$3,$4,'received',$5)
     on conflict(supplier,event_id) do nothing returning id::text`,
    o.id, m.supplier, m.event, m.kind, m.at,
  );
  if (!fresh) return false;
  const finish = (state: string) => q.query("update booking_requests set state=$2 where id=$1", [r.id, state]);
  const party = await partyOf(q, o.id);
  const people = involved(o, party);
  let effect = "noted";
  const conflict = async (why: string) => {
    effect = "conflict";
    await q.query("update booking_orders set reason=$2 where id=$1", [o.id, why]);
  };
  switch (m.kind) {
    case "not_received":
      if (r.state !== "open") break;
      effect = "applied";
      await finish("not_received");
      if (r.kind === "redirect") await reopen(q, s, o, "cancelled", "Checkout closed. The supplier has no booking for it.");
      else await reopen(q, s, o, "draft", "The supplier never received the request. Nothing was booked. Approve again to retry.");
      break;
    case "sold_out":
    case "price_changed":
    case "over_limit":
      if (r.state !== "open") break;
      effect = "applied";
      await finish("refused");
      if (m.kind === "sold_out") await reopen(q, s, o, "sold_out", "It sold out before the supplier could book it. Nothing was bought.");
      else
        await reopen(q, s, o, "draft", m.kind === "price_changed"
          ? "The supplier changed the price or terms and booked nothing. Check the latest offer."
          : "The supplier stopped this because it was over a traveler’s limit. Nothing was booked.");
      break;
    case "held":
      if (r.state !== "open" || r.kind !== "hold") break;
      effect = "applied";
      await finish("accepted");
      o.state = "held";
      await q.query("update booking_orders set state='held',hold_reference=$2,hold_until=$3 where id=$1", [o.id, m.reference, m.until]);
      break;
    case "hold_ended":
      if (o.state !== "held" || o.hold_reference !== m.reference) break;
      effect = "applied";
      await reopen(q, s, o, "draft", "The hold ended and nothing was bought. The price may change.");
      break;
    case "paid":
    case "ticketed":
    case "confirmed": {
      if ((m.kind === "confirmed") !== (o.service === "stay") || !m.reference) throw new Denied("Wrong kind of confirmation.");
      if (m.total !== o.offer.total || m.currency !== o.offer.currency) {
        await conflict("The supplier confirmed a different price. A person needs to check this before anything changes.");
        break;
      }
      if (o.reference && o.reference !== m.reference) {
        await conflict("The supplier sent a second reference, " + m.reference + ". We kept the first. Ask the supplier which one is valid.");
        break;
      }
      if (r.state !== "open" && r.state !== "accepted") {
        await conflict("The supplier confirmed a request we had closed. A person needs to check this before you book again.");
        break;
      }
      const ahead = m.kind === "paid" ? !secured(o.state) : o.state !== m.kind;
      if (!ahead || o.state === "refunded" || r.kind === "hold") break;
      effect = "applied";
      await finish("accepted");
      o.state = m.kind;
      o.reference = m.reference;
      await q.query("update booking_orders set state=$2,reference=$3,confirmed_at=coalesce(confirmed_at,$4),reason=null where id=$1", [
        o.id, m.kind, m.reference, m.at,
      ]);
      if (!o.applied_at) await settle(q, s, o, party, await journeyFor(q, o.trip_id));
      break;
    }
    case "refunded": {
      if (!secured(o.state) || o.reference !== m.reference) break;
      const refund = m.refund ?? -1;
      if (!Number.isInteger(refund) || refund < 0 || refund > o.offer.total) throw new Denied("Invalid refund amount.");
      effect = "applied";
      o.state = "refunded";
      await q.query("update booking_orders set state='refunded',refund_minor=$2 where id=$1", [o.id, refund]);
      await unsettle(q, s, o, party, refund, m.event);
      break;
    }
  }
  await q.query("update booking_messages set effect=$2 where id=$1", [fresh.id, effect]);
  if (effect === "applied" || effect === "conflict") await watch(q, "supplier", o.trip_id, o.id, o.attempt, { at: m.at });
  if (effect !== "noted") await note(q, o.trip_id, people, null, "Supplier update · " + m.kind.replace("_", " "), { booking: o.id, effect });
  return true;
}
