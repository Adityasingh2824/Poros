import { dayName, daysBetween } from "./clock.ts";
import { showMoney, type Money } from "./places.ts";

// One offer format for every supplier, plus the rules a delegated booking must
// pass. Pure code: the screens explain a limit with the same function the
// server uses to enforce it.
export type Service = "flight" | "stay";
export const services: Record<Service, string> = { flight: "Flight", stay: "Place to stay" };
export type Spot = { id: string; name: string };
// due "stay" means the traveler pays at the property. It still counts.
export type Charge = { label: string; amount: number; due: "now" | "stay" };
export type FlightTimes = { depart: string; arrive: string };
export type Offer = {
  ref: string;
  service: Service;
  supplier: { id: string; name: string };
  title: string;
  from: Spot | null; // flights only
  to: Spot;
  via: string[];
  start: string; // departure or check-in date
  end: string; // return or check-out date
  out: FlightTimes | null; // local times
  back: FlightTimes | null;
  address: string | null;
  near: string; // closest listed place, for route estimates
  travelers: number;
  charges: Charge[];
  total: number; // every mandatory charge, for all travelers
  currency: string;
  expiresAt: string;
  cancel: { free: string | null; fee: number | null; text: string }; // last free date, then the fee or null for no refund
  support: { seller: string; changes: string; refunds: string; contact: string };
  checkout: "poros" | "supplier";
  enforcesLimits: boolean;
  holds: boolean;
  state: "simulated";
};
export const price = (o: Pick<Offer, "total" | "currency">) => showMoney({ amount: o.total, currency: o.currency });
export function totalWithCurrency(o: Pick<Offer, "total" | "currency">) {
  const display = price(o);
  return display.includes(o.currency) ? display : display + " " + o.currency;
}
const dated = (value: string) => dayName(value) + " " + value.slice(0, 4);
// What an approval covers. A renewed expiry alone changes nothing for the buyer.
export const offerTerms = ({ expiresAt: _, ...terms }: Offer) => JSON.stringify(terms);
export function shares(total: number, people: number) {
  const each = Math.floor(total / people);
  return Array.from({ length: people }, (_, i) => each + (i < total - each * people ? 1 : 0));
}

// ---------------------------------------------------------- Supplier records
class BadOffer extends Error {}
const need = (ok: unknown, what: string) => {
  if (!ok) throw new BadOffer("Incomplete supplier offer: " + what);
};
export const bookingDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const expiry = (v: string) => typeof v === "string" && bookingDate(v.slice(0, 10)) &&
  /T\d\d:\d\d.*(Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v));
const validSpot = (s: Spot) => s?.id && s.name;
const cents = (v: string) => {
  need(/^\d{1,7}\.\d\d$/.test(v), "amount");
  return Math.round(Number(v) * 100);
};
export type RawFlight = {
  id: string;
  live_mode: boolean;
  owner: { code: string; name: string };
  fare: string;
  slices: { origin: Spot; destination: Spot; via: string[]; date: string; departing_at: string | null; arriving_at: string | null }[];
  passengers: number;
  base_amount: string;
  tax_amount: string;
  carrier_charges: string;
  total_amount: string;
  total_currency: string;
  conditions: { refund_before: string | null; penalty_amount: string | null };
  payment_requirements: { instant_only: boolean };
  expires_at: string;
  support: string;
};
export type RawStay = {
  block: string;
  test: boolean;
  supplier: { id: string; name: string };
  property: { name: string; address: string; place: Spot; near: string };
  checkin: string;
  checkout: string;
  guests: number;
  currency: string;
  room_total: number;
  displayed_total: number; // what the supplier advertises
  extras: { name: string; amount: number; mandatory: boolean; payable: "booking" | "property" }[];
  policy: { free_until: string | null; fee: number | null };
  direct_orders: boolean;
  accepts_limits: boolean;
  expires_at: string;
  support: string;
};
const terms = (free: string | null, fee: number | null, currency: string) =>
  free
    ? "Free cancellation until " + dated(free) + ". After that, " +
      (fee === null ? "no refund." : "a " + showMoney({ amount: fee, currency }) + " fee applies.")
    : "No refund if you cancel.";
