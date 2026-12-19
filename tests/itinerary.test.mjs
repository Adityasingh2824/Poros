import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { defaults, emptyTraveler, destinations } from "../lib/travel.ts";
import { changeDraft, initial, readDraft, saveDraft } from "../lib/draft.ts";
import { countryByCode } from "../lib/geo.ts";
import { instant, localNow } from "../lib/clock.ts";
import { catalog, toUsd } from "../lib/places.ts";
import {
  apply, calendar, dayView, emptySettings, flightNote, impact, itineraryText, noNeeds, options, readItinerary, readOp, starter, totals, tripCosts,
} from "../lib/itinerary.ts";
import { respond, understand } from "../lib/companion.ts";
import { canPlay, stories } from "../lib/local.ts";
import { pgliteDb } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { seed, people } from "../lib/server/seed.ts";
import * as trips from "../lib/server/trips.ts";
import { changePlan, planView, saveJournal, savePersonal, savedPlan } from "../lib/server/itinerary.ts";
import { requestDeletion } from "../lib/server/profile.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { memoryStore } from "../lib/server/storage.ts";

// A fictional family visit: Vancouver to Auckland across the date line, seven
// days with an aunt. All venues are test records.
process.env.POROS_QUIET = "1";
const vancouver = { id: "g6173331", name: "Vancouver", code: "CA", kind: "city", detail: "British Columbia" };
const auckland = { id: "g2193733", name: "Auckland", code: "NZ", kind: "city" };
const nairobi = { id: "g184745", name: "Nairobi", code: "KE", kind: "city" };
const doha = { id: "g290030", name: "Doha", code: "QA", kind: "city" };
const visit = {
  ...defaults, from: vancouver, to: auckland, start: "2027-05-10", end: "2027-05-18", people: 2, budget: 3000,
  themes: ["Culture", "Nature"], travelers: [emptyTraveler(), emptyTraveler()],
};
const settings = {
  zones: ["America/Vancouver", "Pacific/Auckland"], stopDays: [],
  out: { depart: "2027-05-10T21:00", arrive: "2027-05-12T05:30" },
  back: { depart: "2027-05-18T19:00", arrive: "2027-05-18T12:30" }, rate: null,
};
const stay = { kind: "host", label: "Aunt Mei", address: "12 PRIVATE Fictional Lane", near: "test-akl:pine-hill-playground" };
const ctx = { trip: visit, sandbox: true, personal: { ...noNeeds, stay } };
let n = 0;
const edit = (plan, op, c = ctx) => {
  const r = apply(plan, { id: "test-op-" + ++n, ...op }, c);
  assert.ok("plan" in r, JSON.stringify(r));
  return r.plan;
};
const refuse = (plan, op, pattern, c = ctx) => {
  const r = apply(plan, { id: "test-op-" + ++n, ...op }, c);
  assert.match(r.error ?? "accepted", pattern);
  return r;
};
const ready = () => edit(starter(visit, true), { type: "setup", settings });
const ticket = { type: "own", day: 4, name: "Ferry tour ticket", start: "13:00", minutes: 90, cost: { amount: 5000, currency: "NZD" }, near: "test-akl:ferry-pier-stories", fixed: true };
const on = (plan, day) => plan.items.filter((i) => i.day === day);

test("A seven-day family visit crosses the date line and keeps local dates", () => {
  const plan = ready();
  const cal = calendar(visit, plan.settings);
  assert.equal(cal.filter((d) => d.phase === "here").length, 7);
  assert.deepEqual(cal.slice(0, 3).map((d) => d.phase), ["transit", "transit", "here"]);
  assert.equal(cal[2].date, "2027-05-12");
  assert.match(flightNote(settings.out, ...settings.zones), /^13 hr 30 min.*2 days later.*international date line/);
  assert.match(flightNote(settings.back, settings.zones[1], settings.zones[0]), /^12 hr 30 min.*earlier local time.*date line/);
  assert.equal(localNow("Pacific/Auckland", instant("2027-05-12T05:30", "Pacific/Auckland")), "2027-05-12T05:30");
  assert.deepEqual(on(plan, 1), [], "the date lost in the air stays empty");
  for (const d of cal.filter((x) => x.phase === "here")) {
    const view = dayView(plan, ctx, d.n);
    assert.ok(view.stops.filter((s) => s.item.source === "simulated").length >= 1, "day " + (d.n + 1));
    assert.deepEqual(view.stops.flatMap((s) => s.warnings), [], "day " + (d.n + 1));
  }
  // Landing at 05:30 and leaving at 19:00 both limit the day.
  assert.ok(on(plan, 2).filter((i) => i.kind !== "travel").every((i) => i.start >= "08:00"));
  assert.ok(on(plan, 8).filter((i) => i.kind !== "travel").every((i) => i.start < "16:00"));
  refuse(plan, { type: "setup", settings: { ...settings, out: { depart: "2027-05-10T21:00", arrive: "2027-05-10T22:00" } } }, /local time in each place/);
  refuse(plan, { type: "setup", settings: { ...settings, zones: ["", ""] } }, /time zone/);
});

