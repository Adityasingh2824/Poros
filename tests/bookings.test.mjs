import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { config } from "../lib/server/config.ts";
import { memoryStore } from "../lib/server/storage.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { createTrip, Denied, removeMember } from "../lib/server/trips.ts";
import { planView, savePersonal } from "../lib/server/itinerary.ts";
import { openApplication, applicationView, changeApplication } from "../lib/server/reviews.ts";
import { assignReview, specialistView } from "../lib/server/specialists.ts";
import { approveFiling, completeStep, reconcileFiling } from "../lib/server/filing.ts";
import { filingView } from "../lib/server/filing-desk.ts";
import { fromFlight, fromStay, limits, liveSuppliers, offerTerms, shares, visaRisk } from "../lib/booking.ts";
import {
  approveBooking, checkBooking, closeBooking, closeCheckout, confirmCode, grantPermission, openCheckout,
  receive, reconcileBooking, revokePermission, sendBooking, startBooking,
} from "../lib/server/bookings.ts";
import { bookingsView, simulateBooking, simulateOffer, supplierCheckout, supplierPage } from "../lib/server/booking-view.ts";
import { sealMessage, termsDigest, testSupplier } from "../lib/server/suppliers.ts";
import { testTrip } from "../lib/visa/fixtures.ts";
import { setupReview } from "./review-fixture.mjs";

const cfg = config({ POROS_TEST_MODE: "1", POROS_SECRET_KEY: randomBytes(32).toString("base64") });
let db, s;
before(async () => {
  process.env.POROS_QUIET = "1";
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  s = { cfg, db, store: memoryStore(), testMode: true, appUrl: cfg.appUrl };
});
after(async () => await db?.close());
const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
const count = async (sql, ...args) => (await one("select count(*)::int as n from " + sql, ...args)).n;
const drain = async () => {
  while (await runOnce(s, "booking")) {}
};

async function setup(issuer = "IN", purpose = "Tourism") {
  const p = await setupReview(s, issuer, purpose);
  const { lea, ines, trip } = p;
  const view = (who = lea, wanted) => bookingsView(s, who, trip, wanted);
  const first = await view();
  const key = Object.fromEntries(first.members.map((m) => [m.you ? "lea" : "ines", m.key]));
  const get = async (id, who = lea) => (await view(who)).bookings.find((b) => b.id === id);
  // Choose an offer by its supplier reference.
  const start = async (ref, who = [key.lea, key.ines], opts = {}) => {
    const { by = lea, payer = key.lea, replaces } = opts;
    const v = await view(lea, who);
    const row = [...v.flights, ...v.stays].find((o) => o.offer.ref === ref);
    return startBooking(s, by, trip, { ref, token: row.token, travelers: who, payer, replaces });
  };
  const grant = (over = {}) =>
    grantPermission(s, ines, trip, {
      organizer: key.lea, service: "flight", start: testTrip.start, end: testTrip.end,
      max: 60000, currency: "USD", freeUntil: "", days: 3, ...over,
    });
  const approve = async (id, what, who = lea) => approveBooking(s, who, trip, id, (await get(id, who)).token, what);
  const send = async (id, kind = "book", rehearsal) => sendBooking(s, lea, trip, id, (await get(id)).token, kind, rehearsal);
  // Both travelers approve directly, then the payer approves and it is sent.
  const book = async (ref, who, opts = {}) => {
    const id = await start(ref, who, opts);
    if (!who || who.includes(key.ines)) await approve(id, "share", ines);
    await approve(id, "payment");
    return { id, state: await send(id, "book", opts.rehearsal) };
  };
  return { ...p, view, key, get, start, grant, approve, send, book };
}

