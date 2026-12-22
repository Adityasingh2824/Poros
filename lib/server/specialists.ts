import { asActor, elevate, type Actor, type Q } from "./db.ts";
import { Denied } from "./trips.ts";
import { checkedBytes, filesFor } from "./documents.ts";
import { watch } from "./watch.ts";
import {
  audit,
  endAssignment,
  loadContext,
  reviewScope,
  saveCase,
  setBaseline,
  staffCheck,
  stale,
  unavailable,
  validId,
  withCase,
  type Desk,
  type Assignment,
  type Application,
} from "./review-context.ts";

export async function reviewQueue(s: Desk, actor: Actor) {
  if (!s.cfg.testMode) return [];
  const refs = await asActor(s.db, actor, async (q) => {
    await staffCheck(q, actor);
    await elevate(q);
    return (
      await q.query<{ id: string }>(
        actor.staffRole === "coordinator"
          ? `select case_id as id from case_states where state->'issue'->>'coordinator'=$1`
          : `select case_id as id from assignments where specialist_id=$1 and issue_id is not null and ended_at is null and due_at>now()`,
        [actor.accountId],
      )
    ).rows;
  });
  const items = [];
  for (const ref of refs) {
    const item = await withCase(s, actor, ref.id, async (q, c) => {
      const r = await reviewScope(q, s, c);
      if (!c.state.issue || (actor.staffRole === "specialist" && !r.active)) return null;
      const staff = actor.staffRole === "coordinator";
      return {
        id: c.id,
        reason: staff ? c.state.issue.reason : r.active!.issue_label,
        name: r.journey.to!.name,
        category: r.map.category,
        required: r.map.mandatory,
        due: r.assigned?.due_at,
        late: r.assigned?.late,
        assigned: r.assigned?.name,
        days: Math.ceil((Date.parse(r.journey.start) - Date.now()) / 86400000),
        choices: staff ? r.available.filter((a) => a.id !== r.active?.specialist_id) : [],
        current: staff ? (r.assigned?.id ?? "") : "",
        delay: staff ? c.state.delay : undefined,
        available: !!r.active,
      };
    }).catch((e) => {
      if (e instanceof Denied) return null;
      throw e;
    });
    if (item) items.push(item);
  }
  return items.sort((a, b) => Number(!!b.late) - Number(!!a.late) || a.days - b.days);
}

export async function assignReview(s: Desk, actor: Actor, id: string, specialist: string, previous: string) {
  if (actor.staffRole !== "coordinator") throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const r = await reviewScope(q, s, c);
    const issue = c.state.issue;
    if (!issue || previous !== (r.assigned?.id ?? "") || r.active?.specialist_id === specialist) throw stale();
    if (!r.available.some((p) => p.id === specialist))
      throw new Denied("No current qualification and availability for this review.");
    await endAssignment(q, id, r.assigned?.late ? "late" : "reassigned");
    const a = (
      await q.query<{ id: string }>(
        `insert into assignments(case_id,specialist_id,assigned_by,due_at,issue_id,issue_label)
      values($1,$2,$3,now()+interval '48 hours',$4,$5) returning id`,
        [id, specialist, actor.accountId, issue.id, issue.reason],
      )
    ).rows[0];
    c.state.private = true;
    c.state.delay = undefined;
    await saveCase(q, c, actor, r.assigned ? "Reassigned review · previous access ended" : "Assigned specialist", {
      assignment: a.id,
      recipient: specialist,
    });
  });
}

