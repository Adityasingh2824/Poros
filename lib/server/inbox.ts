import { randomUUID } from "node:crypto";
import { validZone } from "../clock.ts";
import { asActor, elevate, type Actor, type Q } from "./db.ts";
import { one } from "./filing.ts";
import { activeTraveler, remember, type Task } from "./inbox-store.ts";
import { staffCheck, validId } from "./review-context.ts";
import { changePlan } from "./itinerary.ts";
import type { Commerce } from "./offers.ts";
import { Denied } from "./trips.ts";

const denied = () => new Denied("Inbox item unavailable. Check your account and refresh.");
function personal<T>(s: Commerce, actor: Actor, fn: (q: Q) => Promise<T>) {
  if (actor.staffRole || !s.cfg.testMode) throw denied();
  return asActor(s.db, actor, async (q) => {
    if (
      !(await one(q, "select 1 from accounts where id=poros_me() and staff_role is null and deleted_at is null"))
    )
      throw denied();
    await elevate(q);
    return fn(q);
  });
}

type Preferences = { email: boolean; whatsapp: boolean; zone: string };
export function forecastStatus(s: Commerce, actor: Actor, id: string) {
  return personal(
    s,
    actor,
    async (q) =>
      (
        await one<{ outcome: string }>(
          q,
          "select outcome from watch_events where id::text=$1 and requested_by=poros_me() and source='weather' and poros_member(trip_id)",
          id,
        )
      )?.outcome,
  );
}
export async function saveAlerts(s: Commerce, actor: Actor, p: Preferences) {
  if (!validZone(p.zone) || typeof p.email !== "boolean" || typeof p.whatsapp !== "boolean")
    throw new Denied("Choose a valid time zone and channels.");
  return personal(s, actor, async (q) => {
    const updated = await one(
      q,
      `
      insert into alert_preferences as a(account_id,email,whatsapp,zone) values (poros_me(),$1,$2,$3)
      on conflict (account_id) do update set email=$1,whatsapp=$2,zone=$3,updated_at=now()
      where (a.email,a.whatsapp,a.zone) is distinct from ($1,$2,$3) returning account_id`,
      p.email,
      p.whatsapp,
      p.zone,
    );
    if (updated)
      await q.query(
        `insert into events(actor_id,actor_role,private_to,action,refs)
      values (poros_me(),'traveler',poros_me(),'Updated alert preferences',$1)`,
        [JSON.stringify({ email: p.email, whatsapp: p.whatsapp, zone: p.zone })],
      );
  });
}
const ownTasks = `from inbox_tasks i join trips t on t.id=i.trip_id
  join memberships m on m.trip_id=t.id and m.account_id=i.account_id
  join accounts a on a.id=m.account_id join watch_events w on w.id=i.event_id
  left join itineraries p on p.trip_id=i.trip_id
  where i.account_id=poros_me() and ${activeTraveler}`;
type Item = Task & {
  trip: string;
  source: string;
  change_id: string | null;
  rev: number | null;
  history: { title: string; at: string; detail: string | null }[];
};
export function inbox(s: Commerce, actor: Actor, id?: string) {
  if (id !== undefined && !validId(id)) throw denied();
  return personal(s, actor, async (q) => {
    const tasks = (
      await q.query<Item>(
        `
      select i.*,t.title trip,w.source,
        case when exists(select 1 from json_array_elements(p.plan->'changes') c
          where c->>'id'=w.change_id and c->>'undone' is null and (c->'after')::jsonb <@ (p.plan->'items')::jsonb)
        then w.change_id end change_id,p.rev,
        (select json_agg(json_build_object('at',h.at,'title',h.title,'detail',case when h.version<i.version then h.detail end) order by h.id desc)
          from inbox_history h where h.task_id=i.id) history
      ${ownTasks} and ($1::uuid is null or i.id=$1)
      order by i.acknowledged_at is not null,i.resolved_at is not null,i.due_at nulls last,i.updated_at desc`,
        [id],
      )
    ).rows;
    if (id && !tasks.length) throw denied();
    const prefs = await one<Preferences>(
      q,
      "select email,whatsapp,zone from alert_preferences where account_id=poros_me()",
    );
    return { tasks, prefs: prefs ?? { email: true, whatsapp: false, zone: "UTC" } };
  });
}
export async function acknowledge(s: Commerce, actor: Actor, id: string, version: number) {
  if (!validId(id) || !Number.isSafeInteger(version)) throw denied();
  return personal(s, actor, async (q) => {
    const task = await one<Task>(
      q,
      `select i.* ${ownTasks} and i.id=$1 and i.version=$2 for update of i`,
      id,
      version,
    );
    if (!task) throw denied();
    if (!task.acknowledged_at) {
      await q.query("update inbox_tasks set acknowledged_at=now() where id=$1", [id]);
      await remember(q, task, "Acknowledged by you");
    }
  });
}
export async function undoRain(s: Commerce, actor: Actor, id: string, version: number) {
  const {
    tasks: [t],
  } = await inbox(s, actor, id);
  if (!t || t.stage !== "moved" || t.version !== version || !t.change_id || !t.rev) throw denied();
  const r = await changePlan(s, actor, t.trip_id, t.rev, { type: "undo", change: t.change_id, id: randomUUID() });
  if ("error" in r) throw new Denied(r.error);
}

export async function operations(s: Commerce, actor: Actor) {
  if (!s.cfg.testMode) return [];
  return asActor(s.db, actor, async (q) => {
    if (actor.staffRole !== "coordinator") throw denied();
    await staffCheck(q, actor);
    await elevate(q);
    // No evidence, findings, contact details or message bodies in this queue.
    return (
      await q.query<{
        id: string;
        case_id: string | null;
        traveler: string;
        due_at: Date | null;
        failed: boolean;
        late: boolean;
        missing: boolean;
      }>(`
      select * from (select i.id,i.case_id,a.display_name traveler,i.due_at,
        i.stage='unavailable' missing,
        (i.stage='overdue' or (i.due_at<=now() and i.resolved_at is null)) late,
        exists(select 1 from alert_deliveries d where d.task_id=i.id and d.status<>'delivered' and d.urgent) failed
        from inbox_tasks i join memberships m using(trip_id,account_id)
        join accounts a on a.id=m.account_id join trips t on t.id=m.trip_id where ${activeTraveler}
      ) flags where failed or late or missing order by due_at nulls last`)
    ).rows;
  });
}
