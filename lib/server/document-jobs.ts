import { asSystem, type Q } from "./db.ts";
import { lockTripChanges, Denied } from "./trips.ts";
import { filesFor, scan, latest, claimsFor } from "./documents.ts";
import { populate, changedFields } from "../visa/maps.ts";
import {
  checkDraft,
  loadContext,
  lockCase,
  saveCase,
  endAssignment,
  invalidate,
  type Desk,
} from "./review-context.ts";
import { enqueue } from "./queue.ts";

export async function processDocument(s: Desk, id: string, evidence: string) {
  return asSystem(s.db, async (q) => {
    const ref = (
      await q.query<{ trip_id: string }>("select trip_id from cases where id=$1 and fixture='documents'", [id])
    ).rows[0];
    if (!ref || !s.cfg.testMode) return "skipped";
    await lockTripChanges(q, ref.trip_id);
    const c = await lockCase(q, id);
    if (!c) return "skipped";
    const file = (await filesFor(q, id)).find((f) => f.id === evidence);
    if (!file || file.scan !== "quarantine") return "already handled";
    const ok = await scan(q, s.store, file);
    if (ok) {
      // If entitlement changed while queued, leave the case on hold. Never
      // prepare a draft from the document until coverage is current.
      const r = await loadContext(q, s, c).catch((e) => {
        if (e instanceof Denied) return null;
        throw e;
      });
      if (r && r.current.some((f) => f.id === file.id)) {
        if (file.version > 1) {
          const before = latest(
            r.files.filter((f) => f.id !== file.id),
            r.map.host,
          );
          const prior = populate(r.map, r.journey, r.facts, await claimsFor(s.store, before), c.state.answers);
          c.state.changed = changedFields(prior.rows, r.draft.rows);
        }
        if (c.state.issue?.correction === file.kind && !r.draft.missing.length)
          c.state.issue.correction = undefined;
        await checkDraft(q, c, r);
      }
    }
    await saveCase(q, c, null, ok ? "Scan passed · checked draft" : "Scan blocked · queued removal", {
      evidence,
      kind: file.kind,
      version: file.version,
    });
    return ok ? "clean" : "blocked";
  });
}

export async function sweepDocuments(q: Q) {
  const rows = await q.query<{ id: string }>(`select c.id from cases c where c.fixture='documents' and
    (exists(select 1 from evidence e where e.case_id=c.id and e.expires_at<=now() and e.scan in ('clean','quarantine'))
     or exists(select 1 from assignments a where a.case_id=c.id and ended_at is null and due_at<=now()))
    order by c.id for update of c skip locked`);
  for (const { id } of rows.rows) {
    const c = await lockCase(q, id);
    if (!c) continue;
    const files = await filesFor(q, id);
    const expired = files.filter((f) => f.expired && (f.scan === "clean" || f.scan === "quarantine"));
    for (const f of expired) {
      await q.query("update evidence set scan='removed' where id=$1", [f.id]);
      await enqueue(q, "document.erase", { evidence: f.id }, "erase:" + f.id);
    }
    if (latest(files, true).some((f) => expired.includes(f))) {
      invalidate(c);
      c.state.answers = {};
      c.state.baseline = undefined;
      c.state.changed = [];
      await endAssignment(q, id, "expired evidence");
      await saveCase(q, c, null, "Expired evidence removed");
    }
    const late = await q.query(
      "update assignments set ended_at=now(),end_reason='late' where case_id=$1 and ended_at is null and due_at<=now() returning id",
      [id],
    );
    if (late.rows.length) {
      c.state.delay = "The reviewer missed the deadline. Your coordinator will arrange a new review.";
      await saveCase(q, c, null, "Review overdue · access ended");
    }
  }
}
