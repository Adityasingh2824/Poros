import { field as fieldOf, invalid, type FieldId } from "./form.ts";
import { testEnvironment, type Doc, type Session } from "./fixtures.ts";
import type { Proposal } from "./schema.ts";
import { current } from "./extract.ts";
import {
  reconcile,
  diff,
  travelerMayAnswer,
  type Answer,
  type Draft,
  type Difference,
} from "./reconcile.ts";

export type Actor = "traveler" | "poros" | "coordinator" | "reviewer" | "adapter";
export type Event = { at: string; actor: Actor; action: string };
export type Share = { document: string; version: number; reviewer: string; held?: boolean };
export type Grant = {
  document: string;
  version: number;
  reviewer: string;
  purpose: string;
  at: string;
};
export type ReviewState =
  | "none"
  | "coordinator"
  | "consent"
  | "with-reviewer"
  | "traveler-confirm"
  | "awaiting-replacement"
  | "resolved";
export type Finding = { version: number; outcome: string; note: string; at: string };
export type Run = {
  adapter: "baseline" | "model";
  label: string;
  model?: string;
  latencyMs: number;
  costUsd: number | null;
  errors: string[];
};
export type Case = {
  id: string;
  session: Session["id"];
  traveler: string;
  docs: Doc[];
  used: number;
  proposal: Proposal | null;
  run?: Run;
  answers: Partial<Record<FieldId, Answer>>;
  confirmed: string[];
  draft?: Draft;
  revisions: { n: number; reason: string; draft: Draft }[];
  review: {
    state: ReviewState;
    issue?: string;
    reviewer?: string;
    reviewerName?: string;
    findings: Finding[];
  };
  pending: Share[];
  grants: Grant[];
  events: Event[];
  finalReview: boolean;
};
export type Status =
  | "not-started"
  | "needs-answers"
  | "with-coordinator"
  | "awaiting-consent"
  | "with-reviewer"
  | "awaiting-replacement"
  | "ready"
  | "final-review";
export const statusLabel: Record<Status, string> = {
  "not-started": "Not started",
  "needs-answers": "Needs your answers",
  "with-coordinator": "Paused — with your coordinator",
  "awaiting-consent": "Waiting for your permission to share",
  "with-reviewer": "With your specialist",
  "awaiting-replacement": "Waiting for a corrected document",
  ready: "Ready for your final review",
  "final-review": "Final review — stops here in this test",
};
const { reviewer: staff } = testEnvironment;
export const filingEnabled = false;

export function openCase(s: Session, at: string): Case {
  return {
    id: s.caseId,
    session: s.id,
    traveler: s.traveler,
    docs: s.docs,
    used: 0,
    proposal: null,
    answers: {},
    confirmed: [],
    revisions: [],
    review: { state: "none", findings: [] },
    pending: [],
    grants: [],
    events: [{ at, actor: "poros", action: "Opened a test case with supplied fictional files" }],
    finalReview: false,
  };
}
// Only these functions change a case. Each returns a new object.
function log(c: Case, at: string, actor: Actor, action: string): Case {
  return { ...c, events: [...c.events, { at, actor, action }] };
}
function recompute(c: Case): Case {
  return {
    ...c,
    draft: reconcile({
      docs: c.docs,
      proposal: c.proposal,
      answers: c.answers,
      confirmed: c.confirmed,
    }),
  };
}
const fmt = (d: Doc) => d.title + " v" + d.version;
export function latest(c: Case, kind: Doc["kind"]) {
  return current(c.docs).find((d) => d.kind === kind);
}

