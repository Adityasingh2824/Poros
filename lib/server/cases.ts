import { asActor, elevate, restrict, type Actor, type Db, type Q } from "./db.ts";
import { enqueue } from "./queue.ts";
import { fileText, filePages, type ObjectStore } from "./storage.ts";
import { sha256 } from "./crypto.ts";
import { Denied } from "./trips.ts";
import { session as fixture, type Doc } from "../visa/fixtures.ts";
import { form, field as fieldOf } from "../visa/form.ts";
import type { Action } from "../visa/actions.ts";
import { current } from "../visa/extract.ts";
import * as v from "../visa/case.ts";

export type Ctx = { db: Db; store: ObjectStore };
export class Conflict extends Error {}
export type DocRef = Omit<Doc, "pages"> & { evidenceId: string };
export type Stored = Omit<v.Case, "docs"> & { docs: DocRef[]; preparedFor?: string };
const now = () => new Date().toISOString();

async function storeDoc(q: Q, store: ObjectStore, caseId: string, d: Doc): Promise<DocRef> {
  const obj = await store.put(Buffer.from(fileText(d), "utf8"));
  const id = (
    await q.query<{ id: string }>(
      `insert into evidence (case_id, doc_key, version, kind, title, file_name, object_key, sha256, size)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [caseId, d.id, d.version, d.kind, d.title, d.file, obj.key, obj.sha256, obj.size],
    )
  ).rows[0].id;
  const { pages: _, ...meta } = d;
  return { ...meta, evidenceId: id };
}
// Reads file content from private storage for evidence the caller may see.
async function hydrate(q: Q, store: ObjectStore, s: Stored): Promise<v.Case> {
  const rows = (
    await q.query<{ id: string; object_key: string; sha256: string }>(
      "select id, object_key, sha256 from evidence where id = any($1::uuid[])",
      [s.docs.map((d) => d.evidenceId)],
    )
  ).rows;
  const docs: Doc[] = [];
  for (const ref of s.docs) {
    const row = rows.find((r) => r.id === ref.evidenceId);
    const bytes = row && (await store.get(row.object_key));
    if (!row || !bytes || sha256(bytes) !== row.sha256) throw new Error("Evidence unavailable");
    const { evidenceId: _, ...meta } = ref;
    docs.push({ ...meta, pages: filePages(bytes.toString("utf8")) });
  }
  const { preparedFor: _p, ...rest } = s;
  return { ...rest, docs };
}
function strip(c: v.Case, refs: DocRef[], preparedFor?: string): Stored {
  return {
    ...c,
    docs: c.docs.map((d) => refs.find((r) => r.id === d.id && r.version === d.version)!),
    preparedFor,
  };
}
async function save(q: Q, caseId: string, stored: Stored, c: v.Case, expected: number) {
  const issues = (c.draft?.issues ?? []).filter((i) => i.blocking).map((i) => i.kind + ":" + i.field);
  const r = await q.query(
    `update cases set status = $3, next_action = $4, issue_summary = $5, version = version + 1, updated_at = now()
     where id = $1 and version = $2 returning version`,
    [caseId, expected, v.status(c), v.nextAction(c).label, issues],
  );
  if (!r.rows.length) throw new Conflict("This application changed in another window. Reload to continue.");
  await q.query("update case_states set state = $2 where case_id = $1", [caseId, JSON.stringify(stored)]);
}
async function event(q: Q, actor: Actor, role: string, caseId: string, action: string, refs: object = {}) {
  await q.query(
    "insert into events (actor_id, actor_role, case_id, action, refs) values ($1, $2, $3, $4, $5)",
    [actor.accountId, role, caseId, action, JSON.stringify(refs)],
  );
}
const evidenceKey = (s: Stored) =>
  sha256(current(s.docs as unknown as Doc[]).map((d) => (d as unknown as DocRef).evidenceId).sort().join(","));

// Test mode only: opens a supplied synthetic case for this traveler on this
// trip. Real routes have no verified application yet, so none is offered.
export async function startSampleCase(ctx: Ctx, actor: Actor, trip: string) {
  return asActor(ctx.db, actor, async (q) => {
    const m = (
      await q.query<{ traveler: boolean; sample_fixture: string | null }>(
        "select traveler, sample_fixture from memberships where trip_id = $1 and account_id = $2 and removed_at is null",
        [trip, actor.accountId],
      )
    ).rows[0];
    const s = m?.traveler && m.sample_fixture ? fixture(m.sample_fixture) : undefined;
    if (!s) throw new Denied("No verified application is available for this trip yet.");
    const existing = (
      await q.query<{ id: string }>("select id from cases where trip_id = $1 and account_id = $2 and fixture = $3", [
        trip,
        actor.accountId,
        s.id,
      ])
    ).rows[0];
    if (existing) return existing.id;
    const dest = (
      await q.query<{ country_code: string }>(
        "select country_code from trip_legs where trip_id = $1 and kind = 'destination'",
        [trip],
      )
    ).rows[0];
    const opened = v.openCase(s, now());
    const id = (
      await q.query<{ id: string }>(
        `insert into cases (trip_id, account_id, destination_code, form_edition, fixture, status, next_action)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [trip, actor.accountId, dest.country_code, form.edition, s.id, v.status(opened), v.nextAction(opened).label],
      )
    ).rows[0].id;
    const refs: DocRef[] = [];
    for (const d of s.docs) refs.push(await storeDoc(q, ctx.store, id, d));
    const c = { ...opened, id };
    await q.query("insert into case_states (case_id, state) values ($1, $2)", [id, JSON.stringify(strip(c, refs))]);
    await event(q, actor, "traveler", id, "Started a sample application");
    return id;
  });
}

