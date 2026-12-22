import type { Q } from "./db.ts";
import { Denied } from "./trips.ts";

// Admission only. Reading trips and reconciling a prior request must keep working.
export async function allowDispatch(
  q: Q,
  service: "booking" | "checkout" | "filing",
  provider: string,
  route?: string,
) {
  await q.query("select pg_advisory_xact_lock_shared(90412)");
  const hold = await q.query(
    "select 1 from release_controls where paused and service=$1 and provider in ('*',$2) and route in ('*',$3)",
    [service, provider, route ?? "*"],
  );
  if (hold.rows.length)
    throw new Denied(
      "This service is paused. Your records are saved. Check existing requests before trying again.",
    );
}

export async function allowFiling(q: Q, f: { pass_id: string; route_id: string }) {
  const { rows } = await q.query<{ route: string }>(
    "select agreement->'evidence'->>'id' as route from trip_passes where id=$1",
    [f.pass_id],
  );
  if (!rows[0]?.route) throw new Denied("Route verification unavailable.");
  await allowDispatch(q, "filing", f.route_id, rows[0].route);
}

// Aggregate only. An unknown model cost is never reported as zero.
export async function operationsSnapshot(q: Q) {
  const { rows } = await q.query(`select
    count(*) filter(where status in ('queued','running'))::int pending_jobs,
    count(*) filter(where status='running')::int running_jobs,
    count(*) filter(where status='dead' or last_error is not null)::int job_errors,
    coalesce(max(greatest(0,extract(epoch from now()-run_after))) filter(where status in ('queued','running')),0)::int oldest_due_seconds,
    (select count(*)::int from filings where state in ('with_partner','unconfirmed')) pending_filings,
    (select count(*)::int from filing_appointments where state='unconfirmed') pending_appointments,
    (select count(*)::int from filing_followups where state='unconfirmed') pending_responses,
    (select count(*)::int from booking_orders where state in ('unconfirmed','paid','redirected')) pending_bookings,
    (select count(*)::int from pass_orders where status='pending') pending_payments,
    (select count(*)::int from pass_refunds where confirmed_at is null) pending_refunds,
    (select count(*)::int from inbox_tasks where due_at<=now() and resolved_at is null) missed_deadlines,
    (select count(*)::int from alert_deliveries where urgent and status<>'delivered') urgent_failures,
    (select count(*)::int from assignments where ended_at is null) open_assignments,
    (select count(*)::int from release_controls where paused) holds
    from jobs`);
  return rows[0];
}
