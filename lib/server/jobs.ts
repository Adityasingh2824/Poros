import { asSystem, type Q } from "./db.ts";
import { claim, complete, enqueue, fail, type Job } from "./queue.ts";
import { hydrate, strip, save, evidenceKey, type Ctx, type Stored } from "./cases.ts";
import { logEvent } from "./log.ts";
import { modelConfig, runBaseline, runModel } from "../visa/adapter.ts";
import * as v from "../visa/case.ts";
import { reconcilePayment, reconcileRefund } from "./payments.ts";
import type { Config } from "./config.ts";
import { processDocument, sweepDocuments } from "./document-jobs.ts";
import { erase } from "./documents.ts";
import { deliverFiling, reconcileFiling } from "./filing.ts";
import { reconcileBooking } from "./bookings.ts";
import { handleAssistance } from "./assistance.ts";

export type WorkerCtx = Ctx & { appUrl: string; testMode: boolean; cfg?: Config; now?: () => string };
type Result = string;
const time = (ctx: WorkerCtx) => (ctx.now ? ctx.now() : new Date().toISOString());

async function event(q: Q, caseId: string | null, action: string, refs: object = {}) {
  await q.query("insert into events (actor_id, actor_role, case_id, action, refs) values (null, 'poros', $1, $2, $3)", [
    caseId,
    action,
    JSON.stringify(refs),
  ]);
}
// Rechecked at execution: the case still exists and still belongs to the
// person who asked, whose account is still active.
async function owner(q: Q, caseId: string, account: string) {
  const r = await q.query<{ ok: boolean }>(
    `select c.account_id = $2 and a.deleted_at is null ok from cases c join accounts a on a.id = c.account_id where c.id = $1 and c.fixture <> 'documents'`,
    [caseId, account],
  );
  return r.rows[0]?.ok === true;
}

