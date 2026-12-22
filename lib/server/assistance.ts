import { localNow, instant, addDays } from "../clock.ts";
import { asSystem, type Q } from "./db.ts";
import { one } from "./filing.ts";
import { lockTripChanges } from "./trips.ts";
import { type Desk, validId } from "./review-context.ts";
import { type WatchEvent, watch } from "./watch.ts";
import { type Task, travelers, publish, remember, urgentWindow, silentStage } from "./inbox-store.ts";
import { visaFacts, supplierFacts, itineraryFacts } from "./assist-sources.ts";
import { weatherUpdate, stillRelevant } from "./weather.ts";
import { type Job, enqueue } from "./queue.ts";
import type { WorkerCtx } from "./jobs.ts";

// Backfill existing saved work on startup. Revisit open reviews because a
// qualification or availability can change without a new traveler edit.
export async function scheduleMonitoring(s: WorkerCtx) {
  if (!s.testMode || !s.cfg?.testMode) return;
  await asSystem(s.db, async (q) => {
    const rows = await q.query<{
      trip: string;
      subject: string;
      version: number;
      source: "visa" | "supplier";
      event: string | null;
    }>(`
      select c.trip_id trip,c.id subject,c.version,'visa' as source,w.id::text as event
      from cases c join case_states cs on cs.case_id=c.id
      left join lateral (select id from watch_events where source='visa' and subject=c.id order by id desc limit 1) w on true
      where c.fixture='documents' and (w.id is null or cs.state ? 'issue')
      union all
      select trip_id,id,attempt,'supplier',null from booking_orders b
      where state not in ('draft','cancelled') and not exists(select 1 from watch_events where source='supplier' and subject=b.id)`);
    const slot = Math.floor(Date.now() / 300000);
    for (const r of rows.rows) {
      if (r.event) await enqueue(q, "assist.inspect", { event: r.event }, "inspect:" + r.event + ":" + slot);
      else {
        // A writer could have committed a newer version since discovery.
        await lockTripChanges(q, r.trip);
        if (!(await one(q, "select 1 from watch_events where source=$1 and subject=$2", r.source, r.subject)))
          await watch(q, r.source, r.trip, r.subject, r.version);
      }
    }
  });
}

async function current(q: Q, e: WatchEvent) {
  return (await one<WatchEvent>(
    q,
    `
    select * from watch_events where trip_id=$1 and source=$2 and subject=$3 order by id desc limit 1`,
    e.trip_id,
    e.source,
    e.subject,
  ))!;
}
async function project(q: Q, s: Desk, e: WatchEvent) {
  if (e.source === "weather") {
    if (e.outcome === "pending") return weatherUpdate(q, e);
    if (e.outcome === "applied" && !(await stillRelevant(q, e))) return "stale";
    return e.outcome;
  }
  const members = await travelers(q, e.trip_id);
  const facts =
    e.source === "visa"
      ? await visaFacts(q, s, e, members)
      : e.source === "supplier"
        ? await supplierFacts(q, e, members)
        : await itineraryFacts(q, e, members);
  if (!facts) return "stale";
  let changed = false;
  for (const fact of facts) if (await publish(q, e, fact)) changed = true;
  return changed ? "applied" : "unchanged";
}