test("normalizes each supplier's record and rejects incomplete or live ones", async () => {
  const t = await setup();
  const { flights, stays } = await t.view(t.lea, [t.key.ines]);
  const flex = flights.find((f) => f.offer.ref === "kite-flex").offer;
  assert.equal(flex.total, 58000);
  assert.deepEqual(flex.charges.map((c) => c.amount), [45500, 9800, 2700]);
  assert.deepEqual([flex.from.name, flex.to.name, ...flex.via], ["Toronto", "Nairobi", "Doha"]);
  assert.equal(flex.support.refunds, "Kite Air (test)");
  const house = stays.find((x) => x.offer.ref === "harbor-house").offer;
  // The room price alone hides a mandatory fee. Breakfast is optional.
  assert.equal(house.total, 5200 * 12 + 6400);
  assert.deepEqual(house.charges.map((c) => c.due), ["now", "stay"]);
  const loft = stays.find((x) => x.offer.ref === "wayfarer-loft").offer;
  assert.deepEqual([loft.currency, loft.checkout, loft.enforcesLimits], ["KES", "supplier", false]);
  const raw = {
    id: "x", live_mode: false, owner: { code: "k", name: "K" }, fare: "F", passengers: 1, base_amount: "10.00", tax_amount: "2.00",
    carrier_charges: "0.00", total_amount: "12.00", total_currency: "USD", support: "s", expires_at: "2027-01-01T00:00:00Z",
    conditions: { refund_before: null, penalty_amount: null }, payment_requirements: { instant_only: true },
    slices: [
      { origin: { id: "a", name: "A" }, destination: { id: "b", name: "B" }, via: [], date: "2027-05-12", departing_at: null, arriving_at: null },
      { origin: { id: "b", name: "B" }, destination: { id: "a", name: "A" }, via: [], date: "2027-05-24", departing_at: null, arriving_at: null },
    ],
  };
  assert.equal(fromFlight(raw).total, 1200);
  for (const bad of [{ live_mode: true }, { total_amount: "11.00" }, { expires_at: "" }, { expires_at: "invalid" },
    { support: "" }, { total_currency: "$" }, { conditions: { refund_before: "2027-02-30", penalty_amount: null } }])
    assert.throws(() => fromFlight({ ...raw, ...bad }), /Incomplete/);
  assert.throws(() => fromStay({ test: false }), /Incomplete/);
  const noLimits = {
    block: "test", test: true, supplier: house.supplier, property: { ...house, name: house.title, place: house.to },
    checkin: house.start, checkout: house.end, guests: 1, currency: "USD", room_total: 50000, displayed_total: 50000,
    extras: [{ name: "Tax", amount: 8000, mandatory: true, payable: "property" }],
    policy: { free_until: null, fee: null }, direct_orders: true, accepts_limits: false,
    expires_at: house.expiresAt, support: house.support.contact,
  };
  assert.equal(fromStay(noLimits).checkout, "supplier");
  assert.throws(() => fromStay({ ...noLimits, extras: [{ ...noLimits.extras[0], mandatory: undefined }] }), /Incomplete/);
  assert.deepEqual(shares(100, 3), [34, 33, 33]);
  for (const l of liveSuppliers) assert.ok(l.awaiting.length);
});

test("a cancellation deadline is compared with the viewer's own visa timing", async () => {
  const cancel = (free) => ({ cancel: { free, fee: null, text: "" } });
  const by = (d) => ({ kind: "expected", by: d, filed: true });
  assert.equal(visaRisk(cancel("2027-05-01"), by("2027-05-04")).warn, true);
  assert.equal(visaRisk(cancel("2027-05-05"), by("2027-05-04")).warn, false);
  assert.equal(visaRisk(cancel(null), by("2027-05-04")).warn, true);
  assert.equal(visaRisk(cancel("2027-05-05"), { kind: "unknown" }).warn, true);
  assert.equal(visaRisk(cancel(null), { kind: "none" }), null);
  const t = await setup("NZ");
  const pick = (v, ref) => [...v.flights, ...v.stays].find((o) => o.offer.ref === ref).risk;
  // Lea needs an eVisa. Inês is exempt, so the same offer carries no warning.
  const lea = await t.view();
  assert.equal(pick(lea, "saver-rooms").warn, true);
  assert.equal(pick(lea, "harbor-house").warn, false);
  assert.equal(pick(await t.view(t.ines), "saver-rooms"), null);
  // Looking for someone else never shows their timing, or your own.
  assert.equal(pick(await t.view(t.lea, [t.key.ines]), "saver-rooms"), null);
});

test("$580 fits a $600 permission, and the payer approves separately", async () => {
  const t = await setup();
  await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  assert.equal((await t.get(id)).travelers[0].ok, true);
  await assert.rejects(() => t.send(id), /payer hasn’t approved the final \$580/);
  await assert.rejects(() => t.approve(id, "payment", t.ines), /Only the payer/);
  await t.approve(id, "payment");
  assert.equal(await t.send(id), "ticketed");
  const row = await one("select authority,permission_id from booking_travelers where order_id=$1", id);
  assert.equal(row.authority, "permission");
  // A permission covers one purchase.
  assert.equal((await t.view()).received[0].status, "Used");
  await assert.rejects(() => t.start("kite-basic", [t.key.ines]), /already has an open or confirmed flight/);
});

