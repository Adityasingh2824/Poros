import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import zoneData from "../../public/place-zones.json" with { type: "json" };
import { fromFlight, fromStay, offerTerms, shares, type Offer, type RawFlight, type RawStay, type Service, type Spot } from "../booking.ts";
import { addDays, daysBetween, instant, localNow, validZone } from "../clock.ts";
import type { Location } from "../geo.ts";
import { catalog, localCurrency, toMinor } from "../places.ts";
import type { Config } from "./config.ts";
import type { Db, Q } from "./db.ts";
import { Denied } from "./trips.ts";

// The journey alone. Who travels, and why, is never part of a search.
export type Query = { trip: string; from: Location; stops: Location[]; to: Location; start: string; end: string };
export type Envelope = { payload: string; signature: string };
export type Message = {
  event: string;
  supplier: string;
  kind:
    | "held"
    | "hold_ended"
    | "paid"
    | "ticketed"
    | "confirmed"
    | "sold_out"
    | "price_changed"
    | "over_limit"
    | "not_received"
    | "refunded";
  order: string;
  operation: string;
  digest: string;
  at: string;
  reference?: string;
  total?: number;
  currency?: string;
  until?: string;
  refund?: number;
};
// The supplier already knows its offer. Only send a fingerprint for comparison.
export const termsDigest = (o: Offer) => createHash("sha256").update(offerTerms(o)).digest("hex");
// Everything a supplier receives for a purchase, and nothing else.
export type SupplierRequest = {
  operation: string;
  order: string;
  digest: string;
  offer: string;
  terms: string;
  total: number;
  currency: string;
  travelers: { name: string; max: number }[];
  hold?: string;
  rehearsal: Rehearsal;
};
export const rehearsals = {
  normal: "Answers normally",
  response_lost: "Books it, but the answer is lost",
  never_arrived: "Never receives the request",
  sold_out: "Sells out at the last moment",
  ticket_later: "Takes payment, issues the ticket later",
} as const;
export type Rehearsal = keyof typeof rehearsals;
export type Change = "dearer" | "dates" | "sold_out" | "reset";
export type Event = "ticket" | "repeat" | "second_reference" | "cancel" | "hold_ended";
// No answer arrived. This says nothing about whether the booking exists.
export class SupplierTimeout extends Error {}

export interface Supplier {
  search(query: Query, service: Service, travelers: number): Promise<Offer[]>;
  // The current price and terms, or null when it's gone. A live hold keeps its price.
  quote(query: Query, ref: string, travelers: number, order?: string): Promise<Offer | null>;
  hold(r: SupplierRequest, query: Query): Promise<Envelope[]>;
  book(r: SupplierRequest, query: Query): Promise<Envelope[]>;
  // Returns everything known about an order. A reference the supplier never
  // received is closed first, so a delayed original can't arrive later.
  lookup(order: string, pending: { operation: string; digest: string }[], supplier: string): Promise<Envelope[]>;
  // Checks a confirmation code against the supplier's own record.
  verify(order: string, code: string): Promise<Envelope[]>;
}
// There is no live adapter to select, so a missing setting stops here.
export function requireBookings(cfg: Config) {
  if (!cfg.testMode || !cfg.secretKey || cfg.bookings !== "local")
    throw new Denied("Booking is disabled. No travel supplier is connected.");
}
function sign(cfg: Config, payload: string) {
  requireBookings(cfg);
  return createHmac("sha256", cfg.secretKey!)
    .update("sandbox-supplier\n" + payload)
    .digest();
}
export function sealMessage(cfg: Config, m: Message): Envelope {
  const payload = JSON.stringify(m);
  return { payload, signature: sign(cfg, payload).toString("hex") };
}
export function openMessage(cfg: Config, e: Envelope): Message {
  if (!/^[a-f0-9]{64}$/.test(e.signature) || !timingSafeEqual(sign(cfg, e.payload), Buffer.from(e.signature, "hex")))
    throw new Denied("Unverified supplier message.");
  return JSON.parse(e.payload) as Message;
}