export function fromFlight(r: RawFlight): Offer {
  const [go, back] = r.slices;
  need(r.live_mode === false, "only test offers are accepted");
  need(r.id && r.owner?.code && r.owner.name && r.fare && r.support, "supplier");
  need(r.slices.length === 2 && bookingDate(go.date) && bookingDate(back.date) && back.date >= go.date, "dates");
  need(validSpot(go.origin) && validSpot(go.destination) && go.origin.id === back.destination?.id &&
    go.destination.id === back.origin?.id && Array.isArray(go.via) && go.via.every(Boolean) &&
    JSON.stringify(go.via.toReversed()) === JSON.stringify(back.via), "route");
  need(Number.isInteger(r.passengers) && r.passengers > 0, "travelers");
  need(/^[A-Z]{3}$/.test(r.total_currency) && expiry(r.expires_at), "currency or expiry");
  const charges: Charge[] = [
    { label: "Fare", amount: cents(r.base_amount), due: "now" },
    { label: "Taxes and airport fees", amount: cents(r.tax_amount), due: "now" },
    { label: "Carrier charges", amount: cents(r.carrier_charges), due: "now" },
  ];
  const total = charges.reduce((n, c) => n + c.amount, 0);
  need(total === cents(r.total_amount) && total > 0, "charges don't add up");
  const { refund_before: free, penalty_amount: fee } = r.conditions;
  need(free === null || bookingDate(free), "cancellation terms");
  const times = (s: RawFlight["slices"][number]) =>
    s.departing_at && s.arriving_at ? { depart: s.departing_at, arrive: s.arriving_at } : null;
  return {
    ref: r.id,
    service: "flight",
    supplier: { id: r.owner.code, name: r.owner.name },
    title: r.fare,
    from: go.origin,
    to: go.destination,
    via: go.via,
    start: go.date,
    end: back.date,
    out: times(go),
    back: times(back),
    address: null,
    near: "",
    travelers: r.passengers,
    charges,
    total,
    currency: r.total_currency,
    expiresAt: r.expires_at,
    cancel: { free, fee: fee === null ? null : cents(fee), text: terms(free, fee === null ? null : cents(fee), r.total_currency) },
    support: { seller: r.owner.name, changes: r.owner.name, refunds: r.owner.name, contact: r.support },
    checkout: "poros",
    enforcesLimits: true,
    holds: !r.payment_requirements.instant_only,
    state: "simulated",
  };
}
export function fromStay(r: RawStay): Offer {
  need(r.test === true, "only test offers are accepted");
  need(r.block && r.supplier?.id && r.supplier.name && r.support && r.property?.address &&
    r.property.name && validSpot(r.property.place), "supplier or property");
  need(bookingDate(r.checkin) && bookingDate(r.checkout) && r.checkout > r.checkin, "dates");
  need(Number.isInteger(r.guests) && r.guests > 0, "travelers");
  need(/^[A-Z]{3}$/.test(r.currency) && expiry(r.expires_at), "currency or expiry");
  need(Number.isSafeInteger(r.room_total) && r.room_total > 0 && Array.isArray(r.extras) &&
    r.extras.every((e) => e.name && Number.isSafeInteger(e.amount) && e.amount >= 0 &&
      typeof e.mandatory === "boolean" && ["booking", "property"].includes(e.payable)), "amount");
  need(r.policy && (r.policy.free_until === null || bookingDate(r.policy.free_until)) &&
    (r.policy.fee === null || (Number.isSafeInteger(r.policy.fee) && r.policy.fee >= 0)), "cancellation terms");
  // The advertised price may leave out fees that every guest must pay.
  const charges: Charge[] = [
    { label: "Room, " + daysBetween(r.checkin, r.checkout) + " nights", amount: r.room_total, due: "now" },
    ...r.extras
      .filter((e) => e.mandatory)
      .map((e): Charge => ({ label: e.name, amount: e.amount, due: e.payable === "property" ? "stay" : "now" })),
  ];
  return {
    ref: r.block,
    service: "stay",
    supplier: r.supplier,
    title: r.property.name,
    from: null,
    to: r.property.place,
    via: [],
    start: r.checkin,
    end: r.checkout,
    out: null,
    back: null,
    address: r.property.address,
    near: r.property.near,
    travelers: r.guests,
    charges,
    total: charges.reduce((n, c) => n + c.amount, 0),
    currency: r.currency,
    expiresAt: r.expires_at,
    cancel: { free: r.policy.free_until, fee: r.policy.fee, text: terms(r.policy.free_until, r.policy.fee, r.currency) },
    support: { seller: r.supplier.name, changes: r.supplier.name, refunds: r.supplier.name, contact: r.support },
    checkout: r.direct_orders === true && r.accepts_limits === true ? "poros" : "supplier",
    enforcesLimits: r.direct_orders === true && r.accepts_limits === true,
    holds: false,
    state: "simulated",
  };
}