export function applyRun(
  c: Case,
  proposal: Proposal | null,
  run: Run,
  reason: string,
  at: string,
): Case {
  let next = recompute({ ...c, proposal, run });
  const draft = next.draft!;
  next = {
    ...next,
    revisions: [...c.revisions, { n: c.revisions.length + 1, reason, draft }],
  };
  next = log(
    next,
    at,
    "adapter",
    proposal
      ? run.label + " proposed answers. Poros checked each one against its source."
      : run.label + " failed validation. Nothing was filled.",
  );
  const conflict = draft.issues.find((i) => i.kind === "conflict");
  if (conflict && next.review.state === "none") {
    next = {
      ...next,
      review: { ...next.review, state: "coordinator", issue: conflict.id },
    };
    next = log(next, at, "poros", "Paused this application and sent the mismatch to a coordinator");
  }
  if (!proposal && next.review.state === "none") {
    next = { ...next, review: { ...next.review, state: "coordinator", issue: "adapter" } };
    next = log(next, at, "poros", "Created a coordinator task because the draft failed safely");
  }
  // A new document version during a review needs fresh permission.
  if (next.review.reviewer && reason.startsWith("Replacement")) {
    const inv = latest(next, "invitation")!;
    next = {
      ...next,
      pending: [{ document: inv.id, version: inv.version, reviewer: next.review.reviewer }],
      review: { ...next.review, state: "consent" },
    };
  }
  return next;
}
export function answer(
  c: Case,
  id: FieldId,
  value: string,
  via: Answer["via"],
  at: string,
): Case {
  if (!c.draft || (id === "declaration" && status(c) !== "ready" && status(c) !== "final-review"))
    return c;
  const f = fieldOf(id);
  const v = value.trim();
  if (travelerMayAnswer(id) && v && invalid(f.rule, v)) return c;
  const answers = { ...c.answers };
  if (v) answers[id] = { value: v, via, at };
  else delete answers[id];
  const action = (v ? "Answered “" : "Cleared “") + f.label + "”" +
    (via === "conversation" ? " in the guided conversation" : "");
  return log(recompute({ ...c, answers }), at, "traveler", action);
}
export function confirmChange(c: Case, issueId: string, at: string): Case {
  const issue = c.draft?.issues.find((i) => i.id === issueId && i.kind === "changed");
  if (!issue) return c;
  let next = recompute({ ...c, confirmed: [...c.confirmed, issueId] });
  next = log(next, at, "traveler", "Confirmed the new host address");
  if (next.review.state === "traveler-confirm")
    next = { ...next, review: { ...next.review, state: "with-reviewer" } };
  return next;
}
export function requestReplacement(c: Case, issueId: string, at: string): Case {
  const issue = c.draft?.issues.find((i) => i.id === issueId && i.kind === "changed");
  if (!issue || !c.review.reviewer) return c;
  return log(
    { ...c, review: { ...c.review, state: "awaiting-replacement" } },
    at,
    "traveler",
    "Said the new host address is wrong and asked the host for a corrected invitation",
  );
}

const nameOf = (c: Case) => c.review.reviewerName ?? staff.name;
// Coordinator assigns a named reviewer and prepares sharing requests. Without a
// name only the simulated specialist is accepted; the server passes a checked
// specialist account and name.
export function assignReviewer(c: Case, reviewer: string, at: string, name?: string): Case {
  if (c.review.state !== "coordinator" || (!name && reviewer !== staff.id)) return c;
  const issue = c.draft?.issues.find((i) => i.id === c.review.issue);
  const docs = (issue?.values ?? []).flatMap((v) =>
    v.evidence.kind === "document" ? [[v.evidence.document, v.evidence.version] as const] : [],
  );
  const pending = docs.map(([document, version]) => ({ document, version, reviewer }));
  return log(
    { ...c, pending, review: { ...c.review, state: "consent", reviewer, reviewerName: name ?? staff.name } },
    at,
    "coordinator",
    "Assigned " + (name ?? staff.name) + " to review the mismatch and asked permission to share " +
      pending.length + " document versions",
  );
}
// Permission is for one exact version and one named reviewer.
export function approveShare(
  c: Case,
  document: string,
  version: number,
  at: string,
): Case {
  const share = c.pending.find((s) => s.document === document && s.version === version);
  if (!share || share.reviewer !== c.review.reviewer) return c;
  const doc = c.docs.find((d) => d.id === document && d.version === version)!;
  const pending = c.pending.filter((s) => s !== share);
  const grants = c.grants.some(
    (g) => g.document === document && g.version === version && g.reviewer === share.reviewer,
  )
    ? c.grants
    : [
        ...c.grants,
        { document, version, reviewer: share.reviewer, purpose: "Resolve " + c.review.issue, at },
      ];
  const state = pending.length ? c.review.state : "with-reviewer";
  return log(
    { ...c, pending, grants, review: { ...c.review, state } },
    at,
    "traveler",
    "Approved sharing " + fmt(doc) + " with " + nameOf(c),
  );
}
export function keepPrivate(c: Case, document: string, version: number, at: string): Case {
  const share = c.pending.find((s) => s.document === document && s.version === version);
  if (!share || share.held) return c;
  const doc = c.docs.find((d) => d.id === document && d.version === version)!;
  return log(
    {
      ...c,
      pending: c.pending.map((s) => (s === share ? { ...s, held: true } : s)),
    },
    at,
    "traveler",
    "Kept " + fmt(doc) + " private. The specialist is waiting for permission.",
  );
}
// A new reviewer starts with no access. Earlier approvals stay with the former
// reviewer's history and release nothing to the new one.
export function reassignReviewer(c: Case, reviewer: string, name: string, at: string): Case {
  if (!c.review.reviewer || c.review.reviewer === reviewer || c.review.state === "resolved") return c;
  const shared = [...new Set(c.grants.map((g) => g.document))];
  const pending = current(c.docs)
    .filter((d) => shared.includes(d.id))
    .map((d) => ({ document: d.id, version: d.version, reviewer }));
  return log(
    {
      ...c,
      pending,
      review: { ...c.review, state: "consent", reviewer, reviewerName: name },
    },
    at,
    "coordinator",
    "Reassigned the review from " + nameOf(c) + " to " + name +
      ". The former reviewer lost access. Sharing needs fresh permission.",
  );
}
// What the reviewer can open: exact approved versions while still assigned.
export function reviewerFiles(c: Case, reviewer: string) {
  if (c.review.reviewer !== reviewer) return [];
  return c.docs.filter((d) =>
    c.grants.some((g) => g.document === d.id && g.version === d.version && g.reviewer === reviewer),
  );
}
// Simulated specialist review. The finding is checked against the latest draft:
// a reviewer cannot clear an issue the evidence still shows.
export function reviewerFinding(c: Case, reviewer: string, version: number, at: string): Case {
  const inv = latest(c, "invitation");
  if (
    c.review.state !== "with-reviewer" ||
    c.review.reviewer !== reviewer ||
    !inv ||
    version !== inv.version ||
    !reviewerFiles(c, reviewer).some((d) => d.id === inv.id && d.version === version)
  )
    return log(c, at, "reviewer", "Ignored a finding for a version that is not current or not shared");
  const issues = c.draft?.issues ?? [];
  const conflict = issues.some((i) => i.id === c.review.issue);
  const changed = issues.find((i) => i.kind === "changed");
  const [state, outcome, note]: [ReviewState, string, string] = conflict
    ? ["awaiting-replacement", "needs-replacement", "The names still differ. Please upload a corrected invitation."]
    : changed
      ? ["traveler-confirm", "needs-confirmation", "The surname now matches. The host address changed. Please confirm it."]
      : ["resolved", "resolved", "Surname mismatch resolved on invitation v" + version + "."];
  return log(
    {
      ...c,
      review: { ...c.review, state, findings: [...c.review.findings, { version, outcome, note, at }] },
    },
    at,
    "reviewer",
    nameOf(c) + ": " + note,
  );
}
export function nextFile(c: Case, s: Session) {
  return c.review.state === "awaiting-replacement" ? s.replacements[c.used] : undefined;
}
export function addReplacement(c: Case, s: Session, at: string): Case {
  const file = nextFile(c, s);
  if (!file) return c;
  return log(
    { ...c, docs: [...c.docs, file], used: c.used + 1 },
    at,
    "traveler",
    "Uploaded supplied test file " + fmt(file) + ". It stays private until you approve sharing.",
  );
}
export function startFinalReview(c: Case, at: string): Case {
  if (status(c) !== "ready") return c;
  return log({ ...c, finalReview: true }, at, "traveler", "Opened final review. Filing is off in this test.");
}