const zones = zoneData as { countries: Record<string, string>; places: Record<string, string> };
export function zoneOf(p: Location) {
  const zone =
    zones.countries[p.code] ??
    Object.keys(zones.places).find((k) => (" " + zones.places[k] + " ").includes(" " + p.id + " ")) ??
    "";
  return validZone(zone) ? zone : "";
}
const spot = (p: Location): Spot => ({ id: p.id, name: p.name });
const money = (minor: number) => (minor / 100).toFixed(2);
const iso = (ms: number) => new Date(ms).toISOString();

// Fictional offers built from the trip's own route and dates, so every place
// gets the same treatment. Prices and times are invented.
type Tweak = { ref: string; extra_minor: number; shift_days: number; sold_out: boolean };
function flights(j: Query, people: number, tweak: (ref: string) => Tweak | undefined): RawFlight[] {
  const a = zoneOf(j.from);
  const b = zoneOf(j.to);
  // Invented flight time that grows with the time difference.
  const fly = (date: string, time: string, from: string, to: string) => {
    if (!a || !b) return { departing_at: null, arriving_at: null };
    const depart = date + "T" + time;
    const t = instant(depart, from);
    const offset = (zone: string) => (Date.parse(localNow(zone, t) + ":00Z") - t) / 3600000;
    const diff = Math.abs(offset(from) - offset(to));
    const hours = 2 + Math.min(diff, 24 - diff) * 1.25 + j.stops.length * 2;
    return { departing_at: depart, arriving_at: localNow(to, t + hours * 3600000) };
  };
  return (
    [
      ["flex", "Kite Flex", 45500, 9800, 2700, addDays(j.start, -1), null],
      ["basic", "Kite Basic", 38900, 9800, 2700, null, null],
    ] as const
  ).map(([key, fare, base, tax, carrier, free, fee]) => {
    const id = "kite-" + key;
    const t = tweak(id);
    const start = addDays(j.start, t?.shift_days ?? 0);
    const end = addDays(j.end, t?.shift_days ?? 0);
    const paid = (base + (t?.extra_minor ?? 0)) * people;
    const via = j.stops.map((s) => s.name);
    return {
      id,
      live_mode: false,
      owner: { code: "kite", name: "Kite Air (test)" },
      fare,
      slices: [
        { origin: spot(j.from), destination: spot(j.to), via, date: start, ...fly(start, "09:30", a, b) },
        { origin: spot(j.to), destination: spot(j.from), via: via.toReversed(), date: end, ...fly(end, "18:00", b, a) },
      ],
      passengers: people,
      base_amount: money(paid),
      tax_amount: money(tax * people),
      carrier_charges: money(carrier * people),
      total_amount: money(paid + (tax + carrier) * people),
      total_currency: "USD",
      conditions: { refund_before: free, penalty_amount: fee },
      payment_requirements: { instant_only: key !== "flex" },
      expires_at: iso(Date.now() + 20 * 60000),
      support: "support@kite-air.test",
    };
  });
}
function stays(j: Query, people: number, tweak: (ref: string) => Tweak | undefined): RawStay[] {
  const nights = Math.max(1, daysBetween(j.start, j.end));
  const listed = catalog(j.to, true);
  const soon = addDays(new Date().toISOString().slice(0, 10), 1);
  const local = localCurrency(j.to.code);
  const rows = [
    { ref: "harbor-house", by: "harborlight", name: "Harborlight House (test)", address: "1 Test Quay", night: 5200, fee: 6400, free: addDays(j.start, -2), near: 0, direct: true, currency: "USD" },
    { ref: "garden-rooms", by: "harborlight", name: "Garden Rooms (test)", address: "22 Sample Street", night: 5900, fee: 4100, free: addDays(j.start, -3), near: Math.floor(listed.length / 2), direct: true, currency: "USD" },
    { ref: "saver-rooms", by: "harborlight", name: "Early Saver Rooms (test)", address: "9 Example Road", night: 4400, fee: 3800, free: soon, near: 2, direct: true, currency: "USD" },
    // Sold on the supplier's own site, in local money.
    { ref: "wayfarer-loft", by: "wayfarer", name: "Wayfarer Loft (test)", address: "5 Demo Lane", night: toMinor(90, local), fee: toMinor(60, local), free: addDays(j.start, -5), near: 1, direct: false, currency: local },
  ];
  return rows.map((r) => {
    const t = tweak(r.ref);
    const room = r.night * nights + (t?.extra_minor ?? 0);
    return {
      block: r.ref,
      test: true,
      supplier: r.by === "wayfarer" ? { id: "wayfarer", name: "Wayfarer (test)" } : { id: "harborlight", name: "Harborlight Stays (test)" },
      property: { name: r.name, address: r.address + ", " + j.to.name, place: spot(j.to), near: listed[r.near]?.id ?? "" },
      checkin: addDays(j.start, t?.shift_days ?? 0),
      checkout: addDays(j.start, nights + (t?.shift_days ?? 0)),
      guests: people,
      currency: r.currency,
      room_total: room,
      displayed_total: room,
      extras: [
        { name: "City tax and service fee", amount: r.fee, mandatory: true, payable: "property" },
        { name: "Breakfast", amount: 1500, mandatory: false, payable: "property" },
      ],
      policy: { free_until: r.free, fee: null },
      direct_orders: r.direct,
      accepts_limits: r.direct,
      expires_at: iso(Date.now() + 20 * 60000),
      support: r.by === "wayfarer" ? "help@wayfarer.test" : "desk@harborlight.test",
    };
  });
}

