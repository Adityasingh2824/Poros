import {
  active,
  permissionText,
  price,
  secured,
  visaRisk,
  type BookingState,
  type Offer,
  type Service,
  type VisaTiming,
} from "../booking.ts";
import { addDays } from "../clock.ts";
import type { Actor, Q } from "./db.ts";
import { one, type Decision } from "./filing.ts";
import { currentOrder, quote } from "./offers.ts";
import { validId } from "./review-context.ts";
import {
  closed,
  coverFor,
  members,
  offerToken,
  partyOf,
  permissionsFor,
  queryOf,
  receive,
  supplierFor,
  withTrip,
  type Order,
  type Shop,
} from "./bookings.ts";
import { testSupplier, type Change, type Event, type SupplierRequest } from "./suppliers.ts";
import { Denied } from "./trips.ts";

// The viewer's own visa timing. Nobody else's is read or returned.
async function timing(q: Q, s: Shop, trip: string, me: string, journey: Parameters<typeof quote>[3]): Promise<VisaTiming> {
  const item = (await quote(q, s.cfg, trip, journey)).items.find((i) => i.id === me);
  const filing = await one<{ decision: Decision | null; filed: string | null; timing: string | null }>(
    q,
    `select f.decision, f.filed_at::date::text filed, f.terms->'route'->>'timing' timing from filings f join cases c on c.id=f.case_id
     where c.trip_id=$1 and c.account_id=$2 and f.state not in ('not_sent','cancelled') order by f.approved_at desc limit 1`,
    trip, me,
  );
  if (filing?.decision) return { kind: filing.decision.outcome === "granted" ? "none" : "refused" };
  if (item?.agreement.kind === "exempt") return { kind: "none" };
  const days = Number((filing?.timing ?? item?.agreement.channel?.timing ?? "").match(/^\d+/)?.[0]);
  if (!days) return { kind: "unknown" };
  return { kind: "expected", by: addDays(filing?.filed ?? new Date().toISOString().slice(0, 10), days), filed: !!filing?.filed };
}