export function status(c: Case): Status {
  if (!c.draft) return "not-started";
  const r = c.review.state;
  if (r === "coordinator") return "with-coordinator";
  if (r === "consent") return "awaiting-consent";
  if (r === "with-reviewer") return "with-reviewer";
  if (r === "awaiting-replacement") return "awaiting-replacement";
  const open = c.draft.issues.filter((i) => i.blocking);
  if (open.length || r === "traveler-confirm") return "needs-answers";
  return c.finalReview ? "final-review" : "ready";
}
export type Next = { who: Actor; label: string };
export function nextAction(c: Case): Next {
  const s = status(c);
  const issues = c.draft?.issues.filter((i) => i.blocking) ?? [];
  switch (s) {
    case "not-started":
      return { who: "traveler", label: "Prepare my draft from the supplied files" };
    case "with-coordinator":
      return { who: "coordinator", label: "Your coordinator assigns a specialist to the mismatch" };
    case "awaiting-consent":
      return {
        who: "traveler",
        label:
          "Approve or keep private " + c.pending.length +
          (c.pending.length === 1 ? " document version" : " document versions"),
      };
    case "with-reviewer":
      return {
        who: "reviewer",
        label: (c.review.reviewerName ?? staff.name).split(" ")[0] + " reviews the shared versions",
      };
    case "awaiting-replacement":
      return { who: "traveler", label: "Upload a corrected invitation" };
    case "needs-answers": {
      const n = issues.length;
      return {
        who: "traveler",
        label: "Resolve " + n + (n === 1 ? " open question" : " open questions"),
      };
    }
    case "ready":
      return { who: "traveler", label: "Start my final review" };
    case "final-review":
      return { who: "traveler", label: "Confirm your answers. Filing is off in this test." };
  }
}
export function lastChanges(c: Case): Difference[] {
  const [a, b] = c.revisions.slice(-2);
  return b ? diff(a.draft, b.draft) : [];
}