test("Opening hours, weekly closures and one-off closures block a visit", () => {
  let plan = ready();
  const monday = 7; // 17 May 2027
  refuse(plan, { type: "add", day: monday, place: "test-akl:harbour-museum" }, /Harbour Museum.*closed on Mon/i);
  refuse(plan, { type: "add", day: 5, place: "test-akl:family-aquarium" }, /closed on Sat 15 May/);
  refuse(plan, { type: "add", day: 3, place: "test-akl:printmakers-gallery", start: "16:30" }, /Open 10:00–16:00/);
  // A stop saved on a day that later closes is flagged, never silently kept.
  plan = { ...plan, items: plan.items.map((i) => (i.place === "test-akl:harbour-museum" ? { ...i, day: monday } : i)) };
  const stop = dayView(plan, ctx, monday).stops.find((s) => s.item.place === "test-akl:harbour-museum");
  assert.match(stop?.warnings.join() ?? "", /Closed on Mon/);
  // Sample records have unknown hours and say so.
  const tokyo = { ...defaults, from: vancouver, to: countryByCode("JP") };
  const sample = dayView(starter(tokyo, false), { trip: tokyo, sandbox: false, personal: noNeeds }, 0);
  assert.ok(sample.stops.every((s) => s.item.kind === "open" || /Hours, prices and access aren’t checked/.test(s.notes.join())));
});

test("A fixed ticket never moves without approval, and flexible stops move around it", () => {
  let plan = edit(ready(), ticket);
  const held = () => plan.items.find((i) => i.name === ticket.name);
  const t = held();
  assert.equal(t.start, "13:00");
  assert.deepEqual(dayView(plan, ctx, 4).stops.flatMap((s) => s.warnings), []);
  for (const op of [{ type: "time", item: t.id, day: 4, start: "15:00" }, { type: "remove", item: t.id }])
    assert.equal(refuse(plan, op, /fixed booking. Approve/).approve, true);
  refuse(plan, { type: "swap", item: t.id, place: "test-akl:fern-house" }, /can’t be swapped/);
  refuse(plan, { ...ticket, name: "Another", start: "13:30", fixed: false }, /too little time around “Ferry tour ticket”/);
  plan = edit(plan, { type: "rebuild" });
  for (const i of on(plan, 4).filter((x) => !x.locked && x.kind !== "food"))
    for (const o of options(plan, i, ctx)) assert.equal(edit(plan, { type: "swap", item: i.id, place: o.place.id }).items.find((x) => x.id === t.id).start, "13:00");
  plan = edit(plan, { type: "time", item: t.id, day: 4, start: "15:00", approve: true });
  assert.equal(held().start, "15:00");
  // Pinned stops hold their place too.
  const pin = on(plan, 5).find((i) => i.kind === "place");
  plan = edit(plan, { type: "pin", item: pin.id, on: true });
  refuse(plan, { type: "swap", item: pin.id, place: "test-akl:fern-house" }, /Unpin/);
  plan = edit(plan, { type: "rebuild" });
  assert.deepEqual(plan.items.find((i) => i.id === pin.id), { ...pin, pinned: true });
});