test("a reprice to $620 stops checkout and ends every approval", async () => {
  const t = await setup();
  await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  await t.approve(id, "payment");
  await simulateOffer(s, t.lea, t.trip, "kite-flex", "dearer");
  assert.equal(await t.send(id), "draft");
  assert.equal(await count("sandbox_supplier_ops where order_id=$1", id), 0);
  const b = await t.get(id);
  assert.equal(b.offer.total, 62000);
  assert.match(b.reason, /\$580 is now \$620/);
  assert.equal(b.paymentApproved, false);
  assert.match(b.travelers[0].text, /\$620 is over the \$600 limit/);
  await t.approve(id, "payment");
  await assert.rejects(() => t.send(id), /over the \$600 limit/);
  // The traveler can still agree to the new price directly.
  await t.approve(id, "share", t.ines);
  assert.equal(await t.send(id), "ticketed");
  assert.equal(await count("booking_permissions where used_by=$1", id), 0);
});

test("a date change needs new approvals and falls outside the permission", async () => {
  const t = await setup();
  await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  await t.approve(id, "payment");
  await simulateOffer(s, t.lea, t.trip, "kite-flex", "dates");
  assert.equal(await t.send(id), "draft");
  await t.approve(id, "payment");
  await assert.rejects(() => t.send(id), /Different dates/);
  assert.match((await t.get(id)).reason, /the dates moved/);
  assert.match((await t.get(id, t.ines)).risk.text, /no verified visa decision date/);
});

test("a new price inside the cap and a return to the original terms cannot replay old approvals", async () => {
  const t = await setup();
  await t.grant({ max: 65000 });
  const id = await t.start("kite-flex", [t.key.ines]);
  const original = (await t.get(id)).token;
  await t.approve(id, "payment");
  await simulateOffer(s, t.lea, t.trip, "kite-flex", "dearer");
  assert.equal(await t.send(id), "draft");
  await t.approve(id, "payment");
  await assert.rejects(() => t.send(id), /personally/);
  await simulateOffer(s, t.lea, t.trip, "kite-flex", "reset");
  assert.equal(await t.send(id), "draft");
  await assert.rejects(() => approveBooking(s, t.lea, t.trip, id, original, "payment"), /changed/);
  assert.equal(await count("booking_requests where order_id=$1", id), 0);
});

test("the supplier checks each cap and catches a date change after the final quote", async () => {
  for (const dates of [false, true]) {
    const t = await setup();
    await t.grant();
    const id = await t.start("kite-flex");
    await t.approve(id, "payment");
    const real = testSupplier(db, cfg);
    const supplier = { ...real, async book(r, query) {
      if (dates) await real.change(t.trip, r.offer, "dates");
      else {
        r.travelers[0].max = 57000;
        r.travelers[1].max = 61000;
      }
      return real.book(r, query);
    } };
    assert.equal(await sendBooking({ ...s, supplier }, t.lea, t.trip, id, (await t.get(id)).token, "book"), "draft");
    assert.equal(await count("sandbox_supplier_ops where order_id=$1 and accepted", id), 0);
    assert.equal(await count("separate_charges where booking_id=$1", id), 0);
    assert.equal((await t.get(id)).paymentApproved, false);
  }
});

test("a changed supplier checkout cannot charge, and a new attempt needs a fresh code", async () => {
  const t = await setup();
  const id = await t.start("wayfarer-loft", [t.key.ines]);
  const op = await openCheckout(s, t.ines, t.trip, id, (await t.get(id)).token);
  assert.equal((await t.get(id)).checkout, null);
  await simulateOffer(s, t.ines, t.trip, "wayfarer-loft", "dates");
  await assert.rejects(() => supplierCheckout(s, t.ines, op), /changed/);
  await assert.rejects(() => supplierCheckout(s, t.ines, op), /closed/);
  assert.equal((await t.get(id)).state, "draft");
  assert.equal(await count("sandbox_supplier_ops where order_id=$1 and accepted", id), 0);
});

test("concurrent submits and concurrent lookups keep one purchase and one schedule change", async () => {
  const t = await setup();
  const id = await t.start("kite-flex");
  await t.approve(id, "share", t.ines);
  await t.approve(id, "payment");
  const { token } = await t.get(id);
  const submit = () => sendBooking(s, t.lea, t.trip, id, token, "book", "ticket_later");
  const attempts = await Promise.allSettled([submit(), submit()]);
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  assert.equal((await t.get(id)).state, "paid");
  assert.equal((await planView(s, t.lea, t.trip)).plan.settings.out, null);
  assert.equal((await t.view()).budget.booked, 116000);
  await testSupplier(db, cfg).simulate(id, "ticket");
  await Promise.all([reconcileBooking(s, id), reconcileBooking(s, id)]);
  assert.equal((await t.get(id)).state, "ticketed");
  assert.equal((await planView(s, t.lea, t.trip)).plan.rev, 1);
  for (const table of ["booking_requests", "sandbox_supplier_ops"])
    assert.equal(await count(table + " where order_id=$1", id), 1);
  assert.equal(await count("separate_charges where booking_id=$1", id), 1);
});