async function ownCase(q: Q, actor: Actor, caseId: string, lock = false) {
  const row = (
    await q.query<{ id: string; trip_id: string; version: number; fixture: string; title: string; destination_code: string }>(
      `select c.id, c.trip_id, c.version, c.fixture, c.destination_code, t.title from cases c join trips t on t.id = c.trip_id
       where c.id = $1 and c.account_id = $2 and c.fixture <> 'documents' ${lock ? "for update of c" : ""}`,
      [caseId, actor.accountId],
    )
  ).rows[0];
  if (!row) return null;
  const state = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [caseId])).rows[0];
  return { ...row, stored: state.state };
}
export type TravelerView = {
  case: v.Case;
  version: number;
  trip: { id: string; title: string };
  destination: string;
  preparing: boolean;
  savedPassport: { last4: string; expiry: string; issuer: string } | null;
  replacement: { title: string; version: number } | null;
  files: { document: string; version: number; evidenceId: string }[];
};
export async function travelerCase(ctx: Ctx, actor: Actor, caseId: string): Promise<TravelerView | null> {
  if (!/^[0-9a-f-]{36}$/.test(caseId)) return null;
  return asActor(ctx.db, actor, async (q) => {
    const row = await ownCase(q, actor, caseId);
    if (!row) return null;
    const c = await hydrate(q, ctx.store, row.stored);
    const saved = (
      await q.query<{ passport_last4: string; passport_expiry: string; passport_issuer: string }>(
        `select passport_last4, passport_expiry::text, passport_issuer from verified_identities
         where account_id = $1 and superseded_at is null and withdrawn_at is null and expires_at > now()
         order by verified_at desc limit 1`,
        [actor.accountId],
      )
    ).rows[0];
    await elevate(q);
    const pending = (
      await q.query<{ n: string }>(
        "select count(*)::text n from jobs where kind = 'case.prepare' and refs->>'case' = $1 and status in ('queued','running')",
        [caseId],
      )
    ).rows[0];
    await restrict(q);
    const s = fixture(row.fixture)!;
    const file = v.nextFile(c, s);
    return {
      case: c,
      version: row.version,
      trip: { id: row.trip_id, title: row.title },
      destination: row.destination_code,
      preparing: +pending.n > 0,
      savedPassport: saved
        ? { last4: saved.passport_last4, expiry: saved.passport_expiry, issuer: saved.passport_issuer }
        : null,
      replacement: file ? { title: file.title, version: file.version } : null,
      files: row.stored.docs.map((d) => ({ document: d.id, version: d.version, evidenceId: d.evidenceId })),
    };
  });
}

