import { randomUUID } from "node:crypto";
import { watch } from "./watch.ts";
import { fieldMap, sideVisit, populate, type Kind, type Answers } from "../visa/maps.ts";
import { asActor, elevate, type Q, type Actor } from "./db.ts";
import { quote, journeyFor, currentOrder, allocations, replacementFor, type Commerce } from "./offers.ts";
import { Denied, lockTripChanges } from "./trips.ts";
import { latest, claimsFor, filesFor } from "./documents.ts";
import type { ObjectStore } from "./storage.ts";
import type { FilingProvider } from "./filing-provider.ts";

// provider replaces the test filing provider in automated checks only.
export type Desk = Commerce & { store: ObjectStore; provider?: FilingProvider };
export type Baseline = {
  by: "specialist" | "traveler";
  revision: number;
  at: string;
  rows: { label: string; value: string }[];
  docs: { kind: Kind; version: number }[];
};
export type Issue = {
  id: string;
  reason: string;
  coordinator: string | null;
  correction?: Kind;
  quote?: { amountMinor: number; currency: "USD"; approvedBy: string };
  declined?: string[];
};
export type State = {
  edition: string;
  side: boolean;
  issue?: Issue;
  answers: Answers;
  changed: string[];
  resolved?: boolean;
  private?: boolean;
  keptRevision?: number;
  delay?: string;
  reviewed?: boolean;
  // A booked or cancelled stay the traveler hasn't checked against this draft.
  stay?: { label: string; address: string | null; filed: boolean };
  // What the last reviewer saw, so later changes can be listed before filing.
  baseline?: Baseline;
};
export type Application = {
  id: string;
  account_id: string;
  trip_id: string;
  version: number;
  destination_code: string;
  state: State;
};
export const validId = (s: string) => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(s);
export const unavailable = () => new Denied("Application unavailable.");
export const stale = () => new Denied("Something changed. Refresh the case and check the current version.");
export async function audit(q: Q, c: Application, actor: Actor | null, action: string, refs: object = {}, at?: string) {
  if ("filing" in refs || "followup" in refs || "route" in refs)
    await watch(q, "visa", c.trip_id, c.id, c.version, {at});
  await q.query(
    `insert into events(actor_id,actor_role,case_id,private_to,action,refs) values ($1,$2,$3,$4,$5,$6)`,
    [
      actor?.accountId ?? null,
      actor ? (actor.staffRole ?? "traveler") : "poros",
      c.id,
      c.account_id,
      action,
      JSON.stringify({ revision: c.version, issue: c.state.issue?.id, edition: c.state.edition, ...refs }),
    ],
  );
}
// Any change to the draft ends an approval that has not been sent. A personal
// step may already be done outside Poros, so only the traveler can end that one.
async function voidUnsent(q: Q, c: Application) {
  const ended = await q.query<{ id: string; revision: number }>(
    `update filings set state='cancelled',reason='The application changed after you approved it.'
     where case_id=$1 and state in ('awaiting_personal','queued') and mode<>'personal' returning id,revision`,
    [c.id],
  );
  for (const f of ended.rows) await audit(q, c, null, "Filing approval ended · application changed", { filing: f.id });
}
// Sent or in progress outside Poros. Blocks a second attempt and any refund.
export async function sentFiling(q: Q, pass: string) {
  return (
    await q.query<{ id: string; case_id: string; state: string }>(
      "select id,case_id,state from filings where pass_id=$1 and sent_at is not null and state<>'not_sent'",
      [pass],
    )
  ).rows[0];
}
export function setBaseline(c: Application, by: Baseline["by"], r: Context) {
  c.state.baseline = {
    by,
    revision: c.version,
    at: new Date().toISOString(),
    rows: r.draft.rows.map(({ label, value }) => ({ label, value })),
    docs: r.current.map((f) => ({ kind: f.kind, version: f.version })),
  };
}
export async function saveCase(q: Q, c: Application, actor: Actor | null, action: string, refs: object = {}) {
  c.version++;
  const next = c.state.issue
    ? "Check your private review"
    : c.state.reviewed
      ? "Review complete · unfiled"
      : "Check your private draft";
  await voidUnsent(q, c);
  await q.query(
    `update cases set form_edition=$2,version=$3,updated_at=now(),next_action=case when exists
     (select 1 from filings where case_id=$1 and state not in ('not_sent','cancelled')) then next_action else $4 end
     where id=$1`,
    [c.id, c.state.edition, c.version, next],
  );
  await q.query("update case_states set state=$2 where case_id=$1", [c.id, JSON.stringify(c.state)]);
  await watch(q, "visa", c.trip_id, c.id, c.version);
  await audit(q, c, actor, action, refs);
}
export async function staffCheck(q: Q, actor: Actor) {
  if (
    !actor.staffRole ||
    actor.level !== 2 ||
    !(await q.query("select 1 where poros_staff($1)", [actor.staffRole])).rows.length
  )
    throw unavailable();
}
export async function lockCase(q: Q, id: string) {
  return (
    await q.query<Application>(
      `select c.id,c.account_id,c.trip_id,c.version,c.destination_code,s.state
    from cases c join case_states s on s.case_id=c.id join accounts a on a.id=c.account_id
    where c.id=$1 and c.fixture='documents' and a.deleted_at is null for update of c`,
      [id],
    )
  ).rows[0];
}
export type Assignment = {
  id: string;
  specialist_id: string;
  name: string;
  due_at: Date;
  late: boolean;
  issue_label: string;
  shared_revision: number | null;
};
export async function assignment(q: Q, id: string): Promise<Assignment | undefined> {
  return (
    await q.query<Assignment>(
      `select s.id,s.specialist_id,a.display_name as name,s.due_at,
    s.due_at<=now() as late,s.issue_label,s.shared_revision from assignments s join accounts a on a.id=s.specialist_id
    where s.case_id=$1 and ended_at is null and s.issue_id is not null`,
      [id],
    )
  ).rows[0];
}
export async function endAssignment(q: Q, id: string, reason: string) {
  await q.query("update assignments set ended_at=now(),end_reason=$2 where case_id=$1 and ended_at is null", [
    id,
    reason,
  ]);
}
export async function withCase<T>(s: Desk, actor: Actor, id: string, fn: (q: Q, c: Application) => Promise<T>) {
  if (!s.cfg.testMode || !validId(id)) throw unavailable();
  return asActor(s.db, actor, async (q) => {
    if (actor.staffRole) await staffCheck(q, actor);
    else if (
      !(await q.query("select 1 from cases where id=$1 and account_id=poros_me() and fixture='documents'", [id]))
        .rows.length
    )
      throw unavailable();
    await elevate(q);
    const ref = (
      await q.query<{ trip_id: string }>("select trip_id from cases where id=$1 and fixture='documents'", [id])
    ).rows[0];
    if (!ref) throw unavailable();
    await lockTripChanges(q, ref.trip_id);
    const c = await lockCase(q, id);
    if (!c) throw unavailable();
    if (actor.staffRole === "coordinator") {
      if (c.state.issue?.coordinator !== actor.accountId) throw unavailable();
    } else if (actor.staffRole === "specialist") {
      const a = await assignment(q, id);
      if (!a || a.late || a.specialist_id !== actor.accountId) throw unavailable();
    } else if (c.account_id !== actor.accountId) throw unavailable();
    return fn(q, c);
  });
}