test("One edit changes the cost, route, plan and download once. A repeat changes nothing", () => {
  const before = ready();
  const trip = (plan) => ({ ...visit, itinerary: plan });
  const item = on(before, 4).find((i) => i.kind === "place");
  const { place, change } = options(before, item, ctx).find((o) => o.change.cost !== 0);
  const op = { id: "swap-once-0001", type: "swap", item: item.id, place: place.id };
  const r = apply(before, op, ctx);
  const again = apply(r.plan, op, ctx);
  assert.equal(again.repeat, true);
  assert.equal(again.plan, r.plan);
  assert.equal(r.plan.rev, before.rev + 1);
  assert.equal(totals(r.plan, ctx).usd - totals(before, ctx).usd, change.cost);
  const names = (plan) => dayView(plan, ctx, 4).stops.map((s) => s.item.name);
  assert.ok(names(r.plan).includes(place.name) && !names(r.plan).includes(item.name));
  assert.notDeepEqual(dayView(r.plan, ctx, 4).stops.map((s) => s.leg), dayView(before, ctx, 4).stops.map((s) => s.leg));
  const a = itineraryText(trip(before), true), b = itineraryText(trip(r.plan), true);
  assert.equal(b.split(place.name).length, 2, "the new stop appears once");
  assert.ok(!b.includes(item.name) && a.includes(item.name));
  assert.match(b, new RegExp("Plan revision " + r.plan.rev));
  // The sample estimate moves by exactly the same edit.
  const paris = { ...defaults, from: vancouver, to: countryByCode("FR"), people: 2 };
  const c = { trip: paris, sandbox: false, personal: noNeeds };
  const s0 = starter(paris, false), first = s0.items[0];
  const trade = options(s0, first, c)[0].place.id;
  const traded = edit(s0, { type: "swap", item: first.id, place: trade }, c);
  assert.equal(new Set(traded.items.filter((i) => i.kind === "place").map((i) => i.place)).size, traded.items.filter((i) => i.kind === "place").length);
  const swap = { type: "remove", item: first.id };
  const cost = impact(s0, swap, c).cost;
  assert.notEqual(cost, 0);
  assert.equal(Math.round((tripCosts({ ...paris, itinerary: edit(s0, swap, c) }).total - tripCosts(paris).total) * 100), cost * 2);
});

test("Undo restores the flexible stops and keeps later edits", () => {
  const base = ready();
  const a = on(base, 4).find((i) => i.kind === "place"), b = on(base, 5).find((i) => i.kind === "place");
  const pick = (plan, i) => options(plan, i, ctx)[0].place.id;
  let plan = edit(base, { type: "swap", item: a.id, place: pick(base, a) });
  const first = plan.changes[0].id;
  plan = edit(plan, { type: "swap", item: b.id, place: pick(plan, b) });
  const later = plan.items.find((i) => i.id === b.id);
  const undone = edit(plan, { type: "undo", change: first });
  assert.deepEqual(undone.items.find((i) => i.id === a.id), a);
  assert.deepEqual(undone.items.find((i) => i.id === b.id), later);
  refuse(undone, { type: "undo", change: first }, /can’t be undone/);
  const again = edit(plan, { type: "remove", item: a.id });
  refuse(again, { type: "undo", change: first }, /later change first/);
  // Undoing flight details brings the earlier days back.
  assert.deepEqual(edit(base, { type: "undo", change: base.changes[0].id }).items, starter(visit, true).items);
});