test("every limit is checked: service, route, dates, currency, terms, time", async () => {
  const t = await setup();
  const { offer } = (await t.view(t.lea, [t.key.ines])).flights[0];
  const p = {
    id: "p", service: "flight", from: offer.from, via: offer.via, to: offer.to, start: offer.start, end: offer.end,
    max: { amount: 60000, currency: "USD" }, freeUntil: null, expiresAt: "2099-01-01T00:00:00Z", revoked: false, used: false,
  };
  assert.deepEqual(limits(p, offer, 58000), []);
  assert.deepEqual(limits(p, offer, 60000), []);
  for (const [over, why] of [
    [{ service: "stay" }, /another service/],
    [{ to: { id: "x", name: "X" } }, /route/],
    [{ via: ["Lisbon"] }, /route/],
    [{ end: "2027-05-25" }, /dates/],
    [{ max: { amount: 90000, currency: "CAD" } }, /currency/],
    [{ freeUntil: "2027-05-12" }, /stricter/],
    [{ expiresAt: "2026-01-01T00:00:00Z" }, /expired/],
    [{ revoked: true }, /withdrawn/],
    [{ used: true }, /already used/],
  ])
    assert.match(limits({ ...p, ...over }, offer, 58000).join(), why);
  assert.match(limits(p, offer, 60001).join(), /over the/);
  // Only the traveler grants, to an organizer, and a new limit ends the old one.
  await assert.rejects(() => t.grant({ organizer: t.key.ines }), /another organizer/);
  await assert.rejects(() => t.grant({ days: 400 }), /how long/);
  await t.grant();
  await t.grant({ max: 50000 });
  assert.deepEqual((await t.view(t.ines)).given.map((g) => g.status), ["Active", "Withdrawn"]);
  const id = await t.start("kite-flex", [t.key.ines]);
  assert.equal((await t.get(id)).travelers[0].ok, false);
});

test("a permission withdrawn in another tab blocks the open purchase", async () => {
  const t = await setup();
  const permission = await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  await t.approve(id, "payment");
  const { token } = await t.get(id); // The page the organizer still has open.
  await assert.rejects(() => revokePermission(s, t.lea, t.trip, permission), Denied);
  await revokePermission(s, t.ines, t.trip, permission);
  await assert.rejects(() => sendBooking(s, t.lea, t.trip, id, token, "book"), /withdrawn/);
  assert.equal(await count("booking_requests where order_id=$1", id), 0);
  assert.equal((await t.get(id)).state, "draft");
  // So does leaving the trip.
  await t.grant();
  await removeMember(db, t.lea, t.trip, t.ines.accountId);
  await assert.rejects(() => sendBooking(s, t.lea, t.trip, id, token, "book"), /No longer on this trip/);
});

test("taxes due at the property count, and an active hold cannot outlive the traveler's permission", async () => {
  const t = await setup();
  await t.grant({ service: "stay", max: 65000 });
  const hotel = await t.start("harbor-house", [t.key.ines]);
  await t.approve(hotel, "payment");
  await assert.rejects(() => t.send(hotel), /\$688 is over the \$650 limit/);
  const permission = await t.grant();
  const flight = await t.start("kite-flex", [t.key.ines]);
  await t.send(flight, "hold");
  await t.approve(flight, "payment");
  await revokePermission(s, t.ines, t.trip, permission);
  await assert.rejects(() => t.send(flight), /withdrawn/);
  assert.equal(await count("booking_requests where kind='book' and order_id in ($1,$2)", hotel, flight), 0);
  assert.equal(await count("separate_charges where trip_id=$1", t.trip), 0);
});

test("withdrawal between the price check and the purchase still wins", async () => {
  const t = await setup();
  const permission = await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  await t.approve(id, "payment");
  const real = testSupplier(db, cfg);
  let booked = 0;
  const supplier = {
    ...real,
    quote: async (...a) => {
      await revokePermission(s, t.ines, t.trip, permission);
      return real.quote(...a);
    },
    book: () => booked++,
  };
  const { token } = await t.get(id);
  await assert.rejects(() => sendBooking({ ...s, supplier }, t.lea, t.trip, id, token, "book"), /withdrawn/);
  assert.equal(booked, 0);
});

test("every traveler must agree, and only an organizer books for others", async () => {
  const t = await setup();
  const id = await t.start("kite-flex");
  await t.approve(id, "payment");
  await assert.rejects(() => t.send(id), /No approval yet/);
  await t.grant();
  assert.equal(await t.send(id), "ticketed");
  const rows = (await db.query("select authority from booking_travelers where order_id=$1 order by 1", [id])).rows;
  assert.deepEqual(rows.map((r) => r.authority), ["permission", "self"]);
  await assert.rejects(() => t.start("harbor-house", [t.key.lea], { by: t.ines }), /Only an organizer/);
});