async function prepare(ctx: WorkerCtx, job: Job): Promise<Result> {
  const id = String(job.refs.case);
  const by = String(job.refs.by);
  const read = await asSystem(ctx.db, async (q) => {
    if (!(await owner(q, id, by))) return null;
    const stored = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [id])).rows[0].state;
    return { stored, c: await hydrate(q, ctx.store, stored) };
  });
  if (!read) return "skipped: requester no longer owns this case";
  const key = evidenceKey(read.stored);
  if (read.stored.preparedFor === key) return "skipped: already prepared";
  // The adapter runs outside any transaction; it may be slow.
  const outcome = modelConfig() ? await runModel(read.c.docs) : runBaseline(read.c.docs);
  return asSystem(ctx.db, async (q) => {
    const row = (await q.query<{ version: number }>("select version from cases where id = $1 for update", [id])).rows[0];
    if (!row || !(await owner(q, id, by))) return "skipped: case removed";
    const stored = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [id])).rows[0].state;
    if (stored.preparedFor === key) return "skipped: already prepared";
    if (evidenceKey(stored) !== key) return "skipped: newer evidence is queued";
    const c = await hydrate(q, ctx.store, stored);
    const next = v.applyRun(c, outcome.proposal, outcome.run, String(job.refs.reason), time(ctx));
    await save(q, id, strip(next, stored.docs, key), next, row.version);
    await event(q, id, "Prepared a draft", { adapter: outcome.run.adapter, ok: !!outcome.proposal });
    if (v.nextAction(next).who === "traveler")
      await enqueue(q, "notify.task", { case: id, account: by }, "notify:" + id + ":" + (row.version + 1));
    return "prepared";
  });
}
async function notify(ctx: WorkerCtx, job: Job): Promise<Result> {
  const id = String(job.refs.case);
  return asSystem(ctx.db, async (q) => {
    if (!(await owner(q, id, String(job.refs.account)))) return "skipped: not the owner";
    const row = (
      await q.query<{ email: string; status: string }>(
        `select a.email,c.status from cases c join accounts a on a.id=c.account_id
         join memberships m on m.trip_id=c.trip_id and m.account_id=a.id
         join alert_preferences p on p.account_id=a.id where c.id=$1 and p.email and p.verified_email=lower(a.email)
         and m.traveler and m.removed_at is null and not exists(select 1 from deletion_requests d where d.account_id=a.id)
         for share of p,m`,
        [id],
      )
    ).rows[0];
    if (!row || row.status === "final-review") return "skipped: nothing to do";
    if (!ctx.testMode) return "skipped: no delivery provider configured";
    // The message says only that a task is waiting; details stay behind sign-in.
    await q.query("insert into outbox (to_email, subject, body) values ($1, $2, $3)", [
      row.email,
      "A task is waiting for you on Poros",
      "Sign in to see your next step: " + ctx.appUrl + "/cases/" + id,
    ]);
    return "delivered to test outbox";
  });
}
async function capture(ctx: WorkerCtx, job: Job): Promise<Result> {
  const id = String(job.refs.case);
  const account = String(job.refs.account);
  return asSystem(ctx.db, async (q) => {
    if (!(await owner(q, id, account))) return "skipped: not the owner";
    const optIn = (await q.query<{ reuse_identity: boolean }>("select reuse_identity from profiles where account_id = $1", [account])).rows[0];
    if (!optIn?.reuse_identity) return "skipped: no opt-in";
    const meta = (await q.query<{ status: string }>("select status from cases where id = $1", [id])).rows[0];
    if (meta.status !== "final-review") return "skipped: not at final review";
    const stored = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [id])).rows[0].state;
    const e = stored.draft!.entries;
    const number = e.passportNumber.value;
    if (!number || !e.surname.value || !e.passportExpiry.value) return "skipped: incomplete";
    const last4 = number.slice(-4);
    const active = (
      await q.query<{ id: string; passport_last4: string; passport_issuer: string }>(
        "select id, passport_last4, passport_issuer from verified_identities where account_id = $1 and superseded_at is null and withdrawn_at is null",
        [account],
      )
    ).rows;
    if (active.some((a) => a.passport_last4 === last4 && a.passport_issuer === e.passportIssuer.value))
      return "skipped: already saved";
    // A different passport replaces the saved one for future trips.
    await q.query("update verified_identities set superseded_at = now() where account_id = $1 and superseded_at is null", [account]);
    await q.query(
      `insert into verified_identities (account_id, surname, given_names, passport_issuer, passport_last4, passport_expiry, source_case, expires_at)
       values ($1,$2,$3,$4,$5,$6,$7, least($6::date::timestamptz, now() + interval '2 years'))`,
      [account, e.surname.value, e.givenNames.value, e.passportIssuer.value, last4, e.passportExpiry.value, id],
    );
    await event(q, id, "Saved verified passport details for future trips", { replaced: active.length });
    return "saved";
  });
}
async function deleteAccount(ctx: WorkerCtx, job: Job): Promise<Result> {
  const account = String(job.refs.account);
  const keys = await asSystem(ctx.db, async (q) => {
    const req = (await q.query<{ completed_at: string | null }>("select completed_at from deletion_requests where account_id = $1", [account])).rows[0];
    if (!req || req.completed_at) return null;
    return (
      await q.query<{ object_key: string }>(
        "select e.object_key from evidence e join cases c on c.id = e.case_id where c.account_id = $1",
        [account],
      )
    ).rows.map((r) => r.object_key);
  });
  if (!keys) return "skipped: no pending request";
  // Removing an object twice is harmless, so a retry after a crash is safe.
  for (const k of keys) await ctx.store.delete(k);
  return asSystem(ctx.db, async (q) => {
    await q.query("delete from cases where account_id = $1", [account]);
    const trips = (
      await q.query<{ trip_id: string; organizer: boolean }>(
        "select trip_id, organizer from memberships where account_id = $1 and removed_at is null",
        [account],
      )
    ).rows;
    for (const t of trips) {
      const others = (
        await q.query<{ account_id: string }>(
          "select account_id from memberships where trip_id = $1 and account_id <> $2 and removed_at is null order by joined_at",
          [t.trip_id, account],
        )
      ).rows;
      if (!others.length) {
        await q.query("update trips set deleted_at = now() where id = $1", [t.trip_id]);
        await q.query("delete from itineraries where trip_id = $1", [t.trip_id]);
        await q.query("delete from booking_orders where trip_id = $1", [t.trip_id]);
        await q.query("delete from sandbox_supplier_offers where trip_id = $1", [t.trip_id]);
      }
      else if (t.organizer)
        await q.query(
          "update memberships set organizer = true where trip_id = $1 and account_id = $2 and not exists (select 1 from memberships where trip_id = $1 and organizer and account_id <> $3 and removed_at is null)",
          [t.trip_id, others[0].account_id, account],
        );
    }
    // Unsent bookings end. A sent or confirmed one stays with the fellow travelers.
    await q.query(
      `update booking_orders o set state = 'cancelled', reason = 'A traveler left before this was booked.', payer_token = null
       where state in ('draft', 'held', 'sold_out') and (created_by = $1 or payer_id = $1
         or exists (select 1 from booking_travelers t where t.order_id = o.id and t.account_id = $1))`,
      [account],
    );
    await q.query("delete from memberships where account_id = $1", [account]);
    await q.query("delete from verified_identities where account_id = $1", [account]);
    await q.query("delete from profiles where account_id = $1", [account]);
    await q.query("delete from alert_preferences where account_id = $1", [account]);
    await q.query("update watch_events set requested_by=null where requested_by=$1", [account]);
    await q.query("delete from sessions where account_id = $1", [account]);
    const email = (await q.query<{ email: string }>("select email from accounts where id = $1", [account])).rows[0]?.email;
    if (email) await q.query("delete from login_links where email = $1", [email.toLowerCase()]);
    await q.query("delete from outbox where to_email = $1", [email?.toLowerCase() ?? ""]);
    await q.query("update events set actor_id = null where actor_id = $1", [account]);
    await q.query("update trips set created_by = null where created_by = $1", [account]);
    await q.query(
      "update accounts set email = 'deleted+' || id || '@invalid', display_name = '', totp_secret = null, staff_role = null, deleted_at = now() where id = $1",
      [account],
    );
    await q.query("update deletion_requests set completed_at = now() where account_id = $1", [account]);
    return "deleted";
  });
}
async function sweep(ctx: WorkerCtx): Promise<Result> {
  return asSystem(ctx.db, async (q) => {
    await sweepDocuments(q);
    const ids = await q.query("delete from verified_identities where expires_at < now() returning id");
    await q.query("delete from login_links where expires_at < now() - interval '1 day'");
    await q.query("delete from sessions where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'");
    return "removed " + ids.rows.length + " expired saved identities";
  });
}
const handlers: Record<string, (ctx: WorkerCtx, job: Job) => Promise<Result>> = {
  "assist.sync": handleAssistance,
  "assist.inspect": handleAssistance,
  "assist.record": handleAssistance,
  "assist.reminder": handleAssistance,
  "assist.deadline": handleAssistance,
  "document.scan": async (ctx, job) => {
    if (!ctx.cfg || !ctx.testMode) throw new Error("Sandbox disabled");
    return processDocument({ ...ctx, cfg:ctx.cfg }, String(job.refs.case), String(job.refs.evidence));
  },
  "document.erase": (ctx, job) => asSystem(ctx.db, q => erase(q, ctx.store, String(job.refs.evidence))),
  "filing.submit": async (ctx, job) => {
    if (!ctx.cfg || !ctx.testMode) throw new Error("Sandbox disabled");
    return deliverFiling({ ...ctx, cfg: ctx.cfg }, String(job.refs.filing));
  },
  // Looks up a saved attempt. Retries only the question, never the request.
  "filing.check": async (ctx, job) => {
    if (!ctx.cfg || !ctx.testMode) throw new Error("Sandbox disabled");
    const result = await reconcileFiling({ ...ctx, cfg: ctx.cfg }, String(job.refs.filing));
    if (result === "unconfirmed") throw new Error("Still unconfirmed");
    return result;
  },
  // Asks about a saved booking. It never sends the purchase again.
  "booking.check": async (ctx, job) => {
    if (!ctx.cfg || !ctx.testMode) throw new Error("Sandbox disabled");
    const result = await reconcileBooking({ ...ctx, cfg: ctx.cfg }, String(job.refs.booking));
    if (result === "unconfirmed" || result === "paid") throw new Error("Still waiting");
    return result;
  },
  "pass.reconcile": async (ctx, job) => {
    if (!ctx.testMode || !ctx.cfg) throw new Error("Sandbox disabled");
    await reconcilePayment({ db: ctx.db, cfg: ctx.cfg }, String(job.refs.order));
    return "checked test checkout";
  },
  "pass.refund": async (ctx, job) => {
    if (!ctx.testMode || !ctx.cfg) throw new Error("Sandbox disabled");
    await reconcileRefund({ db: ctx.db, cfg: ctx.cfg }, String(job.refs.refund));
    return "checked test refund";
  },
  "case.prepare": prepare,
  "notify.task": notify,
  "profile.capture_identity": capture,
  "account.delete": deleteAccount,
  "retention.sweep": (ctx) => sweep(ctx),
};
// Claims and runs one job. Returns false when nothing is ready.
export async function runOnce(ctx: WorkerCtx, worker: string, leaseSeconds = 60) {
  const job = await claim(ctx.db, worker, leaseSeconds);
  if (!job) return false;
  const t = Date.now();
  const handler = handlers[job.kind];
  try {
    if (!handler) throw new Error("Unknown job kind");
    const result = await handler(ctx, job);
    const owned = await complete(ctx.db, job, worker);
    logEvent("job.done", { job: job.id, kind: job.kind, attempt: job.attempts, ms: Date.now() - t, reason: result, status: owned ? "done" : "lease lost" });
  } catch (e) {
    const reason = job.kind.startsWith("assist.") ? "Check assistance processing" : job.kind.startsWith("document.") ? "Check private file processing" : job.kind.startsWith("filing.") ? "Check the test filing provider" : job.kind.startsWith("booking.") ? "Check the test supplier" : job.kind.startsWith("pass.") ? "Check test provider reconciliation" : e instanceof Error ? e.message : "error";
    const dead = await fail(ctx.db, job, worker, reason);
    logEvent("job.failed", { job: job.id, kind: job.kind, attempt: job.attempts, ms: Date.now() - t, status: dead ? "dead" : "retry", reason });
  }
  return true;
}
export async function scheduleSweep(ctx: WorkerCtx) {
  const hour = new Date().toISOString().slice(0, 13);
  await enqueue(ctx.db, "retention.sweep", { hour }, "sweep:" + hour);
}