// ----------------------------------------------------------- Delegated limits
export type Permission = {
  id: string;
  service: Service;
  from: Spot | null;
  via: string[];
  to: Spot;
  start: string;
  end: string;
  max: Money;
  // Earliest acceptable free-cancellation date. Null accepts any terms.
  freeUntil: string | null;
  expiresAt: string;
  revoked: boolean;
  used: boolean;
};
export const permissionText = (p: Permission) =>
  [
    "One " + (p.service === "flight" ? "return flight" : "stay"),
    p.from ? [p.from.name, ...p.via, p.to.name].join(" → ") : "in " + p.to.name,
    p.start + " to " + p.end,
    "up to " + totalWithCurrency({ total: p.max.amount, currency: p.max.currency }) + " including taxes and fees",
    p.freeUntil ? "free cancellation until at least " + p.freeUntil : "any cancellation terms",
  ].join(" · ");
// Every reason a permission doesn't cover an offer. Empty means it does.
export function limits(p: Permission, o: Offer, share: number, now = new Date()): string[] {
  const why: string[] = [];
  if (p.revoked) why.push("Permission was withdrawn");
  if (p.used) why.push("Permission was already used");
  if (!(new Date(p.expiresAt) > now)) why.push("Permission expired");
  if (p.service !== o.service) why.push("Permission is for another service");
  if (p.to.id !== o.to.id || (p.from?.id ?? null) !== (o.from?.id ?? null) ||
    JSON.stringify(p.via) !== JSON.stringify(o.via)) why.push("Different route");
  if (p.start !== o.start || p.end !== o.end) why.push("Different dates");
  if (p.max.currency !== o.currency) why.push("Different currency");
  else if (share > p.max.amount)
    why.push(showMoney({ amount: share, currency: o.currency }) + " is over the " + showMoney(p.max) + " limit");
  if (p.freeUntil && (!o.cancel.free || o.cancel.free < p.freeUntil)) why.push("Cancellation terms are stricter than agreed");
  if (!o.enforcesLimits) why.push("This supplier can’t apply a delegated limit");
  return why;
}

// --------------------------------------------------------------------- Status
export const bookingStates = {
  draft: "Not booked · waiting for approvals",
  held: "Held, not booked",
  redirected: "Supplier checkout opened · not confirmed",
  unconfirmed: "Checking with supplier",
  paid: "Paid · ticket not issued yet",
  ticketed: "Ticket issued",
  confirmed: "Stay confirmed",
  sold_out: "Sold out · nothing booked",
  cancelled: "Closed · nothing booked",
  refunded: "Cancelled with the supplier",
};
export type BookingState = keyof typeof bookingStates;
export const secured = (s: BookingState) => s === "paid" || s === "ticketed" || s === "confirmed";
export const active = (s: BookingState) => secured(s) || s === "held" || s === "redirected" || s === "unconfirmed";

// ------------------------------------------------------------ Visa timing risk
// Seen only by the traveler it describes.
export type VisaTiming =
  | { kind: "none" }
  | { kind: "expected"; by: string; filed: boolean }
  | { kind: "unknown" }
  | { kind: "refused" };
export function visaRisk(o: Pick<Offer, "cancel">, v: VisaTiming): { warn: boolean; text: string } | null {
  if (v.kind === "none") return null;
  const free = o.cancel.free;
  const ends = free ? "Free cancellation ends " + dated(free) : "You can’t cancel this for a refund";
  if (v.kind === "refused") return { warn: true, text: ends + ". Your recorded visa decision was a refusal." };
  if (v.kind === "unknown")
    return { warn: true, text: ends + ". We have no verified visa decision date for your journey." };
  const due = dated(v.by) + (v.filed ? "" : " at the earliest, if you filed today");
  if (!free) return { warn: true, text: ends + ". Your visa decision is expected " + due + "." };
  return free < v.by
    ? { warn: true, text: ends + ", before your visa decision is expected on " + due + "." }
    : { warn: false, text: "Your visa decision is expected " + due + ". Approval is never guaranteed." };
}

// ---------------------------------------------------------------- Live access
// Candidates from the roadmap. Nothing is connected, so every action waits.
export const supplierActions = {
  search: "Search live offers",
  reprice: "Reprice at checkout",
  book: "Create an order",
  status: "Look up an order after a timeout",
  change: "Change or cancel an order",
  refund: "Receive refund notices",
  limits: "Enforce delegated limits",
} as const;
export type SupplierAction = keyof typeof supplierActions;
export const liveSuppliers: { name: string; use: string; awaiting: SupplierAction[] }[] = [
  { name: "Duffel", use: "Flights, holds and tickets", awaiting: ["search", "reprice", "book", "status", "change", "refund", "limits"] },
  { name: "Booking.com orders", use: "Stays booked through Poros", awaiting: ["search", "reprice", "book", "status", "change", "refund", "limits"] },
  { name: "Booking.com checkout links", use: "Stays booked on the supplier’s site", awaiting: ["search", "status", "refund"] },
];