test("an uncertain order is looked up, never sent twice", async () => {
  const t = await setup();
  const lost = await t.book("kite-flex", undefined, { rehearsal: "response_lost" });
  assert.equal(lost.state, "unconfirmed");
  await assert.rejects(() => t.send(lost.id), /already sent/);
  await assert.rejects(() => t.start("kite-basic"), /already has an open/);
  await assert.rejects(() => closeBooking(s, t.lea, t.trip, lost.id), /already sent/);
  // Nothing is claimed while the answer is missing.
  assert.equal(await count("separate_charges where booking_id=$1", lost.id), 0);
  assert.equal(await reconcileBooking(s, lost.id), "ticketed");
  assert.equal(await count("sandbox_supplier_ops where order_id=$1", lost.id), 1);
  assert.equal(await count("separate_charges where booking_id=$1", lost.id), 1);

  const never = await t.book("harbor-house", undefined, { rehearsal: "never_arrived" });
  assert.equal(never.state, "unconfirmed");
  await checkBooking(s, t.lea, t.trip, never.id);
  const b = await t.get(never.id);
  assert.equal(b.state, "draft");
  assert.match(b.reason, /never received/);
  // The payer's approval ended with that attempt.
  assert.equal(b.paymentApproved, false);
  // The delayed original is refused if it arrives now.
  const old = await one("select id,digest from booking_requests where order_id=$1", never.id);
  const query = { trip: t.trip, from: testTrip.from, stops: testTrip.stops, to: testTrip.to, start: testTrip.start, end: testTrip.end };
  await testSupplier(db, cfg).book(
    { operation: old.id, order: never.id, digest: old.digest, offer: "harbor-house", terms: termsDigest(b.offer), total: b.offer.total, currency: "USD", travelers: [{ name: "a", max: 1e6 }, { name: "b", max: 1e6 }], rehearsal: "normal" },
    query,
  );
  assert.equal(await count("sandbox_supplier_ops where order_id=$1 and accepted", never.id), 0);
});

test("a supplier that stays silent keeps the order unconfirmed", async () => {
  const t = await setup();
  const id = await t.start("kite-flex", [t.key.lea]);
  await t.approve(id, "payment");
  const offline = async () => {
    throw new Error("offline");
  };
  const quiet = { ...s, supplier: { ...testSupplier(db, cfg), book: offline, lookup: offline } };
  assert.equal(await sendBooking(quiet, t.lea, t.trip, id, (await t.get(id)).token, "book"), "unconfirmed");
  await assert.rejects(() => checkBooking(quiet, t.lea, t.trip, id), /hasn’t answered/);
  await db.query("update jobs set run_after=now() where kind='booking.check' and status='queued'");
  await drain();
  // The request never reached the supplier, so the worker's question closed it.
  assert.equal((await t.get(id)).state, "draft");
});

test("duplicate and conflicting confirmations change nothing twice", async () => {
  const t = await setup();
  const { id } = await t.book("harbor-house");
  const before = await t.view();
  const plan = (await planView(s, t.ines, t.trip)).personal;
  await simulateBooking(s, t.lea, t.trip, id, "repeat");
  await reconcileBooking(s, id);
  let after = await t.view();
  assert.deepEqual(after.budget, before.budget);
  assert.equal(before.budget.booked, 5200 * 12 + 6400);
  assert.equal(await count("separate_charges where booking_id=$1", id), 1);
  assert.deepEqual((await planView(s, t.ines, t.trip)).personal, plan);
  await simulateBooking(s, t.lea, t.trip, id, "second_reference");
  after = (await t.view()).bookings.find((b) => b.id === id);
  assert.equal(after.reference, before.bookings[0].reference);
  assert.match(after.reason, /second reference/);
  // Forged or misdirected messages are refused.
  const req = await one("select id,digest from booking_requests where order_id=$1", id);
  const m = { event: "x1", supplier: "harborlight", kind: "refunded", order: id, operation: req.id, digest: req.digest, at: new Date().toISOString(), reference: after.reference, refund: 100 };
  const good = sealMessage(cfg, m);
  assert.equal(await receive(s, id, [{ ...good, payload: good.payload.replace('"refund":100', '"refund":900') }]), 0);
  assert.equal(await receive(s, id, [sealMessage(cfg, { ...m, digest: "other" })]), 0);
  assert.equal(await receive(s, id, [sealMessage(cfg, { ...m, supplier: "kite" })]), 0);
  assert.equal((await t.get(id)).state, "confirmed");
});