export { parseAction, type Action } from "../visa/actions.ts";
// Every change goes through the same engine as Phase 1, under the traveler's
// own access, with a version check against concurrent edits.
export async function travelerAction(ctx: Ctx, actor: Actor, caseId: string, expected: number, a: Action) {
  return asActor(ctx.db, actor, async (q) => {
    const row = await ownCase(q, actor, caseId, true);
    if (!row) throw new Denied("Application not found");
    if (row.version !== expected) throw new Conflict("This application changed in another window. Reload to continue.");
    const s = fixture(row.fixture)!;
    const c = await hydrate(q, ctx.store, row.stored);
    const at = now();
    let next = c;
    let refs = row.stored.docs;
    switch (a.type) {
      case "prepare": {
        if (v.status(c) !== "not-started") throw new Denied("This draft has already been prepared");
        await enqueue(q, "case.prepare", { case: caseId, by: actor.accountId, reason: "First draft" }, "prepare:" + caseId + ":" + evidenceKey(row.stored));
        await event(q, actor, "traveler", caseId, "Asked Poros to prepare the draft");
        return { queued: true };
      }
      case "upload": {
        const file = v.nextFile(c, s);
        if (!file) throw new Denied("No corrected document is requested right now");
        refs = [...refs, await storeDoc(q, ctx.store, caseId, file)];
        next = v.addReplacement(c, s, at);
        const stored = strip(next, refs, row.stored.preparedFor);
        await save(q, caseId, stored, next, expected);
        await enqueue(
          q,
          "case.prepare",
          { case: caseId, by: actor.accountId, reason: "Replacement " + file.kind + " v" + file.version },
          "prepare:" + caseId + ":" + evidenceKey(stored),
        );
        await event(q, actor, "traveler", caseId, "Uploaded a replacement document", { evidence: refs.at(-1)!.evidenceId });
        return { queued: true };
      }
      case "answer":
        next = v.answer(c, a.field, a.value, a.via, at);
        if (next === c) throw new Denied("That answer doesn't fit " + fieldOf(a.field).label.toLowerCase() + " yet");
        break;
      case "confirm":
        next = v.confirmChange(c, a.issue, at);
        break;
      case "request":
        next = v.requestReplacement(c, a.issue, at);
        break;
      case "keep":
        next = v.keepPrivate(c, a.document, a.version, at);
        break;
      case "approve": {
        next = v.approveShare(c, a.document, a.version, at);
        if (next === c) throw new Denied("That version isn't waiting for your permission");
        const assignment = (
          await q.query<{ id: string; specialist_id: string }>(
            "select id, specialist_id from assignments where case_id = $1 and ended_at is null",
            [caseId],
          )
        ).rows[0];
        const ev = refs.find((r) => r.id === a.document && r.version === a.version);
        if (!assignment || assignment.specialist_id !== c.review.reviewer || !ev)
          throw new Denied("The reviewer for this request has changed. Reload to continue.");
        await q.query(
          `insert into approvals (case_id, evidence_id, assignment_id, purpose, approved_by)
           values ($1,$2,$3,$4,$5) on conflict (evidence_id, assignment_id) do nothing`,
          [caseId, ev.evidenceId, assignment.id, "Resolve " + c.review.issue, actor.accountId],
        );
        await event(q, actor, "traveler", caseId, "Approved sharing one document version", { evidence: ev.evidenceId, assignment: assignment.id });
        break;
      }
      case "final": {
        next = v.startFinalReview(c, at);
        if (next === c) throw new Denied("This application isn't ready for final review");
        await enqueue(q, "profile.capture_identity", { case: caseId, account: actor.accountId }, "capture:" + caseId);
        break;
      }
    }
    if (next === c) return { changed: false };
    await save(q, caseId, strip(next, refs, row.stored.preparedFor), next, expected);
    if (a.type !== "approve") await event(q, actor, "traveler", caseId, "Updated their application", { action: a.type });
    return { changed: true };
  });
}

