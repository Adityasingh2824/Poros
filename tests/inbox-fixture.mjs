import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addDays, weekday } from "../lib/clock.ts";
import { defaults } from "../lib/travel.ts";
import { starter, apply, noNeeds } from "../lib/itinerary.ts";
import { createTrip } from "../lib/server/trips.ts";

export async function rainTrip(s, actor) {
  const today = new Date().toISOString().slice(0, 10);
  const start = addDays(today, 31 - weekday(today)); // Upcoming Wednesday
  const trip = {
    ...defaults,
    from: { id: "g6173331", name: "Vancouver", kind: "city", code: "CA" },
    to: { id: "g2193733", name: "Auckland", kind: "city", code: "NZ" },
    stops: [{ id: "g290030", name: "Doha", kind: "city", code: "QA" }],
    start,
    end: addDays(start, 1),
    pace: "Easy",
    themes: ["Nature"],
    people: 1,
    budget: 1800,
  };
  const ctx = { trip, personal: noNeeds, sandbox: true };
  let plan = { ...starter(trip, true), items: [] };
  for (const op of [
    { type: "add", place: "test-akl:waterfront-walk", start: "09:00" },
    {
      type: "own",
      name: "Museum ticket",
      start: "11:00",
      minutes: 90,
      near: "test-akl:harbour-museum",
      fixed: true,
      cost: { amount: 2400, currency: "NZD" },
    },
  ]) {
    const r = apply(plan, { ...op, id: randomUUID(), day: 0 }, ctx);
    assert.ok(r.plan, r.error);
    plan = r.plan;
  }
  const id = await createTrip(s.db, actor, { ...trip, itinerary: plan }, true);
  return { id, plan };
}