export async function eligibility(q: Q, s: Desk, trip: string, account: string, side: boolean, edition: string) {
  if (!s.cfg.testMode) return null;
  const order = await currentOrder(q, trip);
  if (order?.status !== "paid") return null;
  const pass = (await allocations(q, order)).find((p) => p.account_id === account);
  if (
    pass?.state !== "active" ||
    !["none", "not_sent"].includes(pass.attempt) ||
    !pass.agreement.permissions.preparation ||
    !pass.agreement.permissions.review
  )
    return null;
  const j = await journeyFor(q, trip);
  const item = (await quote(q, s.cfg, trip, j)).items.find((i) => i.id === account);
  if (
    !item ||
    item.factsHash !== pass.facts_hash ||
    item.agreement.evidence?.id !== pass.agreement.evidence?.id ||
    item.agreement.evidence?.version !== pass.agreement.evidence?.version ||
    replacementFor(s.cfg, pass, item).lost ||
    !fieldMap(item.agreement, edition)
  )
    return null;
  const route = side ? sideVisit(j, item.facts) : { journey: j, facts: item.facts, coverage: item.agreement };
  if (!route) return null;
  const map = fieldMap(route.coverage, edition);
  if (!map) return null;
  const benefit = (
    await q.query<{ reserved_issue: string | null; used: boolean }>(
      "select reserved_issue,consumed_at is not null as used from included_reviews where pass_id=$1 and ended_at is null for update",
      [pass.id],
    )
  ).rows[0];
  if (!benefit) return null;
  const packageAllowed = map.allowPackage && pass.agreement.permissions.filing && route.coverage.permissions.filing;
  const channel = side ? null : (pass.replacement ?? pass.agreement.channel);
  return { ...route, map, pass: pass.id, benefit, packageAllowed, channel };
}
// Caller holds the same trip lock as checkout. Restoring a paused pass must
// never resurrect a prior reviewer's grant or a traveler declaration.
export async function suspendApplications(q: Q, actor: Actor, trip: string) {
  const apps = await q.query<{ id: string }>(
    "select id from cases where fixture='documents' and trip_id=$1 and account_id=$2 order by id",
    [trip, actor.accountId],
  );
  for (const { id } of apps.rows) {
    const c = await lockCase(q, id);
    if (!c) continue;
    await endAssignment(q, id, "pass changed");
    c.state.answers.declaration = false;
    c.state.reviewed = false;
    c.state.private = true;
    await saveCase(q, c, actor, "Trip pass changed · permissions cleared");
  }
}
// Queue, assignment and consent checks do not need document contents.
export async function reviewScope(q: Q, s: Desk, c: Application) {
  const r = await eligibility(q, s, c.trip_id, c.account_id, c.state.side, c.state.edition);
  if (!r || r.journey.to?.code !== c.destination_code)
    throw new Denied("Preparation is paused. Check your trip pass and route.");
  const issue = c.state.issue;
  const available = (
    await q.query<{ id: string; name: string }>(
      `select a.id,a.display_name as name from accounts a join review_scopes r on lower(a.email)=r.email
    where a.staff_role='specialist' and a.deleted_at is null and r.available and r.verified_on<=current_date and current_date<r.review_by
    and r.verified_by<>'' and $1=any(r.jurisdictions) and $2=any(r.categories) order by a.display_name for share of r`,
      [c.destination_code, r.map.category],
    )
  ).rows.filter((a) => !issue?.declined?.includes(a.id));
  const a = await assignment(q, c.id);
  const active = a && !a.late && available.some((p) => p.id === a.specialist_id) ? a : null;
  const fee = r.benefit.used ? 3000 : 0;
  const waiting = !r.benefit.used && !!r.benefit.reserved_issue && r.benefit.reserved_issue !== issue?.id;
  return { ...r, available, assigned: a, active, fee, waiting };
}
export async function loadContext(q: Q, s: Desk, c: Application) {
  const r = await reviewScope(q, s, c);
  const files = await filesFor(q, c.id);
  const current = latest(files, r.map.host);
  const draft = populate(r.map, r.journey, r.facts, await claimsFor(s.store, current), c.state.answers);
  const ready =
    !draft.missing.length && !draft.conflict && !c.state.issue && (!r.map.mandatory || !!c.state.resolved);
  return { ...r, files, current, draft, ready };
}
export type Context = Awaited<ReturnType<typeof loadContext>>;
export async function escalate(q: Q, c: Application, reason: string) {
  if (c.state.issue) return;
  const coord = (
    await q.query<{ id: string }>(
      "select id from accounts where staff_role='coordinator' and deleted_at is null order by id limit 1",
    )
  ).rows[0];
  c.state.issue = { id: randomUUID(), reason, coordinator: coord?.id ?? null };
  c.state.reviewed = false;
  c.state.resolved = false;
  c.state.delay = undefined;
}
export function invalidate(c: Application) {
  c.state.reviewed = false;
  c.state.answers.declaration = false;
  c.state.private = true;
  c.state.resolved = false;
}
export async function checkDraft(q: Q, c: Application, r: Context) {
  if (c.state.issue || c.state.resolved) return;
  if (r.map.mandatory) await escalate(q, c, "Required professional review");
  else if (r.draft.conflict) await escalate(q, c, "Conflicting family names");
}
