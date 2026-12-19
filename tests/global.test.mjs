import { test } from "node:test";
import { itineraryText } from "../lib/itinerary.ts";
import assert from "node:assert/strict";
import rows from "../public/places-index.json" with { type: "json" };
import {
  findLocations,
  indexLocations,
  countries,
  countryByCode,
  customPlace,
  locationLabel,
} from "../lib/geo.ts";
import {
  defaults,
  ranked,
  place,
  sampleFor,
  estimate,
  routeIssue,
} from "../lib/travel.ts";
import {
  initial,
  changeDraft,
  readDraft,
  saveDraft,
  editPerson,
  confirmLegacy,
} from "../lib/draft.ts";
const index = indexLocations(rows);
const search = (q) => findLocations(q, index);
const toronto = search("Toronto")[0],
  delhi = search("New Delhi")[0];
const route = {
  from: search("Sao Paulo")[0],
  stops: [search("Doha")[0]],
  to: search("Nairobi")[0],
};
test("The postcard is not a saved destination or a traveler identity", () => {
  assert.equal(defaults.from, null);
  assert.equal(defaults.to, null);
  for (const key of [
    "passport",
    "residence",
    "nationality",
    "purpose",
    "docType",
  ])
    assert.equal(defaults.travelers[0][key], "");
  assert.equal(sampleFor(null), undefined);
  assert.equal(place("NAIROBI"), undefined);
  assert.equal(sampleFor(search("Kyoto")[0]), undefined);
  assert.equal(sampleFor(search("Tokyo")[0]).id, "japan");
  assert.equal(sampleFor(customPlace("Tokyo", "JP")), undefined);
});
test("Catalog supports names, aliases, IATA codes, regions and Unicode", () => {
  assert.ok(countries.length >= 249);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  assert.equal(search("São Paulo")[0].id, route.from.id);
  assert.equal(search("Bangalore")[0].name, "Bengaluru");
  assert.equal(search("東京")[0].name, "Tokyo");
  assert.equal(search("lhr")[0].detail, "LHR");
  assert.equal(search("UK")[0].code, "GB");
  assert.equal(search("USA")[0].code, "US");
  assert.equal(search("cote d ivoire")[0].code, "CI");
  assert.ok(search("Bali").some((p) => p.name === "Ubud" && p.code === "ID"));
  assert.ok(
    search("London").some((p) => p.code === "CA" && p.detail === "Ontario"),
  );
  assert.ok(
    search("London").some((p) => p.code === "GB" && p.detail === "England"),
  );
  assert.ok(
    search("Springfield Illinois").some(
      (p) => locationLabel(p) === "Springfield, Illinois, United States",
    ),
  );
  assert.equal(search("Zzzzfictionalax").length, 0);
  assert.match(
    locationLabel(customPlace("Île à l’Est", "CA")),
    /Île à l’Est, Canada/,
  );
});
test("The same endpoint is invalid, two cities in India and trips in either direction are valid", () => {
  const trip = { ...defaults, from: toronto, to: delhi };
  assert.equal(routeIssue(trip), "");
  assert.equal(routeIssue({ ...trip, from: delhi, to: toronto }), "");
  assert.ok(routeIssue({ ...trip, from: delhi }));
  assert.equal(routeIssue({ ...trip, from: search("Mumbai")[0] }), "");
  assert.ok(routeIssue({ ...trip, stops: [delhi] }));
});
test("Estimates are partial without a route fare and stay finite. No sample city leaks into another trip", () => {
  const japan = place("japan");
  for (const trip of [
    defaults,
    { ...defaults, ...route },
    { ...defaults, from: toronto, to: countryByCode("JP") },
  ]) {
    const cost = estimate(japan, trip);
    assert.equal(cost.flight, null);
    assert.equal(cost.partial, true);
    assert.ok(Number.isFinite(cost.total));
    assert.ok(ranked(trip).every((r) => r.partial));
  }
  const text = itineraryText({ ...defaults, ...route });
  assert.match(text, /São Paulo.*Doha.*Nairobi/);
  assert.match(text, /Flight estimate unavailable/);
  assert.doesNotMatch(text, /Japan|Tokyo|undefined|NaN|Senso/);
});
test("Swapping, changing transit and returning to a route isolate journals, tasks and dates", () => {
  let a = changeDraft(initial, { ...route, people: 2 });
  a = editPerson(a, 0, {
    passport: "PT",
    residence: "CA",
    purpose: "Visiting family or friends",
  });
  a = editPerson(a, 0, { hostAddress: "PRIVATE" });
  a = editPerson(a, 1, { passport: "NZ", residence: "DE" });
  a = editPerson(a, 0, { checks: [1], reminder: "2030-09-09T10:30" });
  a = changeDraft(a, { notes: ["MUSEUM"], spent: [35] });
  assert.deepEqual(changeDraft(a, { stops: [] }).trip.travelers[0].checks, []);
  assert.equal(
    changeDraft(a, { start: "2028-10-01" }).trip.travelers[0].reminder,
    "",
  );
  const b = changeDraft(a, { from: route.to, to: route.from });
  assert.deepEqual(
    b.trip.travelers.map((p) => p.passport),
    ["PT", "NZ"],
  );
  assert.equal(b.trip.travelers[0].residence, "CA");
  assert.equal(b.trip.travelers[0].hostAddress, "");
  assert.deepEqual(b.trip.notes, []);
  const c = changeDraft(readDraft(saveDraft(b)), route);
  assert.deepEqual(c.trip.notes, ["MUSEUM"]);
  assert.deepEqual(c.trip.spent, [35]);
  assert.equal(c.trip.travelers[0].passport, "");
  assert.doesNotMatch(
    saveDraft(a),
    /passport|residence|hostAddress|PRIVATE|2030-09-09/,
  );
  assert.doesNotMatch(
    itineraryText(a.trip),
    /MUSEUM|PRIVATE|Portugal|Canada|passport|2030-09-09/,
  );
});
test("Old defaults require confirmation. Old destination journals are independent of identity", () => {
  const old = readDraft(
    JSON.stringify({
      trip: {
        from: "New Delhi",
        passport: "India",
        country: "japan",
        notes: ["Temple"],
      },
      plans: { italy: { passport: "Canada", notes: ["Rome"] } },
    }),
    true,
  );
  assert.equal(old.trip.from, null);
  assert.equal(old.trip.to, null);
  assert.equal(old.trip.travelers[0].passport, "");
  assert.equal(confirmLegacy(old, false).trip.from, null);
  const used = confirmLegacy(old, true);
  assert.equal(used.trip.travelers[0].passport, "IN");
  assert.equal(used.trip.from.id, delhi.id);
  assert.deepEqual(used.trip.notes, ["Temple"]);
  const next = changeDraft(used, { to: countryByCode("IT") });
  assert.deepEqual(next.trip.notes, ["Rome"]);
  assert.equal(next.trip.travelers[0].passport, "IN");
  const alt = readDraft(
    JSON.stringify({
      trip: { from: "London", passport: "Canada", country: "italy", people: 2 },
    }),
    true,
  );
  assert.equal(alt.trip.from.code, "GB");
  assert.equal(alt.trip.to.code, "IT");
  assert.deepEqual(
    alt.trip.travelers.map((p) => p.passport),
    ["CA", ""],
  );
  assert.doesNotMatch(saveDraft(alt), /passport|Canada|checks/);
});