// Coordinator queue: status and issue types only. No answers or documents.
export function requireStaff(actor: Actor, role: "coordinator" | "specialist") {
  if (actor.staffRole !== role || actor.level !== 2) throw new Denied("Staff access needs an authenticator code");
}
export async function coordinatorQueue(ctx: Ctx, actor: Actor) {
  requireStaff(actor, "coordinator");
  return asActor(ctx.db, actor, async (q) => {
    const cases = (
      await q.query<{ id: string; status: string; next_action: string; issue_summary: string[]; destination_code: string; updated_at: string; traveler: string }>(
        `select c.id, c.status, c.next_action, c.issue_summary, c.destination_code, c.updated_at::text, a.display_name traveler
         from cases c join accounts a on a.id = c.account_id where c.status <> 'final-review' order by c.updated_at`,
      )
    ).rows;
    const assignments = (
      await q.query<{ case_id: string; specialist_id: string }>("select case_id, specialist_id from assignments where ended_at is null")
    ).rows;
    const specialists = (
      await q.query<{ id: string; display_name: string }>("select id, display_name from accounts where staff_role = 'specialist' and deleted_at is null order by display_name")
    ).rows;
    return {
      cases: cases.map((c) => ({
        ...c,
        status: statusText(c.status),
        issues: c.issue_summary.map(issueText),
        specialist: assignments.find((x) => x.case_id === c.id)?.specialist_id ?? null,
      })),
      specialists,
    };
  });
}
const statusText = (s: string) => v.statusLabel[s as v.Status] ?? s;
export const issueText = (s: string) => {
  const [kind, f] = s.split(":");
  const label = form.fields.find((x) => x.id === f)?.label ?? f;
  return kind + " — " + label;
};
// Assign or reassign. The state change runs after the role and specialist checks.
export async function assignSpecialist(ctx: Ctx, actor: Actor, caseId: string, specialist: string) {
  requireStaff(actor, "coordinator");
  return asActor(ctx.db, actor, async (q) => {
    const sp = (
      await q.query<{ id: string; display_name: string }>(
        "select id, display_name from accounts where id = $1 and staff_role = 'specialist' and deleted_at is null",
        [specialist],
      )
    ).rows[0];
    const visible = (await q.query("select 1 from cases where id = $1", [caseId])).rows.length > 0;
    if (!sp || !visible) throw new Denied("Unknown case or specialist");
    const active = (
      await q.query<{ id: string; specialist_id: string }>("select id, specialist_id from assignments where case_id = $1 and ended_at is null", [caseId])
    ).rows[0];
    if (active?.specialist_id === sp.id) return { changed: false };
    // The working state is private to the traveler; read it only for this step.
    await elevate(q);
    const kase = (await q.query<{ version: number }>("select version from cases where id = $1 for update", [caseId])).rows[0];
    const stored = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [caseId])).rows[0].state;
    const c = await hydrate(q, ctx.store, stored);
    const name = sp.display_name + " (test specialist)";
    const next = active ? v.reassignReviewer(c, sp.id, name, now()) : v.assignReviewer(c, sp.id, now(), name);
    if (next === c) throw new Denied("This application isn't waiting for a specialist");
    await save(q, caseId, strip(next, stored.docs, stored.preparedFor), next, kase.version);
    await restrict(q);
    if (active)
      await q.query("update assignments set ended_at = now(), end_reason = 'reassigned' where id = $1", [active.id]);
    const id = (
      await q.query<{ id: string }>("insert into assignments (case_id, specialist_id, assigned_by) values ($1,$2,$3) returning id", [
        caseId,
        sp.id,
        actor.accountId,
      ])
    ).rows[0].id;
    await event(q, actor, "coordinator", caseId, active ? "Reassigned the specialist review" : "Assigned a specialist", { assignment: id });
    return { changed: true };
  });
}

