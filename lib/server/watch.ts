import type { Q } from "./db.ts";
import { enqueue } from "./queue.ts";

export type Source = "visa" | "supplier" | "itinerary" | "weather";
export type WatchEvent = {
  id: string;
  trip_id: string;
  source: Source;
  subject: string;
  version: number;
  occurred_at: Date;
  outcome: string;
  day: number | null;
  forecast_key: string | null;
  requested_by: string | null;
  change_id: string | null;
};

// Called only by the adapters, in the transaction that accepted the fact.
// The event ID orders multiple changes to the same application revision.
export async function watch(
  q: Q,
  source: Source,
  trip: string,
  subject: string,
  version: number,
  options: {
    at?: string;
    by?: string;
    forecast?: string;
    day?: number;
  } = {},
) {
  const row = (
    await q.query<{ id: string }>(
      `
    insert into watch_events(source,trip_id,subject,version,occurred_at,requested_by,forecast_key,day)
    values ($1,$2,$3,$4,coalesce($5::timestamptz,now()),$6,$7,$8)
    on conflict do nothing returning id::text`,
      [source, trip, subject, version, options.at, options.by, options.forecast, options.day],
    )
  ).rows[0];
  if (row) await enqueue(q, "assist.sync", { event: row.id }, "assist:" + row.id);
  return row?.id;
}