export async function bookingsView(s: Shop, actor: Actor, trip: string, wanted: string[] = []) {
  const base = await withTrip(s, actor, trip, async (q, { me, organizer, journey }) => {
    const all = await members(q, s, trip);
    const nameOf = (id: string) => (id === me ? "You" : (all.find((m) => m.id === id)?.name ?? "A former member"));
    const organizers = all.filter((m) => m.organizer).map((m) => m.id);
    const perms = await permissionsFor(q, trip);
    const now = new Date();
    const visa = await timing(q, s, trip, me, journey);
    const rows = (
      await q.query<Order>(
        `select o.* from booking_orders o where trip_id=$1 and state<>'cancelled' and (created_by=$2 or payer_id=$2
           or exists (select 1 from booking_travelers t where t.order_id=o.id and t.account_id=$2)) order by created_at desc`,
        [trip, me],
      )
    ).rows;
    const bookings = [];
    for (const o of rows) {
      const party = await partyOf(q, o.id);
      const waiting = o.state === "draft" || o.state === "held";
      const mine = party.some((p) => p.account_id === me);
      const codes = await one<{ id: string }>(q, "select id from booking_requests where order_id=$1 and kind='redirect' and state='open'", o.id);
      bookings.push({
        id: o.id,
        service: o.service as Service,
        offer: o.offer as Offer,
        token: o.token,
        state: o.state as BookingState,
        reason: o.reason,
        note: o.plan_note,
        reference: o.reference,
        refund: Number(o.refund_minor),
        holdUntil: o.state === "held" && o.hold_until ? new Date(o.hold_until).toISOString() : null,
        replaces: rows.find((r) => r.id === o.replaces)?.offer.title ?? null,
        replacedBy: rows.find((r) => r.replaces === o.id && secured(r.state))?.offer.title ?? null,
        payer: nameOf(o.payer_id),
        youPay: o.payer_id === me,
        paymentApproved: o.payer_token === o.token,
        starter: nameOf(o.created_by),
        youStarted: o.created_by === me,
        mine,
        myApproval: party.some((p) => p.account_id === me && p.approved_token === o.token),
        checkout: codes?.id ?? null,
        risk: mine ? visaRisk(o.offer, visa) : null,
        travelers: party.map((p) => {
          const c = waiting ? coverFor(o, p, perms, organizers, now) : null;
          // A limit is between the traveler and the organizer it was given to.
          const detail = o.created_by === me || p.account_id === me;
          return {
            key: all.find((m) => m.id === p.account_id)?.key ?? "",
            name: nameOf(p.account_id),
            share: p.share_minor,
            ok: c ? c.ok : true,
            text: !c ? "" : c.ok ? (c.authority === "self" ? "Approved" : detail ? "Covered by a permission" : "Approved") : detail ? c.why.join(". ") : "Not approved yet",
          };
        }),
      });
    }
    const pass = await currentOrder(q, trip);
    const t = (await one<{ budget: number; title: string }>(q, "select budget_minor::float8 budget, title from trips where id=$1", trip))!;
    const usd = (f: (r: Order) => number) => rows.filter((r) => r.offer.currency === "USD").reduce((n, r) => n + f(r), 0);
    const spent = usd((r) => (secured(r.state) || r.state === "refunded" ? r.offer.total - Number(r.refund_minor) : 0));
    const passPaid = pass?.status === "paid" ? pass.total_minor : 0;
    const budget = {
      total: t.budget,
      pass: passPaid,
      booked: spent,
      waiting: usd((r) => (active(r.state) && !secured(r.state) ? r.offer.total : 0)),
      left: t.budget - spent - passPaid,
      other: rows.filter((r) => r.offer.currency !== "USD" && secured(r.state)).map((r) => price(r.offer) + " " + r.offer.currency),
    };
    const view = (p: (typeof perms)[number]) => ({
      id: p.id,
      text: permissionText(p),
      expires: p.expiresAt,
      live: !p.revoked && !p.used && new Date(p.expiresAt) > now,
      status: p.revoked ? "Withdrawn" : p.used ? "Used" : new Date(p.expiresAt) <= now ? "Expired" : "Active",
    });
    return {
      trip,
      title: t.title,
      journey,
      you: { key: all.find((m) => m.id === me)!.key, organizer },
      members: all.map(({ id, ...m }) => ({ ...m, you: id === me })),
      visa,
      bookings,
      budget,
      given: perms.filter((p) => p.account === me).map((p) => ({ ...view(p), organizer: nameOf(p.organizer) })),
      received: perms.filter((p) => p.organizer === me).map((p) => ({ ...view(p), traveler: nameOf(p.account) })),
    };
  });
  const { journey, visa } = base;
  // Everyone can look at offers. Only an organizer can look for other people.
  const keys = base.members.filter((m) => wanted.includes(m.key) && (base.you.organizer || m.you)).map((m) => m.key);
  const travelers = keys.length ? keys : base.you.organizer ? base.members.map((m) => m.key) : [base.you.key];
  const dated = !!(journey.start && journey.end && journey.from && journey.to);
  const search = async (service: Service, people: number) =>
    dated
      ? (await supplierFor(s).search(queryOf(trip, journey), service, people)).map((offer) => ({
          offer,
          token: offerToken(s, trip, offer),
          risk: visaRisk(offer, visa),
          over: offer.currency === "USD" && offer.total > base.budget.left ? offer.total - base.budget.left : 0,
        }))
      : [];
  const mine = travelers.includes(base.you.key);
  const clean = (rows: Awaited<ReturnType<typeof search>>, include: boolean) => rows.map((r) => ({ ...r, risk: include ? r.risk : null }));
  // A sold-out or finished choice gets fresh alternatives. Nothing is booked.
  const alternatives: Record<string, Awaited<ReturnType<typeof search>>> = {};
  for (const b of base.bookings.filter((x) => x.state === "sold_out"))
    alternatives[b.id] = clean(await search(b.service, b.travelers.length), b.mine)
      .filter((r) => r.offer.ref !== b.offer.ref && (b.travelers.length === 1 || r.offer.checkout === "poros"))
      .toSorted((a, b) => a.over - b.over || a.offer.total - b.offer.total);
  return {
    ...base,
    dated,
    travelers,
    flights: clean(await search("flight", travelers.length), mine),
    stays: clean(await search("stay", travelers.length), mine),
    alternatives,
  };
}
export type BookingsView = Awaited<ReturnType<typeof bookingsView>>;
export type BookingRow = BookingsView["bookings"][number];
export type OfferRow = BookingsView["flights"][number];