// What a specialist sees: their active assignments and only the exact
// versions the traveler approved for that assignment.
export async function specialistWork(ctx: Ctx, actor: Actor) {
  requireStaff(actor, "specialist");
  return asActor(ctx.db, actor, async (q) =>
    (
      await q.query<{ case_id: string; destination_code: string }>(
        `select s.case_id, c.destination_code from assignments s join cases c on c.id = s.case_id
         where s.specialist_id = $1 and s.ended_at is null order by s.created_at`,
        [actor.accountId],
      )
    ).rows.map((r) => ({ ...r, status: "Assigned", issues: ["Invitation review"] })),
  );
}
export async function specialistCase(ctx: Ctx, actor: Actor, caseId: string) {
  requireStaff(actor, "specialist");
  if (!/^[0-9a-f-]{36}$/.test(caseId)) return null;
  return asActor(ctx.db, actor, async (q) => {
    const a = (
      await q.query<{ id: string }>("select id from assignments where case_id = $1 and specialist_id = $2 and ended_at is null", [
        caseId,
        actor.accountId,
      ])
    ).rows[0];
    if (!a) return null;
    const meta = (
      await q.query<{ status: string; destination_code: string }>(
        "select case when status='with-reviewer' then status else 'Assigned' end as status, destination_code from cases where id = $1",
        [caseId],
      )
    ).rows[0];
    if (!meta) return null;
    const files = (
      await q.query<{ id: string; doc_key: string; version: number; title: string; file_name: string; object_key: string }>(
        `select e.id, e.doc_key, e.version, e.title, e.file_name, e.object_key from evidence e
         join approvals ap on ap.evidence_id = e.id and ap.assignment_id = $2 where e.case_id = $1 order by e.doc_key, e.version`,
        [caseId, a.id],
      )
    ).rows;
    const out = [];
    for (const f of files) {
      const bytes = await ctx.store.get(f.object_key);
      out.push({ id: f.id, document: f.doc_key, version: f.version, title: f.title, file: f.file_name, pages: bytes ? filePages(bytes.toString("utf8")) : [] });
    }
    return { status: statusText(meta.status), rawStatus: meta.status, issues: ["Invitation review"], destination: meta.destination_code, files: out };
  });
}
export async function specialistFinding(ctx: Ctx, actor: Actor, caseId: string, version: number) {
  requireStaff(actor, "specialist");
  return asActor(ctx.db, actor, async (q) => {
    const a = (
      await q.query<{ id: string }>("select id from assignments where case_id = $1 and specialist_id = $2 and ended_at is null", [
        caseId,
        actor.accountId,
      ])
    ).rows[0];
    if (!a || !(await q.query("select 1 from cases where id=$1 and fixture <> 'documents'", [caseId])).rows.length)
      throw new Denied("You are not assigned to this application");
    await elevate(q);
    const kase = (await q.query<{ version: number }>("select version from cases where id = $1 for update", [caseId])).rows[0];
    const stored = (await q.query<{ state: Stored }>("select state from case_states where case_id = $1", [caseId])).rows[0].state;
    const c = await hydrate(q, ctx.store, stored);
    const next = v.reviewerFinding(c, actor.accountId, version, now());
    await save(q, caseId, strip(next, stored.docs, stored.preparedFor), next, kase.version);
    await restrict(q);
    await event(q, actor, "specialist", caseId, "Recorded a review finding", { version });
    return { status: v.status(next) };
  });
}

// One protected path for every file. Returns null rather than revealing
// whether a file exists to someone without access.
export async function readEvidence(ctx: Ctx, actor: Actor, evidenceId: string) {
  if (!/^[0-9a-f-]{36}$/.test(evidenceId)) return null;
  return asActor(ctx.db, actor, async (q) => {
    const e = (
      await q.query<{ id: string; case_id: string; object_key: string; file_name: string; sha256: string }>(
        "select id, case_id, object_key, file_name, sha256 from evidence where id = $1",
        [evidenceId],
      )
    ).rows[0];
    if (!e) return null;
    const owner = (await q.query("select 1 from cases where id = $1 and account_id = $2", [e.case_id, actor.accountId])).rows.length > 0;
    const shared =
      actor.staffRole === "specialist" &&
      actor.level === 2 &&
      (
        await q.query(
          `select 1 from approvals ap join assignments s on s.id = ap.assignment_id
           where ap.evidence_id = $1 and s.specialist_id = $2 and s.ended_at is null`,
          [evidenceId, actor.accountId],
        )
      ).rows.length > 0;
    if (!owner && !shared) return null;
    const bytes = await ctx.store.get(e.object_key);
    if (!bytes || sha256(bytes) !== e.sha256) return null;
    await q.query(
      "insert into events (actor_id, actor_role, case_id, action, refs) values ($1, $2, $3, 'Opened a document version', $4)",
      [actor.accountId, owner ? "traveler" : "specialist", e.case_id, JSON.stringify({ evidence: e.id })],
    );
    return { name: e.file_name, bytes };
  });
}
export { hydrate, strip, save, evidenceKey };
