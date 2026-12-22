import type { Q } from "./db.ts";
import { enqueue } from "./queue.ts";
import type { WatchEvent } from "./watch.ts";

export type Fact = {
  account: string;
  issue: string;
  caseId?: string;
  stage: string;
  title: string;
  detail: string;
  responsible: string;
  action: string;
  path: string;
  due?: Date | null;
  approved?: Date | null;
  resolved?: boolean;
};
export type Task = {
  id: string;
  trip_id: string;
  account_id: string;
  case_id: string | null;
  event_id: string;
  issue: string;
  version: number;
  stage: string;
  title: string;
  detail: string;
  responsible: string;
  action: string;
  path: string;
  due_at: Date | null;
  acknowledged_at: Date | null;
  approved_at: Date | null;
  resolved_at: Date | null;
  updated_at: Date;
};
export const activeTraveler = `m.traveler and m.removed_at is null and a.deleted_at is null and a.staff_role is null
  and t.deleted_at is null and not exists(select 1 from deletion_requests d where d.account_id=a.id)`;
export async function travelers(q: Q, trip: string) {
  return (
    await q.query<{ id: string }>(
      `
    select a.id from memberships m join accounts a on a.id=m.account_id join trips t on t.id=m.trip_id
    where m.trip_id=$1 and ${activeTraveler} order by a.id for share of m,a,t`,
      [trip],
    )
  ).rows.map((a) => a.id);
}
export async function remember(q: Q, task: Pick<Task, "id" | "version">, title: string, detail?: string) {
  await q.query("insert into inbox_history(task_id,version,title,detail) values ($1,$2,$3,$4)", [
    task.id,
    task.version,
    title,
    detail,
  ]);
}
export const silentStage = (stage: string) =>
  ["scanning", "processing", "private", "paused", "itinerary"].includes(stage);
export const urgentWindow = 24 * 3600_000;
async function schedule(q: Q, task: Task, purpose: "record" | "reminder" | "deadline", at?: number) {
  const job = await enqueue(
    q,
    "assist." + purpose,
    { task: task.id, version: task.version },
    [purpose, task.id, task.version].join(":"),
  );
  if (job && at) await q.query("update jobs set run_after=$2 where id=$1", [job, new Date(at)]);
}

// A new signal can describe the same fact. Advance the reference without
// clearing an acknowledgment or creating a second delivery in that case.
export async function publish(q: Q, e: WatchEvent, f: Fact) {
  if (f.due && f.due.getTime() <= Date.now() && !f.resolved && f.stage !== "overdue")
    f = {
      ...f,
      stage: "overdue",
      title: "Deadline missed",
      responsible: "Poros coordinator",
      detail: "Poros has flagged the delay. Check the latest status before acting.",
    };
  const row = (
    await q.query<Task>(
      `
    insert into inbox_tasks as i (account_id,trip_id,issue,event_id,case_id,stage,title,detail,responsible,action,path,due_at,approved_at,resolved_at)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,case when $14 then now() end)
    on conflict(account_id,trip_id,issue) do update set
      event_id=$4,stage=$6,title=$7,detail=$8,responsible=$9,action=$10,path=$11,due_at=$12,approved_at=$13,
      resolved_at=case when $14 then coalesce(i.resolved_at,now()) end,
      acknowledged_at=null,updated_at=now(),version=i.version+1
    where (i.stage,i.title,i.detail,i.responsible,i.action,i.path,i.due_at,i.approved_at,i.resolved_at is not null)
      is distinct from (excluded.stage,excluded.title,excluded.detail,excluded.responsible,excluded.action,excluded.path,excluded.due_at,excluded.approved_at,$14)
    returning *`,
      [
        f.account,
        e.trip_id,
        f.issue,
        e.id,
        f.caseId,
        f.stage,
        f.title,
        f.detail,
        f.responsible,
        f.action,
        f.path,
        f.due,
        f.approved,
        !!f.resolved,
      ],
    )
  ).rows[0];
  if (!row) {
    await q.query(
      "update inbox_tasks set event_id=$4 where account_id=$1 and trip_id=$2 and issue=$3 and event_id<$4",
      [f.account, e.trip_id, f.issue, e.id],
    );
    return false;
  }
  await remember(q, row, f.title, f.detail);
  // Scanning and processing are private intermediate states, never prompts.
  if (!silentStage(f.stage)) await schedule(q, row, "record");
  if (row.due_at && !row.resolved_at && !["overdue", "unavailable"].includes(row.stage)) {
    const due = row.due_at.getTime();
    if (due - Date.now() > urgentWindow && row.responsible === "You" && !silentStage(f.stage))
      await schedule(q, row, "reminder", due - urgentWindow);
    await schedule(q, row, "deadline", due);
  }
  return true;
}