// ------------------------------------------------- Simulated supplier's own site
async function checkoutFor(s: Shop, actor: Actor, operation: string) {
  if (!validId(operation)) throw closed();
  const ref = await one<{ trip_id: string }>(
    s.db,
    "select o.trip_id from booking_requests r join booking_orders o on o.id=r.order_id where r.id=$1 and r.kind='redirect'",
    operation,
  );
  if (!ref) throw closed();
  return withTrip(s, actor, ref.trip_id, async (q, { me, journey }) => {
    const o = await one<Order & { request: string }>(
      q,
      `select o.*, r.state request from booking_requests r join booking_orders o on o.id=r.order_id
       join booking_travelers t on t.order_id=o.id and t.account_id=$2 where r.id=$1`,
      operation, me,
    );
    if (!o) throw closed();
    return { o, name: actor.displayName || "Traveler", query: queryOf(ref.trip_id, journey) };
  });
}
export async function supplierPage(s: Shop, actor: Actor, operation: string) {
  const { o } = await checkoutFor(s, actor, operation);
  const made = await one<{ code: string | null }>(s.db, "select code from sandbox_supplier_ops where operation_id=$1 and accepted", operation);
  return { trip: o.trip_id, offer: o.offer, open: o.request === "open" && o.state === "redirected", code: made?.code ?? null };
}
export async function supplierCheckout(s: Shop, actor: Actor, operation: string) {
  const { o, name, query } = await checkoutFor(s, actor, operation);
  if (o.request !== "open" || o.state !== "redirected") throw new Denied("This checkout is closed.");
  const request: SupplierRequest = {
    operation, order: o.id, digest: o.token, offer: o.offer.ref, total: o.offer.total, currency: o.offer.currency,
    travelers: [{ name, max: o.offer.total }], rehearsal: "normal",
  };
  await testSupplier(s.db, s.cfg).checkout(request, query);
}

// ----------------------------------------------------------- Test controls only
export async function simulateOffer(s: Shop, actor: Actor, trip: string, ref: string, change: Change) {
  await withTrip(s, actor, trip, async () => {});
  if (!/^[a-z-]{3,30}$/.test(ref) || !["dearer", "dates", "sold_out", "reset"].includes(change)) throw closed();
  await testSupplier(s.db, s.cfg).change(trip, ref, change);
}
export async function simulateBooking(s: Shop, actor: Actor, trip: string, id: string, event: Event) {
  const view = await withTrip(s, actor, trip, async (q, { me }) => {
    if (!validId(id) || !["ticket", "repeat", "second_reference", "cancel", "hold_ended"].includes(event)) throw closed();
    const o = await one<Order>(q, "select * from booking_orders where id=$1 and trip_id=$2", id, trip);
    if (!o || ![o.created_by, o.payer_id, ...(await partyOf(q, id)).map((p) => p.account_id)].includes(me)) throw closed();
    return o;
  });
  const supplier = testSupplier(s.db, s.cfg);
  await supplier.simulate(id, event);
  await receive(s, id, await supplier.lookup(id, [], view.supplier));
}