export const localTime = (when: Date, zone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(when) +
  " · " +
  zone;

// Approved fixture templates only. The recipient is resolved here, never
// provided by a caller or by a queue entry. No external transport exists.
const templates = {
  email: "poros-record-test-v1",
  whatsapp: "poros-urgent-test-v1",
} as const;
async function deliver(q: Q, s: Desk, t: Task, reminder: boolean) {
  if (silentStage(t.stage)) return;
  const p = await one<{ email: boolean; whatsapp: boolean; zone: string; address: string | null }>(
    q,
    `
    select p.email,p.whatsapp,p.zone,case when p.verified_email=lower(a.email) then p.verified_email end address
    from alert_preferences p join accounts a on a.id=p.account_id where p.account_id=$1 for update of p`,
    t.account_id,
  );
  if (!p || (reminder && (t.acknowledged_at || t.resolved_at || t.responsible !== "You"))) return;
  const now = Date.now();
  const left = t.due_at ? t.due_at.getTime() - now : Infinity;
  if (reminder && (left <= 0 || left > urgentWindow)) return;
  const urgent =
    t.stage === "overdue" ||
    t.stage === "unavailable" ||
    (left > 0 && left <= urgentWindow && (t.responsible === "You" || t.stage === "confirmed"));
  const purpose = reminder ? "reminder" : "record";
  const link = s.cfg.appUrl + "/inbox?task=" + t.id;
  const deadline = t.due_at && left > 0 && !t.resolved_at ? " Due " + localTime(t.due_at, p.zone) + "." : "";
  for (const channel of ["email", "whatsapp"] as const) {
    if (channel === "email" && !p.email) continue;
    if (channel === "whatsapp") {
      if (!p.whatsapp || !urgent || t.acknowledged_at) continue;
      const local = localNow(p.zone, now);
      const hour = Number(local.slice(11, 13));
      if ((hour < 8 || hour >= 20) && (left <= 0 || left > 2 * 3600_000)) {
        const morning = instant(addDays(local.slice(0, 10), hour < 8 ? 0 : 1) + "T08:00", p.zone);
        const retry = left <= 0 ? morning : Math.min(morning, now + left - 2 * 3600_000);
        await enqueue(
          q,
          "assist." + purpose,
          { task: t.id, version: t.version },
          [purpose, t.id, t.version, retry].join(":"),
          Math.max(1, Math.ceil((retry - now) / 1000)),
        );
        continue;
      }
    }
    const body =
      (urgent ? "A time-sensitive update is waiting." : "You have an update.") +
      deadline +
      " Sign in to Poros: " +
      link;
    const failed = channel === "email" && !p.address;
    const sent = await one(
      q,
      `
      insert into alert_deliveries(task_id,version,channel,purpose,template,urgent,status,body)
      values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning id`,
      t.id,
      t.version,
      channel,
      purpose,
      templates[channel],
      urgent,
      failed ? "failed" : "delivered",
      body,
    );
    if (!sent) continue;
    if (channel === "email" && !failed)
      await q.query("insert into outbox(to_email,subject,body) values ($1,$2,$3)", [
        p.address,
        reminder ? "Your Poros reminder" : "Your Poros update",
        body,
      ]);
    await remember(
      q,
      t,
      (channel === "email" ? "Email" : "WhatsApp") + (failed ? " delivery failed" : " delivered in test mode"),
    );
  }
}

// The test transport can report a late bounce, including after acknowledgment.
// A receipt never updates the task's approval or completion.
export async function simulateFailure(s: Desk, receipt: string) {
  if (!s.cfg.testMode || !validId(receipt)) return false;
  return asSystem(s.db, async (q) => {
    const d = await one<{ id: string; version: number; status: string }>(
      q,
      `
      update alert_deliveries set status=case when channel='email' then 'bounced' else 'failed' end
      where id=$1 and status='delivered' returning task_id id,version,status`,
      receipt,
    );
    if (d) await remember(q, d, d.status === "bounced" ? "Test email bounced" : "Test WhatsApp delivery failed");
    return !!d;
  });
}

export async function handleAssistance(ctx: WorkerCtx, job: Job) {
  const cfg = ctx.cfg;
  if (!ctx.testMode || !cfg?.testMode) return "disabled";
  const s = { ...ctx, cfg };
  return asSystem(s.db, async (q) => {
    const sync = job.kind === "assist.sync" || job.kind === "assist.inspect";
    const ref = sync
      ? await one<WatchEvent>(q, "select * from watch_events where id=$1", job.refs.event)
      : await one<WatchEvent>(
          q,
          `select w.* from watch_events w join inbox_tasks i on i.event_id=w.id
        where i.id=$1 and i.version=$2`,
          job.refs.task,
          job.refs.version,
        );
    if (!ref) return "superseded";
    await lockTripChanges(q, ref.trip_id);
    const e = await current(q, ref);
    if (sync && ref.id !== e.id) {
      await q.query("update watch_events set outcome='stale' where id=$1 and outcome='pending'", [ref.id]);
      return "stale";
    }
    if (job.kind === "assist.sync" && e.outcome !== "pending") return "already processed";
    // Always refresh from the source, even when a newer signal is still queued
    // behind this reminder. Recheck the task revision after refreshing.
    const outcome = await project(q, s, e);
    if (e.outcome === "pending") await q.query("update watch_events set outcome=$2 where id=$1", [e.id, outcome]);
    if (sync || outcome === "stale" || outcome === "rejected") return outcome;
    const t = await one<Task>(
      q,
      "select * from inbox_tasks where id=$1 and version=$2 for update",
      job.refs.task,
      job.refs.version,
    );
    if (!t || !(await travelers(q, e.trip_id)).includes(t.account_id)) return "superseded";
    // A task that is no longer present in the current projection cannot
    // trigger a reminder or a delivery to a former participant.
    if (t.event_id !== e.id && !t.resolved_at) return "superseded";
    if (job.kind === "assist.deadline") {
      if (t.due_at && t.due_at.getTime() <= Date.now() && !t.resolved_at)
        await publish(q, e, {
          account: t.account_id,
          caseId: t.case_id ?? undefined,
          issue: t.issue,
          stage: "overdue",
          title: "Deadline missed",
          detail: "Poros has flagged the delay. Check the latest status before acting.",
          due: t.due_at,
          responsible: "Poros coordinator",
          action: t.action,
          path: t.path,
          approved: t.approved_at,
        });
    } else await deliver(q, s, t, job.kind === "assist.reminder");
    return "checked";
  });
}