test("a hold, a paid order and an issued ticket stay distinct", async () => {
  const t = await setup();
  const id = await t.start("kite-flex", [t.key.lea]);
  assert.equal(await t.send(id, "hold"), "held");
  let b = await t.get(id);
  assert.equal(b.reference, null);
  assert.equal((await t.view()).budget.booked, 0);
  // The hold keeps its price after the fare rises.
  await simulateOffer(s, t.lea, t.trip, "kite-flex", "dearer");
  await t.approve(id, "payment");
  assert.equal(await t.send(id, "book", "ticket_later"), "paid");
  b = await t.get(id);
  assert.equal(b.offer.total, 58000);
  await simulateBooking(s, t.lea, t.trip, id, "ticket");
  assert.equal((await t.get(id)).state, "ticketed");
  assert.equal(await count("separate_charges where booking_id=$1", id), 1);
  // A hold that ends leaves nothing behind.
  const other = await setup();
  const two = await other.start("kite-flex", [other.key.lea]);
  await other.send(two, "hold");
  await simulateBooking(s, other.lea, other.trip, two, "hold_ended");
  assert.equal((await other.get(two)).state, "draft");
});

test("redirected checkout returns to the traveler and waits for evidence", async () => {
  const t = await setup();
  await t.grant({ service: "stay", max: 9_000_000, currency: "KES" });
  await assert.rejects(() => t.start("wayfarer-loft"), /one traveler at a time/);
  const id = await t.start("wayfarer-loft", [t.key.ines]);
  let b = await t.get(id);
  assert.match(b.travelers[0].text, /can’t apply a delegated limit/);
  assert.equal(b.payer, b.travelers[0].name);
  await assert.rejects(() => t.approve(id, "payment"), Denied);
  await assert.rejects(() => t.send(id), /supplier’s own site/);
  await assert.rejects(() => openCheckout(s, t.lea, t.trip, id, b.token), /only the traveler/);
  const op = await openCheckout(s, t.ines, t.trip, id, b.token);
  await assert.rejects(() => supplierPage(s, t.lea, op), Denied);
  assert.equal((await t.get(id)).state, "redirected");
  await supplierCheckout(s, t.ines, op);
  // Coming back from the supplier proves nothing.
  assert.equal((await t.get(id)).state, "redirected");
  assert.equal(await count("separate_charges where booking_id=$1", id), 0);
  await assert.rejects(() => confirmCode(s, t.ines, t.trip, id, "WF-WRONG"), /no booking with that code/);
  await assert.rejects(() => closeCheckout(s, t.ines, t.trip, id), /may have a booking/);
  const { code } = await supplierPage(s, t.ines, op);
  await assert.rejects(() => confirmCode(s, t.lea, t.trip, id, code), Denied);
  await confirmCode(s, t.ines, t.trip, id, code);
  b = await t.get(id);
  assert.deepEqual([b.state, b.reference], ["confirmed", code]);
  // Local money stays separate. No exchange rate is assumed.
  const { budget } = await t.view();
  assert.equal(budget.booked, 0);
  assert.match(budget.other[0], /KES/);
  // An unused checkout closes, and can't be used afterwards.
  const mine = await t.start("wayfarer-loft", [t.key.lea]);
  const op2 = await openCheckout(s, t.lea, t.trip, mine, (await t.get(mine)).token);
  await closeCheckout(s, t.lea, t.trip, mine);
  await assert.rejects(() => supplierCheckout(s, t.lea, op2), /closed/);
});

test("a confirmed ticket survives a sold-out hotel", async () => {
  const t = await setup();
  const flight = await t.book("kite-flex");
  const hotel = await t.book("harbor-house", undefined, { rehearsal: "sold_out" });
  assert.equal(hotel.state, "sold_out");
  await drain();
  for (const actor of [t.lea, t.ines]) {
    const notices = (await db.query(
      "select stage from inbox_tasks where trip_id=$1 and account_id=$2 order by stage", [t.trip, actor.accountId],
    )).rows;
    assert.deepEqual(notices.map(n=>n.stage), ["sold_out", "ticketed"]);
  }
  const v = await t.view();
  assert.equal(v.bookings.find((b) => b.id === flight.id).state, "ticketed");
  assert.equal(v.budget.booked, 116000);
  assert.equal(v.budget.left, 420000 - 116000 - v.budget.pass);
  const options = v.alternatives[hotel.id];
  assert.ok(options.length && options.every((o) => o.offer.ref !== "harbor-house"));
  assert.ok(!v.stays.some((o) => o.offer.ref === "harbor-house"));
  assert.equal(await count("booking_orders where trip_id=$1 and service='stay' and state<>'sold_out'", t.trip), 0);
  const next = await t.start(options[0].offer.ref);
  assert.equal((await t.get(next)).state, "draft");
});