type Op = { kind: string; digest: string; accepted: boolean; code: string | null; offer: Offer | null; until: Date | null };
export function testSupplier(
  db: Db,
  cfg: Config,
): Supplier & {
  change(trip: string, ref: string, change: Change): Promise<void>;
  simulate(order: string, event: Event): Promise<void>;
  checkout(r: SupplierRequest, query: Query): Promise<string>;
} {
  requireBookings(cfg);
  async function offers(q: Q, query: Query, people: number) {
    const rows = (
      await q.query<Tweak>("select ref,extra_minor,shift_days,sold_out from sandbox_supplier_offers where trip_id=$1", [query.trip])
    ).rows;
    const tweak = (ref: string) => rows.find((r) => r.ref === ref);
    return [...flights(query, people, tweak).map(fromFlight), ...stays(query, people, tweak).map(fromStay)].filter(
      (o) => !tweak(o.ref)?.sold_out,
    );
  }
  const op = async (q: Q, id: string) =>
    (await q.query<Op>("select * from sandbox_supplier_ops where operation_id=$1 for update", [id])).rows[0];
  const held = async (q: Q, order: string) =>
    (
      await q.query<Op>(
        "select * from sandbox_supplier_ops where order_id=$1 and kind='hold' and accepted and until>now() order by until desc limit 1",
        [order],
      )
    ).rows[0];
  async function say(q: Q, supplier: string, m: Omit<Message, "event" | "supplier" | "at">, n = "") {
    const event = [m.operation, m.kind, n].filter(Boolean).join(":");
    const e = sealMessage(cfg, { ...m, event, supplier, at: new Date().toISOString() });
    await q.query(
      "insert into sandbox_supplier_messages(order_id,event_id,payload,signature) values ($1,$2,$3,$4) on conflict(event_id) do nothing",
      [m.order, event, e.payload, e.signature],
    );
  }
  const messages = async (q: Q, order: string) =>
    (await q.query<Envelope>("select payload,signature from sandbox_supplier_messages where order_id=$1 order by id", [order])).rows;
  // False for a repeat, or for a reference an earlier lookup closed.
  async function accept(q: Q, r: SupplierRequest, kind: string) {
    const fresh = await q.query(
      `insert into sandbox_supplier_ops(operation_id,order_id,kind,digest,accepted) values ($1,$2,$3,$4,true)
       on conflict(operation_id) do nothing returning operation_id`,
      [r.operation, r.order, kind, r.digest],
    );
    if (fresh.rows.length) return true;
    if ((await op(q, r.operation)).digest !== r.digest) throw new Denied("This booking reference was already used.");
    return false;
  }
  const find = async (q: Q, query: Query, ref: string, people: number, order?: string) =>
    (order && (await held(q, order))?.offer) || ((await offers(q, query, people)).find((o) => o.ref === ref) ?? null);
  // The supplier checks price and per-traveler limits itself before it commits.
  async function record(q: Q, r: SupplierRequest, query: Query, kind: "hold" | "book" | "redirect") {
    const current = await find(q, query, r.offer, r.travelers.length, r.order);
    const supplier = r.offer.split("-")[0] === "kite" ? "kite" : r.offer.startsWith("wayfarer") ? "wayfarer" : "harborlight";
    const base = { order: r.order, operation: r.operation, digest: r.digest };
    if (!(await accept(q, r, kind))) return;
    const refuse = async (why: Message["kind"]) => {
      await q.query("update sandbox_supplier_ops set accepted=false where operation_id=$1", [r.operation]);
      await say(q, supplier, { ...base, kind: why });
    };
    if (r.rehearsal === "sold_out")
      await q.query(
        `insert into sandbox_supplier_offers(trip_id,ref,sold_out) values ($1,$2,true)
         on conflict(trip_id,ref) do update set sold_out=true`,
        [query.trip, r.offer],
      );
    if (!current || r.rehearsal === "sold_out") return refuse("sold_out");
    if (current.total !== r.total || current.currency !== r.currency || termsDigest(current) !== r.terms ||
        (r.hold && (await held(q, r.order))?.code !== r.hold)) return refuse("price_changed");
    const split = shares(current.total, current.travelers);
    if (current.travelers !== r.travelers.length || (kind === "redirect") !== (current.checkout === "supplier") ||
        (kind !== "redirect" && !current.enforcesLimits) ||
        r.travelers.some((t, i) => !Number.isSafeInteger(t.max) || t.max < split[i])) return refuse("over_limit");
    const code = { kite: "KT", harborlight: "HB", wayfarer: "WF" }[supplier] + "-" + r.operation.slice(0, 8).toUpperCase();
    const until = kind === "hold" ? new Date(Date.now() + 24 * 3600000) : null;
    await q.query("update sandbox_supplier_ops set code=$2,offer=$3,until=$4 where operation_id=$1", [
      r.operation,
      code,
      JSON.stringify(current),
      until,
    ]);
    const proof = { ...base, reference: code, total: current.total, currency: current.currency };
    if (kind === "hold") return say(q, supplier, { ...proof, kind: "held", until: until!.toISOString() });
    if (kind === "redirect") return; // Only the buyer sees this code, on the supplier's page.
    if (current.service === "stay") return say(q, supplier, { ...proof, kind: "confirmed" });
    await say(q, supplier, { ...proof, kind: "paid" });
    if (r.rehearsal !== "ticket_later") await say(q, supplier, { ...proof, kind: "ticketed" });
  }
  async function request(r: SupplierRequest, query: Query, kind: "hold" | "book") {
    if (r.rehearsal === "never_arrived") throw new SupplierTimeout();
    const found = await db.tx(async (q) => {
      await record(q, r, query, kind);
      return messages(q, r.order);
    });
    if (r.rehearsal === "response_lost") throw new SupplierTimeout();
    return found;
  }
  return {
    search: async (query, service, people) => (await offers(db, query, people)).filter((o) => o.service === service),
    quote: (query, ref, people, order) => find(db, query, ref, people, order),
    hold: (r, query) => request(r, query, "hold"),
    book: (r, query) => request(r, query, "book"),
    lookup: (order, pending, supplier) =>
      db.tx(async (q) => {
        for (const p of pending) {
          const closed = await q.query(
            `insert into sandbox_supplier_ops(operation_id,order_id,kind,digest,accepted) values ($1,$2,'closed',$3,false)
             on conflict(operation_id) do nothing returning operation_id`,
            [p.operation, order, p.digest],
          );
          if (closed.rows.length) await say(q, supplier, { kind: "not_received", order, ...p });
        }
        return messages(q, order);
      }),
    verify: (order, code) =>
      db.tx(async (q) => {
        const found = (
          await q.query<Op & { operation_id: string }>(
            "select * from sandbox_supplier_ops where order_id=$1 and code=$2 and accepted and kind='redirect'",
            [order, code],
          )
        ).rows[0];
        if (!found?.offer) return [];
        const { total, currency, supplier } = found.offer;
        await say(q, supplier.id, {
          kind: "confirmed",
          order,
          operation: found.operation_id,
          digest: found.digest,
          reference: code,
          total,
          currency,
        });
        return messages(q, order);
      }),
    // The supplier's own checkout page. It answers the buyer, not Poros.
    checkout: async (r, query) => {
      const made = await db.tx(async (q) => {
        await record(q, r, query, "redirect");
        return op(q, r.operation);
      });
      if (!made.accepted || !made.code) throw new Denied("The offer changed or sold out. Nothing was booked. Review the latest offer.");
      return made.code;
    },
    change: async (trip, ref, change) => {
      if (change === "reset") {
        await db.query("delete from sandbox_supplier_offers where trip_id=$1 and ref=$2", [trip, ref]);
        return;
      }
      await db.query(
        `insert into sandbox_supplier_offers(trip_id,ref,extra_minor,shift_days,sold_out) values ($1,$2,$3,$4,$5)
         on conflict(trip_id,ref) do update set extra_minor=$3,shift_days=$4,sold_out=$5`,
        [trip, ref, change === "dearer" ? 4000 : 0, change === "dates" ? 1 : 0, change === "sold_out"],
      );
    },
    simulate: (order, event) =>
      db.tx(async (q) => {
        const made = (
          await q.query<Op & { operation_id: string }>(
            "select * from sandbox_supplier_ops where order_id=$1 and accepted and kind<>'closed' order by (kind='hold'),code limit 1",
            [order],
          )
        ).rows[0];
        if (!made?.offer) throw new Denied("The test supplier has no record of this booking.");
        const { total, currency, supplier, service, cancel } = made.offer;
        const base = { order, operation: made.operation_id, digest: made.digest, reference: made.code!, total, currency };
        const n = String((await messages(q, order)).length);
        const kind = service === "stay" ? ("confirmed" as const) : ("ticketed" as const);
        const ask = (m: Omit<Message, "event" | "supplier" | "at">, k = n) => say(q, supplier.id, m, k);
        if (event === "hold_ended") {
          if (made.kind !== "hold") throw new Denied("There is no hold to end.");
          await q.query("update sandbox_supplier_ops set until=now() where operation_id=$1", [made.operation_id]);
          return ask({ ...base, kind: "hold_ended" });
        }
        if (made.kind === "hold") throw new Denied("This is only a hold.");
        if (event === "ticket") return ask({ ...base, kind: "ticketed" }, "");
        if (event === "repeat") return ask({ ...base, kind });
        if (event === "second_reference") return ask({ ...base, kind, reference: made.code + "-B" });
        const today = new Date().toISOString().slice(0, 10);
        const refund = cancel.free && today <= cancel.free ? total : cancel.fee === null ? 0 : Math.max(0, total - cancel.fee);
        return ask({ ...base, kind: "refunded", refund }, "");
      }),
  };
}
export const sameTerms = (a: Offer, b: Offer) => offerTerms(a) === offerTerms(b);
