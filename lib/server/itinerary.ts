import { asActor, elevate, type Actor, type Db, type Q } from "./db.ts";
import type { Config } from "./config.ts";
import { Denied, getTrip, lockTripChanges } from "./trips.ts";
import { planFor } from "./offers.ts";
import {
  apply, cleanMoney, cleanPersonal, maxDays, noNeeds, readOp, starter, type Itinerary, type Outcome, type Personal,
} from "../itinerary.ts";
import type { Trip } from "../travel.ts";
import type { Money } from "../places.ts";
import { watch } from "./watch.ts";
import { remember, type Task } from "./inbox-store.ts";

// The signed-in day plan. Everyone traveling shares one plan. Stays, needs,
// notes and spending are read and written for the signed-in traveler only.
type Ctx = { db: Db; cfg: Pick<Config, "testMode"> };
export type Entry = { note: string; spent: Money | null };
export type PlanView = { plan: Itinerary; trip: Trip; personal: Personal; journal: Record<number, Entry>; sandbox: boolean };

// Checks membership under the row policies, then leaves the restricted role.
async function enter(q: Q, actor: Actor, trip: string, write = false) {
  if (actor.staffRole || !(await q.query<{ ok: boolean }>("select poros_member($1) ok", [trip])).rows[0].ok)
    throw new Denied("Trip unavailable.");
  await elevate(q);
  if (write) await lockTripChanges(q, trip);
  const me = (
    await q.query("select 1 from memberships where trip_id=$1 and account_id=$2 and traveler and removed_at is null", [
      trip,
      actor.accountId,
    ])
  ).rows[0];
  if (!me) throw new Denied("Only travelers on this trip can open its day plan.");
}
const stored = async (q: Q, trip: string) =>
  (await q.query<{ plan: Itinerary }>("select plan from itineraries where trip_id=$1", [trip])).rows[0]?.plan;
const needs = async (q: Q, trip: string, account: string) =>
  (await q.query<{ data: Personal }>("select data from trip_preferences where trip_id=$1 and account_id=$2", [trip, account]))
    .rows[0]?.data;

export async function planView(s: Ctx, actor: Actor, id: string): Promise<PlanView | null> {
  const view = await getTrip(s.db, actor, id);
  if (!view?.you.traveler || actor.staffRole) return null;
  const trip = planFor(view);
  return asActor(s.db, actor, async (q) => {
    await enter(q, actor, id);
    const plan = (await stored(q, id)) ?? starter(trip, s.cfg.testMode);
    const saved = await needs(q, id, actor.accountId);
    const rows = (
      await q.query<{ day: number; note: string; spent_minor: string | null; currency: string }>(
        "select day, note, spent_minor::text, currency from trip_journals where trip_id=$1 and account_id=$2",
        [id, actor.accountId],
      )
    ).rows;
    const host = view.details?.hostAddress;
    return {
      plan,
      trip: { ...trip, itinerary: plan.rev ? plan : null },
      sandbox: s.cfg.testMode,
      // Start from the host address already saved in the traveler's own details.
      personal: saved ? cleanPersonal(saved) : { ...noNeeds, stay: host ? { kind: "host", label: "", address: host, near: "" } : null },
      journal: Object.fromEntries(
        rows.map((r) => [r.day, { note: r.note, spent: r.spent_minor === null ? null : { amount: Number(r.spent_minor), currency: r.currency } }]),
      ),
    };
  });
}
// The plan alone, for the pass page's estimate.
export async function savedPlan(s: Ctx, actor: Actor, trip: string) {
  return asActor(s.db, actor, async (q) => {
    await enter(q, actor, trip);
    return (await stored(q, trip)) ?? null;
  });
}

export type PlanResult = ({ plan: Itinerary; text: string } | { error: string; approve?: boolean }) & { stale?: Itinerary };
// Applies one typed edit. The trip is locked, so two people editing at once are
// handled in turn, and the request id makes a retry safe.
export async function changePlan(s: Ctx, actor: Actor, id: string, rev: unknown, input: unknown): Promise<PlanResult> {
  const op = readOp(input);
  if (!op || !Number.isInteger(rev)) return { error: "That change isn’t valid." };
  const view = await getTrip(s.db, actor, id);
  if (!view) throw new Denied("Trip unavailable.");
  const trip = planFor(view);
  return asActor(s.db, actor, async (q) => {
    await enter(q, actor, id, true);
    const current = (await stored(q, id)) ?? starter(trip, s.cfg.testMode);
    if (!current.ops.includes(op.id) && current.rev !== rev)
      return { error: "The plan changed on another device or by a fellow traveler. Check the latest version and try again.", stale: current };
    const personal = cleanPersonal(await needs(q, id, actor.accountId));
    const r: Outcome = apply(current, op, { trip, sandbox: s.cfg.testMode, personal, now: new Date().toISOString() });
    if ("error" in r) return r;
    if (!r.repeat) {
      const rejected = op.type === "undo" && (await q.query(
        "update watch_events set outcome='rejected' where trip_id=$1 and change_id=$2 and outcome='applied' returning id",
        [id,op.change],
      )).rows[0];
      if (rejected) {
        const restored = await q.query<Task>(
          `update inbox_tasks set stage='restored',title='Earlier plan restored',responsible='You',
           detail='The rain adjustment was undone. This forecast will not move the stop again.',
           due_at=null,version=version+1,updated_at=now(),resolved_at=now(),acknowledged_at=null where event_id=$1 returning *`,
          [rejected.id],
        );
        for (const task of restored.rows) await remember(q,task,task.title);
      } else if (s.cfg.testMode) await watch(q,"itinerary",id,id,r.plan.rev,{by:actor.accountId});
      await q.query(
        `insert into itineraries (trip_id, rev, plan) values ($1,$2,$3)
         on conflict (trip_id) do update set rev=$2, plan=$3, updated_at=now()`,
        [id, r.plan.rev, JSON.stringify(r.plan)],
      );
      await q.query(
        "insert into events (actor_id, actor_role, trip_id, action, refs) values ($1,'traveler',$2,'Updated the day plan',$3)",
        [actor.accountId, id, JSON.stringify({ revision: r.plan.rev, kind: op.type })],
      );
    }
    return { plan: r.plan, text: r.text };
  });
}
export async function savePersonal(s: Ctx, actor: Actor, trip: string, input: unknown) {
  const data = cleanPersonal(input);
  return asActor(s.db, actor, async (q) => {
    await enter(q, actor, trip, true);
    await q.query(
      `insert into trip_preferences (trip_id, account_id, data) values ($1,$2,$3)
       on conflict (trip_id, account_id) do update set data=$3, updated_at=now()`,
      [trip, actor.accountId, JSON.stringify(data)],
    );
    return data;
  });
}
export async function saveJournal(s: Ctx, actor: Actor, trip: string, day: unknown, input: unknown) {
  const e = input as Entry | null;
  if (!Number.isInteger(day) || (day as number) < 0 || (day as number) >= maxDays || !e || typeof e.note !== "string")
    throw new Denied("That entry isn’t valid.");
  const spent = cleanMoney(e.spent);
  return asActor(s.db, actor, async (q) => {
    await enter(q, actor, trip, true);
    await q.query(
      `insert into trip_journals (trip_id, account_id, day, note, spent_minor, currency) values ($1,$2,$3,$4,$5,$6)
       on conflict (trip_id, account_id, day) do update set note=$4, spent_minor=$5, currency=$6, updated_at=now()`,
      [trip, actor.accountId, day, e.note.slice(0, 1800), spent?.amount ?? null, spent?.currency ?? "USD"],
    );
  });
}
