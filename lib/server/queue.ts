import type { Db, Q } from "./db.ts";

// Durable jobs. A job is saved in the same transaction as the change that
// creates it, carries record references only and is deduplicated by a
// business key. A worker holds a lease; if it stops, the lease expires and
// another worker resumes the job.
export type Job = {
  id: string;
  kind: string;
  refs: Record<string, string | number>;
  dedupe_key: string;
  attempts: number;
  max_attempts: number;
};
export async function enqueue(
  q: Q,
  kind: string,
  refs: Record<string, string | number>,
  dedupeKey: string,
  runAfterSeconds = 0,
) {
  const r = await q.query<{ id: string | null }>("select poros_enqueue($1, $2::jsonb, $3, $4)::text id", [
    kind,
    JSON.stringify(refs),
    dedupeKey,
    runAfterSeconds,
  ]);
  return r.rows[0]?.id ?? null;
}
export async function claim(db: Db, worker: string, leaseSeconds = 60): Promise<Job | null> {
  return db.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock_shared(90412)");
    const r = await q.query<Job>(
      `update jobs set status = 'running', locked_by = $1, attempts = attempts + 1,
         locked_until = now() + make_interval(secs => $2)
       where id = (
         select id from jobs
         where ((status = 'queued' and run_after <= now())
            or (status = 'running' and locked_until < now()))
         and not exists (select 1 from release_controls h where h.paused and
           (h.service='queue' or (h.service='alerts' and jobs.kind in ('notify.task','assist.record','assist.reminder'))
            or (h.service='filing' and jobs.kind='filing.submit' and exists (
              select 1 from filings f join trip_passes p on p.id=f.pass_id
              where f.id::text=jobs.refs->>'filing' and h.provider in ('*',f.route_id)
              and h.route in ('*',p.agreement->'evidence'->>'id')))))
         order by id for update skip locked limit 1)
       returning id::text, kind, refs, dedupe_key, attempts, max_attempts`,
      [worker, leaseSeconds],
    );
    return r.rows[0] ?? null;
  });
}
// Completion only counts for the worker that still holds the lease.
export async function complete(q: Q, job: Job, worker: string) {
  const r = await q.query(
    `update jobs set status = 'done', finished_at = now(), locked_by = null, locked_until = null, last_error = null
     where id = $1 and locked_by = $2 and status = 'running' returning id`,
    [job.id, worker],
  );
  return r.rows.length === 1;
}
export async function fail(db: Db, job: Job, worker: string, reason: string) {
  const dead = job.attempts >= job.max_attempts;
  await db.query(
    `update jobs set status = $3, locked_by = null, locked_until = null, last_error = $4,
       run_after = now() + make_interval(secs => $5), finished_at = case when $3 = 'dead' then now() end
     where id = $1 and locked_by = $2`,
    [job.id, worker, dead ? "dead" : "queued", reason.slice(0, 200), Math.min(300, 2 ** job.attempts * 5)],
  );
  return dead;
}
export async function queueStats(db: Db) {
  const r = await db.query<{ status: string; n: string; oldest: string | null }>(
    `select status, count(*)::text n, min(created_at)::text oldest from jobs group by status`,
  );
  return r.rows;
}