test("“$20” asks which dollars, then finds a meal with its price basis, travel time and an action", () => {
  const plan = ready();
  const ask = understand("Find me a vegetarian lunch under $20");
  assert.deepEqual(ask, { tool: "food", vegetarian: true, max: 20 });
  const day = 4;
  const q = respond(ask, plan, ctx, day);
  assert.match(q.text, /20 US dollars or 20 New Zealand dollars/);
  assert.equal(q.action, undefined);
  let current = plan;
  const meal = on(plan, day).find((i) => i.kind === "food");
  if (meal.place !== "test-akl:pier-chowder") current = edit(plan, { type: "swap", item: meal.id, place: "test-akl:pier-chowder" });
  const usd = respond(q.choices[0].ask, current, ctx, day);
  const text = usd.lines.join(" ");
  assert.match(text, /NZ\$\d+.*about \$\d+.*1.6 NZD per USD \(simulated rate/);
  assert.match(text, /(Walk|Local transport), about \d+ min/);
  const next = edit(current, usd.action.edit);
  const chosen = catalog(auckland, true).find((p) => p.id === usd.action.edit.place);
  assert.ok(chosen.vegetarian && toUsd(chosen.cost, { currency: "NZD", perUsd: 1.6 }) <= 2000);
  assert.equal(on(next, day).filter((i) => i.kind === "food").length, 1);
  assert.match(respond(q.choices[1].ask, current, ctx, day).text, /Nothing in my Auckland list/);
  assert.equal(understand("lunch under NZ$30").currency, "NZD");
  // No question where "$" has one likely meaning.
  const rome = { ...defaults, from: vancouver, to: countryByCode("IT") };
  const c = { trip: rome, sandbox: false, personal: noNeeds };
  const r = respond(ask, starter(rome, false), c, 0);
  assert.match(r.lines.join(" "), /Planning allowance, not a menu/);
  assert.ok(r.action);
  // Without a rate, local prices stay out of the USD total.
  assert.equal(toUsd({ amount: 100, currency: "KES" }, null), null);
});

test("Getting back uses this trip’s host, and a missing start or map stays honest", () => {
  const plan = ready();
  const back = respond(understand("How do I get back to my host?"), plan, ctx, 4);
  assert.match(back.text, /Aunt Mei/);
  assert.equal(back.show, stay.address);
  assert.match(back.lines[0], /about \d+ min/);
  const manual = respond({ tool: "stay" }, plan, ctx, 4, { label: "Old Tram Depot (test)", point: [-36.8668, 174.728] });
  assert.match(manual.text, /from Old Tram Depot/);
  assert.notEqual(manual.lines[0], back.lines[0]);
  assert.equal(respond({ tool: "stay" }, plan, { ...ctx, personal: noNeeds }, 4).open, "stay");
  const kenya = { ...visit, to: nairobi, stops: [doha] };
  const c = { trip: kenya, sandbox: true, personal: { ...noNeeds, stay: { ...stay, near: "" } } };
  let p = starter(kenya, true);
  assert.ok(p.items.every((i) => i.source === "open"));
  assert.doesNotMatch(JSON.stringify(p), /test-akl|Tokyo|Sensō|Harbour/);
  assert.equal(respond({ tool: "food", vegetarian: true, max: 20 }, p, c, 0).open, "add");
  assert.match(respond({ tool: "story" }, p, c, 0).text, /no reviewed story for Nairobi/);
  refuse(p, { type: "add", day: 0, place: "test-akl:fern-house" }, /isn’t in Nairobi/, c);
  p = edit(p, { type: "own", day: 0, name: "Cousin’s garden", start: "10:00", minutes: 120, cost: { amount: 50000, currency: "KES" }, fixed: false }, c);
  assert.equal(totals(p, c).other.KES, 50000);
  assert.match(respond({ tool: "stay" }, p, c, 0).text + respond({ tool: "stay" }, p, c, 0, { label: "x", point: null }).lines, /Travel time unavailable/);
  // Confirmed days at a stop belong to that stop.
  p = edit(p, { type: "setup", settings: { ...emptySettings(kenya), stopDays: [0] , rate: { currency: "KES", perUsd: 125, on: "2026-12-19", by: "you" } } }, c);
  assert.equal(totals(p, c).usd, 400);
  const two = edit(starter(kenya, true), { type: "setup", settings: { ...emptySettings(kenya), stopDays: [2] } }, c);
  assert.deepEqual(calendar(kenya, two.settings).slice(0, 3).map((d) => d.at.name), ["Doha", "Doha", "Nairobi"]);
});

test("Narration plays only with cleared rights. Every story names a source", () => {
  assert.equal(Object.keys(stories).length, destinations.length);
  for (const s of Object.values(stories)) {
    assert.ok(s.source.url.startsWith("https://"));
    assert.equal(canPlay(s, false), false, "the demo voice isn’t cleared");
    assert.equal(canPlay({ ...s, narration: { src: "/x.mp3", rights: "cleared" } }, false), true);
  }
  assert.equal(canPlay(undefined, true), false);
});

test("Private details stay out of the plan, download and browser storage", () => {
  const plan = edit(ready(), ticket);
  const text = itineraryText({ ...visit, itinerary: plan, notes: ["PRIVATE note"], spent: [41], travelers: [{ ...emptyTraveler(), hostAddress: "PRIVATE" }] }, true);
  assert.doesNotMatch(text + JSON.stringify(plan), /PRIVATE|Aunt Mei|Fictional Lane/);
  assert.match(text, /Ferry tour ticket \[fixed\]/);
  // A saved draft comes back with the same plan. Tampered catalog facts don't.
  const draft = changeDraft(changeDraft(initial, visit), { itinerary: plan });
  assert.deepEqual(readDraft(saveDraft(draft)).trip.itinerary, plan);
  const forged = structuredClone(plan);
  const i = forged.items.findIndex((x) => x.place);
  Object.assign(forged.items[i], { name: "Forged", cost: { amount: 1, currency: "USD" }, locked: true });
  assert.deepEqual(readItinerary(forged, visit).items[i], plan.items[i]);
  assert.equal(readItinerary({ ...plan, items: [{ id: "x" }] }, visit), null);
  assert.equal(readOp({ id: "abcdefgh", type: "own", day: 1, name: "x", start: "25:00", minutes: 60 }), null);
  assert.equal(readOp({ id: "abcdefgh", type: "file_visa" }), null);
  // Switching route starts a new plan and returning restores the old one.
  const other = changeDraft(draft, { to: nairobi });
  assert.equal(other.trip.itinerary, null);
  assert.deepEqual(changeDraft(other, { to: auckland }).trip.itinerary, plan);
  // An indoor swap from the earlier version carries over.
  const old = readDraft(JSON.stringify({ trip: { from: vancouver, to: countryByCode("JP"), indoor: [false, true], people: 1 } }));
  assert.ok(old.trip.itinerary.items.some((x) => x.day === 1 && x.name === "Tokyo National Museum"));
});

let db, s, lea, ines, outsider, trip;
before(async () => {
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  const { ids } = await seed(db, randomBytes(32));
  const actor = (k) => ({ accountId: ids[k], email: people[k].email, displayName: people[k].name, level: 1, staffRole: null });
  [lea, ines, outsider] = [actor("lea"), actor("ines"), actor("kabir")];
  s = { db, cfg: { testMode: true } };
  const draft = changeDraft(changeDraft(initial, visit), { itinerary: ready() });
  const parsed = trips.parseImport({ draft: JSON.parse(saveDraft(draft)) });
  trip = await trips.createTrip(db, lea, parsed, true);
  const token = await trips.invite(db, lea, trip, ines.email, false, "http://poros.test", true);
  assert.ok((await trips.acceptInvite(db, ines, token)).ok);
});
after(() => db.close());

test("The saved trip keeps one shared plan and separate private details", async () => {
  let view = await planView(s, lea, trip);
  assert.equal(view.plan.rev, 1, "the free plan came across");
  assert.equal(view.trip.people, 2);
  const op = { ...ticket, id: randomUUID() };
  const r = await changePlan(s, lea, trip, 1, op);
  assert.equal(r.plan.rev, 2);
  // The reply was lost and the browser sends it again.
  assert.equal((await changePlan(s, lea, trip, 1, op)).plan.rev, 2);
  const events = await db.query("select 1 from events where trip_id=$1 and action='Updated the day plan'", [trip]);
  assert.equal(events.rows.length, 1);
  // A companion with an old copy gets the latest plan instead of overwriting it.
  const stale = await changePlan(s, ines, trip, 1, { id: randomUUID(), type: "rebuild" });
  assert.match(stale.error, /changed on another device/);
  assert.equal(stale.stale.rev, 2);
  const both = await Promise.all([1, 2].map(() => changePlan(s, ines, trip, 2, { id: randomUUID(), type: "pin", item: r.plan.items.find((i) => i.kind === "place" && !i.locked).id, on: true })));
  assert.equal(both.filter((x) => x.plan).length, 1);
  await savePersonal(s, lea, trip, { stay, stepFree: true });
  await saveJournal(s, lea, trip, 4, { note: "PRIVATE diary", spent: { amount: 4200, currency: "NZD" } });
  view = await planView(s, lea, trip);
  assert.equal(view.personal.stay.address, stay.address);
  assert.deepEqual(view.journal[4].spent, { amount: 4200, currency: "NZD" });
  const hers = await planView(s, ines, trip);
  assert.equal(hers.plan.rev, 3);
  assert.doesNotMatch(JSON.stringify(hers), /PRIVATE|Aunt Mei|"stepFree":true/);
  for (const who of [outsider, { ...lea, staffRole: "coordinator", level: 2 }]) {
    assert.equal(await planView(s, who, trip), null);
    await assert.rejects(changePlan(s, who, trip, 3, { id: randomUUID(), type: "rebuild" }), trips.Denied);
    await assert.rejects(savedPlan(s, who, trip), trips.Denied);
    await assert.rejects(saveJournal(s, who, trip, 0, { note: "x", spent: null }), trips.Denied);
  }
  // The application role can't read the private tables at all.
  for (const t of ["itineraries", "trip_preferences", "trip_journals"])
    await assert.rejects(db.tx(async (q) => { await q.query("set local role poros_app"); await q.query("select * from " + t); }), /permission denied/);
});

test("Deleting an account removes that traveler’s stay and journal", async () => {
  await requestDeletion(db, lea);
  const w = { db, store: memoryStore(), appUrl: "http://poros.test", testMode: true };
  while (await runOnce(w, "w1"));
  for (const t of ["trip_preferences", "trip_journals"])
    assert.equal((await db.query(`select 1 from ${t} where account_id=$1`, [lea.accountId])).rows.length, 0);
  assert.equal((await planView(s, ines, trip)).plan.rev, 3, "the shared plan stays with the companion");
});
