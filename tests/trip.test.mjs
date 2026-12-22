import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  destinations,
  days,
  pricing,
  estimate,
  ranked,
} from "../lib/travel.ts";
import { itineraryText, starter } from "../lib/itinerary.ts";
import { catalog } from "../lib/places.ts";
import { countryByCode } from "../lib/geo.ts";
import { existsSync, statSync } from "node:fs";

test("one service fee and one group saving", () => {
  [69, 117.3, 175.95, 234.6, 293.25].forEach((amount, i) => {
    const fee = pricing(i + 1);
    assert.equal(fee.total, amount);
    assert.equal(fee.original, 69 * (i + 1));
    assert.equal(
      Math.round((fee.original - fee.total) * 100),
      Math.round(fee.saved * 100),
    );
  });
});
test("calendar days include both departure and return", () => {
  assert.equal(days(defaults), 5);
  assert.equal(
    days({ ...defaults, start: "2028-02-28", end: "2028-03-01" }),
    3,
  );
  assert.equal(
    days({ ...defaults, start: "2028-03-01", end: "2028-03-01" }),
    1,
  );
});
test("every destination has a matching guide, scene and image", () => {
  for (const d of destinations) {
    assert.ok(statSync("tests/narration/" + d.id + ".mp3").size > 8000);
    assert.equal(existsSync("public/audio/" + d.id + ".mp3"), false, "Demo voice must stay private");
    for (const path of [
      "places/" + d.id + ".webp",
      "art/" + d.id + ".webp",
    ]) {
      assert.ok(statSync("public/" + path).size > 8000, path);
    }
    const to = countryByCode(d.code);
    const names = catalog(to, false).map((p) => p.name);
    for (const name of [...d.sights, d.indoor, d.meal]) assert.ok(names.includes(name), name);
    const plan = starter({ ...defaults, to }, false);
    assert.equal(new Set(plan.items.map((i) => i.day)).size, 5);
    assert.ok(plan.items.every((i) => !i.place || names.includes(i.name)));
    assert.ok(d.authority.startsWith("https://"));
  }
});
test("budget, departure and preferences affect the shortlist", () => {
  assert.notEqual(
    ranked({ ...defaults, budget: 100 })[0].d.id,
    ranked(defaults)[0].d.id,
  );
  assert.equal(
    ranked({
      ...defaults,
      from: { id: "g1880252", kind: "city", code: "SG", name: "Singapore" },
    }).some((r) => r.d.city === "Singapore"),
    false,
  );
  const pair = {
    ...defaults,
    people: 2,
    budget: 1800,
    from: { id: "g1275339", name: "Mumbai", kind: "city", code: "IN" },
  };
  assert.ok(ranked(pair)[0].total <= 1800);
  const cents = (total) => Math.round(total * 100);
  assert.equal(
    cents(estimate(destinations[0], { ...pair, direct: true }).total) -
      cents(estimate(destinations[0], pair).total),
    17000,
  );
  assert.ok(
    !itineraryText({ ...pair, notes: ["PRIVATE"] }).includes("PRIVATE"),
  );
});