test("a confirmed flight updates the shared plan once", async () => {
  const t = await setup();
  const { id } = await t.book("kite-flex");
  const { plan } = await planView(s, t.ines, t.trip);
  const offer = (await t.get(id)).offer;
  assert.deepEqual(plan.settings.out, offer.out);
  assert.deepEqual(plan.settings.zones, ["America/Toronto", "Asia/Qatar", "Africa/Nairobi"]);
  await simulateBooking(s, t.lea, t.trip, id, "repeat");
  assert.equal((await planView(s, t.ines, t.trip)).plan.rev, plan.rev);
  // A ticket for one person doesn't move the group's plan.
  const solo = await setup();
  const single = await solo.book("kite-flex", [solo.key.lea]);
  assert.equal((await planView(s, solo.lea, solo.trip)).plan.settings.out, null);
  assert.match((await solo.get(single.id)).note, /doesn’t cover everyone/);
});

// A traveler's confirmed visitor draft.
async function draft(t) {
  const id = await openApplication(s, t.ines, t.trip);
  const app = () => applicationView(s, t.ines, id);
  const act = async (action, value) => changeApplication(s, t.ines, id, (await app()).version, { action, value });
  await act("sample", "passport");
  await drain();
  await act("declare");
  return { id, app, act };
}
test("a hotel change moves the route once and privately flags the draft", async () => {
  const t = await setup();
  await savePersonal(s, t.ines, t.trip, { stay: null, stepFree: true, shortWalks: false, vegetarian: false });
  const first = await t.book("harbor-house");
  const d = await draft(t);
  // Approved but unsent: a personal signature is still needed.
  const f = await filingView(s, t.ines, d.id);
  await approveFiling(s, t.ines, d.id, f.preview.token, true);
  assert.equal(await count("filings where case_id=$1 and state='awaiting_personal'", d.id), 1);
  const second = await t.book("garden-rooms", undefined, { replaces: first.id });
  assert.equal(second.state, "confirmed");
  const { personal } = await planView(s, t.ines, t.trip);
  assert.equal(personal.stay.label, "Garden Rooms (test)");
  assert.equal(personal.stepFree, true);
  const a = await d.app();
  assert.match(a.state.stay.address, /22 Sample Street/);
  assert.deepEqual([a.state.reviewed, a.state.answers.declaration, a.state.stay.filed], [false, false, false]);
  assert.equal(await count("filings where case_id=$1 and state='cancelled'", d.id), 1);
  const { version } = a;
  await simulateBooking(s, t.lea, t.trip, second.id, "repeat");
  assert.equal((await d.app()).version, version);
  // The first stay stays booked until its supplier cancels it.
  let v = await t.view();
  assert.deepEqual(v.bookings.map((b) => b.state), ["confirmed", "confirmed"]);
  assert.equal(v.budget.booked, v.bookings[0].offer.total + v.bookings[1].offer.total);
  await assert.rejects(() => simulateBooking(s, t.lea, t.trip, first.id, "cancel"), Denied);
  await testSupplier(db, cfg).simulate(first.id, "cancel");
  await checkBooking(s, t.lea, t.trip, first.id);
  v = await t.view();
  assert.equal(v.budget.booked, v.bookings[0].offer.total);
  assert.equal((await planView(s, t.ines, t.trip)).personal.stay.label, "Garden Rooms (test)");
  assert.equal((await d.app()).version, version);
  // The organizer learns nothing about the application.
  assert.doesNotMatch(JSON.stringify(v), /application|check this|visitor|passport/i);
  const seen = await asActor(db, t.lea, (q) => q.query("select action,refs from events"));
  assert.doesNotMatch(JSON.stringify(seen.rows), /place to stay changed/);
  // Confirming the draft again clears the flag.
  await d.act("declare");
  assert.equal((await d.app()).state.stay, undefined);
});

test("a filed copy never changes", async () => {
  const t = await setup();
  const first = await t.book("harbor-house");
  const d = await draft(t);
  const f = await filingView(s, t.ines, d.id);
  await approveFiling(s, t.ines, d.id, f.preview.token, true);
  const row = await one("select id from filings where case_id=$1", d.id);
  await completeStep(s, t.ines, d.id, row.id, "signature");
  await reconcileFiling(s, row.id);
  const copy = () => one("select package::text,package_hash,revision,state from filings where id=$1", row.id);
  const frozen = await copy();
  assert.ok(["with_partner", "filed"].includes(frozen.state));
  await t.book("garden-rooms", undefined, { replaces: first.id });
  assert.deepEqual(await copy(), frozen);
  const locked = await d.app();
  assert.equal(locked.held, true);
  assert.deepEqual(locked.state, { stay: { filed: true } });
});

