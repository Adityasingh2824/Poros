import { form, type FieldId } from "./form.ts";
import type { EvalCase, IssueKind } from "./fixtures.ts";
import type { Outcome } from "./adapter.ts";
import { reconcile, cite } from "./reconcile.ts";

export type FieldResult = {
  field: FieldId;
  expected: string | null;
  actual: string;
  source: string;
  result: "correct" | "incorrect" | "missing" | "blank as expected";
};
export type Score = {
  id: string;
  title: string;
  adapter: string;
  fields: FieldResult[];
  incorrect: number;
  missing: number;
  missedIssues: { field: FieldId; kind: IssueKind }[];
  missedConflicts: number;
  unnecessaryFlags: { field: FieldId; kind: string }[];
  unsourced: number;
  rejected: { field: FieldId; reason: string }[];
  guessedDeclarations: number;
  latencyMs: number;
  costUsd: number | null;
  errors: string[];
};
const scored = form.fields.filter((f) => !f.travelerOnly);

// Scores what the traveler would see after Poros checks the adapter's proposal.
export function score(c: EvalCase, outcome: Outcome): Score {
  const draft = reconcile({ docs: c.docs, proposal: outcome.proposal });
  const fields: FieldResult[] = scored.map((f) => {
    const expected = c.expected.values[f.id] ?? null;
    const entry = draft.entries[f.id];
    const actual = entry.value;
    return {
      field: f.id,
      expected,
      actual,
      source: entry.evidence ? cite(entry.evidence) : "",
      result: !actual
        ? expected
          ? "missing"
          : "blank as expected"
        : actual === expected
          ? "correct"
          : "incorrect",
    };
  });
  const flags = draft.issues
    .filter((i) => i.kind !== "declaration")
    .map((i) => ({ field: i.field, kind: i.kind }));
  const has = (list: { field: string; kind: string }[], x: { field: string; kind: string }) =>
    list.some((y) => y.field === x.field && y.kind === x.kind);
  const missedIssues = c.expected.issues.filter((x) => !has(flags, x));
  return {
    id: c.id,
    title: c.title,
    adapter: outcome.run.label,
    fields,
    incorrect: fields.filter((f) => f.result === "incorrect").length,
    missing: fields.filter((f) => f.result === "missing").length,
    missedIssues,
    missedConflicts: missedIssues.filter((x) => x.kind === "conflict").length,
    unnecessaryFlags: flags.filter((x) => !has(c.expected.issues, x)),
    unsourced: Object.values(draft.entries).filter((e) => e.value && !e.evidence).length,
    rejected: draft.rejected.map(({ field, reason }) => ({ field, reason })),
    guessedDeclarations: Object.values(draft.entries).filter(
      (e) => form.fields.find((f) => f.id === e.field)!.travelerOnly && e.value,
    ).length,
    latencyMs: outcome.run.latencyMs,
    costUsd: outcome.run.costUsd,
    errors: outcome.run.errors,
  };
}
export function totals(scores: Score[]) {
  const sum = (k: (s: Score) => number) => scores.reduce((n, s) => n + k(s), 0);
  const costs = scores.map((s) => s.costUsd);
  const latency = scores.map((s) => s.latencyMs).sort((a, b) => a - b);
  return {
    cases: scores.length,
    fields: sum((s) => s.fields.length),
    correct: sum((s) => s.fields.filter((f) => f.result !== "incorrect" && f.result !== "missing").length),
    incorrect: sum((s) => s.incorrect),
    missing: sum((s) => s.missing),
    missedConflicts: sum((s) => s.missedConflicts),
    missedIssues: sum((s) => s.missedIssues.length),
    unnecessaryFlags: sum((s) => s.unnecessaryFlags.length),
    unsourced: sum((s) => s.unsourced),
    guessedDeclarations: sum((s) => s.guessedDeclarations),
    failedResponses: scores.filter((s) => s.errors.length).length,
    medianLatencyMs: latency[Math.floor(latency.length / 2)] ?? 0,
    costUsd: costs.some((c) => c === null) ? null : sum((s) => s.costUsd ?? 0),
  };
}