async function approved(q: Q, c: Application, active: Assignment | null) {
  if (!active) return [];
  const rows = (
    await q.query<{ evidence_id: string }>(
      `select evidence_id from approvals where case_id=$1 and assignment_id=$2 and approved_by=$3 and purpose=$4`,
      [c.id, active.id, c.account_id, active.issue_label],
    )
  ).rows;
  return (await filesFor(q, c.id)).filter(
    (f) => f.scan === "clean" && !f.expired && rows.some((row) => row.evidence_id === f.id),
  );
}
// Only project the frozen assignment and approvals. No current draft, fields,
// private timeline, scan results or metadata derived from an unshared revision.
export async function specialistView(s: Desk, actor: Actor, id: string) {
  if (actor.staffRole !== "specialist") throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const r = await reviewScope(q, s, c);
    const a = r.active;
    if (!a) throw unavailable();
    const files = [];
    for (const f of await approved(q, c, a)) {
      const bytes = await checkedBytes(s.store, f);
      if (bytes) files.push({ id: f.id, version: f.version, kind: f.kind, text: bytes.toString("utf8") });
    }
    if (files.length) {
      await audit(q, c, actor, "Opened approved evidence", { assignment: a.id, openedRevision: a.shared_revision, documents: files.map((f) => f.id) });
      if (a.shared_revision===c.version) await watch(q,"visa",c.trip_id,c.id,c.version);
    }
    return {
      id,
      name: r.journey.to!.name,
      assignment: a.id,
      issue: a.issue_label,
      due: a.due_at,
      revision: a.shared_revision,
      files,
    };
  });
}

export async function reviewFile(s: Desk, actor: Actor, evidence: string) {
  if (!validId(evidence) || !s.cfg.testMode || actor.staffRole === "coordinator") return null;
  const row = (
    await s.db.query<{ case_id: string }>(
      "select case_id from evidence where id=$1 and scan='clean' and expires_at>now()",
      [evidence],
    )
  ).rows[0];
  if (!row) return null;
  return withCase(s, actor, row.case_id, async (q, c) => {
    const files = actor.staffRole
      ? await approved(q, c, (await reviewScope(q, s, c)).active)
      : await filesFor(q, c.id);
    const f = files.find((f) => f.id === evidence);
    const bytes = f && (await checkedBytes(s.store, f));
    if (!bytes) return null;
    await audit(q, c, actor, "Downloaded evidence", { evidence });
    return { bytes, name: f.kind + "-v" + f.version + ".txt" };
  }).catch((e) => {
    if (e instanceof Denied) return null;
    throw e;
  });
}
export async function decide(
  s: Desk,
  actor: Actor,
  id: string,
  assignment: string,
  revision: number,
  decision: string,
) {
  if (actor.staffRole !== "specialist") throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const a = (await reviewScope(q, s, c)).active,
      issue = c.state.issue;
    if (!issue || !a || a.id !== assignment) throw unavailable();
    if (decision === "decline") {
      issue.declined = [...(issue.declined ?? []), actor.accountId];
      await endAssignment(q, id, "declined");
      c.state.delay = "Your reviewer declined. The coordinator will look for another qualified specialist.";
      return saveCase(q, c, actor, "Specialist declined · access ended", { assignment });
    }
    if (!revision || revision !== a.shared_revision || revision !== c.version) throw stale();
    const docs = await approved(q, c, a);
    const r = await loadContext(q, s, c);
    if (r.draft.missing.length || r.current.some((f) => !docs.some((d) => d.id === f.id))) throw stale();
    const refs = { assignment, revisionReviewed: revision, documents: r.current.map((f) => f.id) };
    if (decision === "identity" || (decision === "invitation" && r.map.host)) {
      issue.correction = decision;
      await q.query("update assignments set shared_revision=null where id=$1", [a.id]);
      return saveCase(q, c, actor, "Requested correction · included", { ...refs, kind: decision });
    }
    if (decision !== "resolve" || r.draft.conflict || issue.correction)
      throw new Denied("Resolve the discrepancy with corrected evidence before completing the review.");
    if (!r.fee) {
      const used = await q.query(
        `update included_reviews set consumed_at=now() where pass_id=$1 and reserved_issue=$2
        and consumed_at is null and ended_at is null returning pass_id`,
        [r.pass, issue.id],
      );
      if (!used.rows.length) throw stale();
    } else if (issue.quote?.amountMinor !== r.fee || issue.quote.approvedBy !== c.account_id) throw stale();
    await endAssignment(q, id, "completed");
    c.state.issue = undefined;
    setBaseline(c, "specialist", r);
    c.state.resolved = true;
    c.state.delay = undefined;
    await saveCase(q, c, actor, "Resolved review · returned to traveler", {
      ...refs,
      issue: issue.id,
      amountMinor: r.fee,
      currency: "USD",
    });
  });
}