test("specialists and outsiders see no bookings, and suppliers get names only", async () => {
  const t = await setup();
  const { id } = await t.book("kite-flex");
  for (const who of [t.sam, t.ada, t.kabir]) {
    await assert.rejects(() => bookingsView(s, who, t.trip), Denied);
    await assert.rejects(() => checkBooking(s, who, t.trip, id), Denied);
  }
  // Another traveler isn't told about a booking they're not part of.
  const solo = await t.book("harbor-house", [t.key.lea]);
  const ines = await t.view(t.ines);
  await drain();
  assert.deepEqual((await db.query("select account_id from inbox_tasks where issue=$1",["booking:"+solo.id])).rows,
    [{account_id:t.lea.accountId}]);
  assert.ok(!ines.bookings.some((b) => b.id === solo.id));
  assert.equal(ines.budget.booked, 116000);
  const events = await asActor(db, t.ines, (q) => q.query("select refs from events"));
  assert.ok(!JSON.stringify(events.rows).includes(solo.id));
  // The restricted role can't read booking tables at all.
  for (const table of ["booking_orders", "booking_permissions", "booking_travelers", "booking_requests", "sandbox_supplier_ops"])
    await assert.rejects(() => asActor(db, t.ines, (q) => q.query("select 1 from " + table)), /permission denied/);
  // What a supplier receives.
  const u = await setup();
  let sent;
  const real = testSupplier(db, cfg);
  const supplier = { ...real, book: (r, query) => ((sent = [r, query]), real.book(r, query)) };
  const two = await u.start("kite-flex", [u.key.lea]);
  await u.approve(two, "payment");
  await sendBooking({ ...s, supplier }, u.lea, u.trip, two, (await u.get(two)).token, "book");
  assert.deepEqual(Object.keys(sent[0]).sort(), ["currency", "digest", "offer", "operation", "order", "rehearsal", "terms", "total", "travelers"]);
  assert.deepEqual(Object.keys(sent[0].travelers[0]), ["name", "max"]);
  assert.doesNotMatch(JSON.stringify(sent), /@|passport|"BR"|Visiting|budget/i);
});

test("a booking permission opens nothing else", async () => {
  const t = await setup();
  await t.grant();
  const id = await t.start("kite-flex", [t.key.ines]);
  await t.approve(id, "payment");
  assert.equal(await t.send(id), "ticketed");
  const d = await draft(t);
  const f = await filingView(s, t.ines, d.id);
  await assert.rejects(() => applicationView(s, t.lea, d.id), Denied);
  await assert.rejects(() => approveFiling(s, t.lea, d.id, f.preview.token, true), Denied);
  await assert.rejects(() => changeApplication(s, t.lea, d.id, 1, { action: "declare" }), Denied);
  await assert.rejects(() => specialistView(s, t.lea, d.id), Denied);
  await assert.rejects(() => assignReview(s, t.lea, d.id, t.ada.accountId, ""), Denied);
  await assert.rejects(() => closeBooking(s, t.lea, t.trip, id), /already sent/);
});

test("booking is off without test mode, and trips need dates", async () => {
  const t = await setup();
  const off = { ...s, cfg: { ...cfg, bookings: "off" } };
  await assert.rejects(() => bookingsView(off, t.lea, t.trip), /disabled/);
  assert.throws(() => testSupplier(db, { ...cfg, testMode: false }), /disabled/);
  assert.equal(config({ POROS_BOOKINGS: "local" }).bookings, "off");
  assert.equal(config({ POROS_TEST_MODE: "1", POROS_BOOKINGS: "live" }).bookings, "off");
  const undated = await createTrip(db, t.lea, { ...testTrip, start: null, end: null, budget: 100000 });
  const v = await bookingsView(s, t.lea, undated);
  assert.deepEqual([v.dated, v.flights.length], [false, 0]);
});

test("offers use each trip's own route", async () => {
  const t = await setup();
  const place = (id, name, code, kind = "city") => ({ id, name, code, kind });
  for (const [from, to, stops] of [
    [place("g2193733", "Auckland", "NZ"), place("custom-1", "Hidden Bay", "PG", "custom"), []],
    [place("g3448439", "São Paulo", "BR"), place("g2643743", "London", "GB"), [place("g2267057", "Lisbon", "PT")]],
  ]) {
    const id = await createTrip(db, t.lea, { ...testTrip, from, to, stops, budget: 100000 });
    const v = await bookingsView(s, t.lea, id);
    for (const { offer } of v.flights)
      assert.deepEqual([offer.from.name, offer.to.name, offer.via], [from.name, to.name, stops.map((x) => x.name)]);
    for (const { offer } of v.stays) assert.equal(offer.to.name, to.name);
    assert.equal(v.visa.kind, "unknown");
  }
  const { offer } = (await t.view()).flights[0];
  assert.equal(offerTerms(offer), offerTerms({ ...offer, expiresAt: "2099-01-01T00:00:00Z" }));
});
