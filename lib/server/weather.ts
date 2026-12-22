import { randomUUID } from "node:crypto";
import {
  dayView,
  calendar,
  apply,
  noNeeds,
  sumText,
  basisOf,
  type Frame,
  type Itinerary,
  type Ctx,
} from "../itinerary.ts";
import { clock, instant, validZone } from "../clock.ts";
import { findPlace } from "../places.ts";
import { asActor, type Actor, type Q } from "./db.ts";
import { authorize, journeyFor, type Commerce } from "./offers.ts";
import { one } from "./filing.ts";
import { Denied } from "./trips.ts";
import { validId } from "./review-context.ts";
import { zoneOf } from "./suppliers.ts";
import { watch, type WatchEvent } from "./watch.ts";
import { publish, travelers } from "./inbox-store.ts";

async function snapshot(q: Q, trip: string) {
  const saved = await one<{ plan: Itinerary; pace: Frame["pace"]; themes: Frame["themes"] }>(
    q,
    `
    select i.plan,t.pace,t.themes from itineraries i join trips t on t.id=i.trip_id
    where t.id=$1 and t.deleted_at is null and i.rev=(i.plan->>'rev')::int`,
    trip,
  );
  if (!saved) return;
  const frame: Frame = { ...(await journeyFor(q, trip)), pace: saved.pace, themes: saved.themes, people: 1 };
  if (!frame.from || !frame.to || saved.plan.basis !== basisOf(frame)) return;
  return { frame, plan: saved.plan };
}

// This adapter generates its own fixed synthetic bulletin. The client can
// choose a saved day, never the location, forecast contents or replacement.
function bulletin(frame: Frame, plan: Itinerary, n: number) {
  const day = calendar(frame, plan.settings)[n];
  if (!day?.date || day.phase !== "here") return;
  const zone = day.zone || zoneOf(day.at);
  if (!validZone(zone)) return;
  const end = instant(day.date + "T12:00", zone);
  if (end <= Date.now()) return;
  return { day, zone, key: JSON.stringify(["rain-am", day.at.id, day.date]) };
}
export async function simulateRain(s: Commerce, actor: Actor, trip: string, rev: number, day: number) {
  if (!s.cfg.testMode || !validId(trip) || !Number.isInteger(day)) throw new Denied("Forecast unavailable.");
  return asActor(s.db, actor, async (q) => {
    await authorize(q, actor, trip);
    const saved = await snapshot(q, trip);
    if (!saved || saved.plan.rev !== rev) throw new Denied("Save a day plan and refresh before testing rain.");
    const report = bulletin(saved.frame, saved.plan, day);
    if (!report) throw new Denied("Choose an upcoming day with a known local time zone.");
    return watch(q, "weather", trip, randomUUID(), rev, { forecast: report.key, by: actor.accountId, day });
  });
}

function summary(plan: Itinerary, ctx: Ctx, n: number) {
  const v = dayView(plan, ctx, n);
  const partial = v.stops.some((s, i) => i > 0 && !s.leg);
  return (
    v.travel +
    " min travel · " +
    sumText(v.sum).replace(/^\$/, "US$") +
    " per person" +
    (partial || v.sum.unknown ? " (known estimates only)" : "")
  );
}

// A manual edit or a new flight may have overtaken a queued alert. Preserve
// the historical record, but do not prompt for an obsolete schedule.
export async function stillRelevant(q: Q, e: WatchEvent) {
  const snapshotNow = await snapshot(q, e.trip_id);
  if (!snapshotNow || e.day === null) return false;
  const { plan, frame } = snapshotNow;
  if (bulletin(frame, plan, e.day)?.key !== e.forecast_key) return false;
  if (!e.change_id) return plan.rev === e.version;
  const change = plan.changes.find((c) => c.id === e.change_id && !c.undone);
  return !!change && change.after.every((a) => plan.items.some((i) => JSON.stringify(i) === JSON.stringify(a)));
}

export async function weatherUpdate(q: Q, e: WatchEvent) {
  const members = await travelers(q, e.trip_id);
  if (
    !e.requested_by ||
    !members.includes(e.requested_by) ||
    e.day === null ||
    Date.now() - e.occurred_at.getTime() > 3600_000
  )
    return "stale";
  const saved = await snapshot(q, e.trip_id);
  if (!saved || saved.plan.rev !== e.version) return "stale";
  const { frame, plan } = saved;
  const report = bulletin(frame, plan, e.day);
  if (!report || report.key !== e.forecast_key) return "stale";
  const { day, zone } = report;
  const item = plan.items.find(
    (i) =>
      i.day === day.n &&
      !i.locked &&
      !i.pinned &&
      i.kind === "place" &&
      i.start < "12:00" &&
      instant(day.date + "T" + i.start, zone) > Date.now() &&
      findPlace(day.at, true, i.place)?.kind === "outdoor",
  );
  if (!item) return "unchanged";
  const ctx: Ctx = { trip: frame, sandbox: true, personal: noNeeds, now: new Date().toISOString() };
  let detail = `Morning rain may affect ${item.name} at ${item.start} on ${day.date} (${zone}). No afternoon time fits around your other stops. Keep the plan or choose a different time. Nothing was booked or cancelled.`;
  let change: string | null = null;
  // Use the planner's route buffers, hours, prices and currencies. Only accept
  // an exact move of this single flexible stop, with no collateral edits.
  for (let minute = 15 * 60; minute + item.minutes <= 22 * 60; minute += 15) {
    const start = clock(minute);
    const r = apply(plan, { id: "rain-" + e.subject, type: "time", item: item.id, day: day.n, start }, ctx);
    if ("error" in r || r.repeat) continue;
    const c = r.plan.changes[0];
    if (c.before.length !== 1 || c.after.length !== 1 || c.before[0].id !== item.id || c.after[0].id !== item.id)
      continue;
    const fixed = plan.items.find((i) => i.day === day.n && i.locked && i.start > item.start);
    const kept = fixed ? `${fixed.name} stays at ${fixed.start}.` : "Other stops stay in place.";
    detail = `Morning rain on ${day.date} (${zone}). Moved ${item.name} from ${item.start} to ${start}. ${kept}\nBefore · ${summary(plan, ctx, day.n)}\nRevised · ${summary(r.plan, ctx, day.n)}`;
    c.text = detail;
    change = c.id;
    await q.query("update itineraries set rev=$2,plan=$3,updated_at=now() where trip_id=$1", [
      e.trip_id,
      r.plan.rev,
      JSON.stringify(r.plan),
    ]);
    await q.query("update watch_events set change_id=$2 where id=$1", [e.id, change]);
    await q.query(
      "insert into events(actor_role,trip_id,action,refs) values ('poros',$1,'Adjusted a flexible stop for rain',$2)",
      [e.trip_id, JSON.stringify({ event: e.id, revision: r.plan.rev })],
    );
    break;
  }
  for (const account of members)
    await publish(q, e, {
      account,
      issue: "weather:" + e.subject,
      stage: change ? "moved" : "conflict",
      title: change ? "Morning rain changed your day" : "Rain may affect your day",
      detail,
      responsible: "You",
      action: "View day " + (day.n + 1),
      path: "/trips/" + e.trip_id + "/days?day=" + (day.n + 1),
      due: new Date(instant(day.date + "T" + item.start, zone)),
      resolved: !!change,
    });
  return "applied";
}
