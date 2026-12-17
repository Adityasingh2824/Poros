import {
  form,
  field as fieldOf,
  invalid,
  crossCheck,
  labelsFor,
  type FieldId,
} from "./form.ts";
import type { Doc, IssueKind } from "./fixtures.ts";
import type { Cite, Proposal } from "./schema.ts";
import { current, find, fold, lineAt, parse, crossRefs } from "./extract.ts";

export type Evidence =
  | {
      kind: "document";
      document: string;
      version: number;
      page: number;
      line: number;
      quote: string;
      title: string;
      docKind: Doc["kind"];
    }
  | { kind: "traveler"; via: "form" | "conversation"; at: string };
export type Entry = {
  field: FieldId;
  value: string;
  evidence: Evidence | null;
};
export type Kind = IssueKind | "declaration" | "override";
export type Issue = {
  id: string;
  field: FieldId;
  kind: Kind;
  blocking: boolean;
  message: string;
  action: "answer" | "upload" | "confirm" | "review";
  values?: { value: string; evidence: Evidence }[];
};
export type Rejection = { field: FieldId; value: string | null; reason: string };
export type Answer = { value: string; via: "form" | "conversation"; at: string };
export type Draft = {
  entries: Record<FieldId, Entry>;
  issues: Issue[];
  rejected: Rejection[];
  blocking: number;
};
export type Inputs = {
  docs: Doc[];
  proposal: Proposal | null;
  answers?: Partial<Record<FieldId, Answer>>;
  confirmed?: string[];
};

function evidence(doc: Doc, c: Cite): Evidence {
  return {
    kind: "document",
    document: doc.id,
    version: doc.version,
    page: c.page,
    line: c.line,
    quote: lineAt(doc, c.page, c.line) ?? "",
    title: doc.title,
    docKind: doc.kind,
  };
}
export function cite(e: Evidence) {
  return e.kind === "document"
    ? e.title + " v" + e.version + ", page " + e.page + ", line " + e.line
    : e.via === "conversation"
      ? "Your answer in the guided conversation"
      : "Your answer in this form";
}
// Planner facts and declarations may come from the traveler. Document facts may not.
export function travelerMayAnswer(id: FieldId) {
  const f = fieldOf(id);
  return f.sources.includes("planner") || f.sources.includes("traveler");
}
const plannerField = (id: FieldId) => fieldOf(id).sources.includes("planner");

// Turns a proposal into a draft. The proposal is a suggestion: every value is
// checked against the cited line before it can appear on the form.
export function reconcile({ docs, proposal, answers = {}, confirmed = [] }: Inputs): Draft {
  const live = current(docs);
  const rejected: Rejection[] = [];
  const issues: Issue[] = [];
  const accepted = new Map<FieldId, Entry>();
  const add = (i: Issue) => {
    if (!issues.some((x) => x.id === i.id)) issues.push(i);
  };
  const seen = new Set<FieldId>();
  for (const p of proposal?.fields ?? []) {
    if (seen.has(p.field)) {
      rejected.push({ field: p.field, value: p.value, reason: "Duplicate answer" });
      continue;
    }
    seen.add(p.field);
    const f = fieldOf(p.field);
    const no = (reason: string) => rejected.push({ field: p.field, value: p.value, reason });
    if (f.travelerOnly) {
      if (p.value !== null) no("Only the traveler can answer this question");
      continue;
    }
    if (p.value === null) continue;
    if (!p.source) {
      no("No source cited");
      continue;
    }
    const doc = live.find(
      (d) => d.id === p.source!.document && d.version === p.source!.version,
    );
    if (!doc) {
      no(
        docs.some((d) => d.id === p.source!.document)
          ? "Cites an earlier or unknown version"
          : "Cites a document this case does not hold",
      );
      continue;
    }
    if (!f.sources.includes(doc.kind)) {
      no("This document type cannot answer this field");
      continue;
    }
    const row = parse(lineAt(doc, p.source.page, p.source.line));
    if (!row || !labelsFor(f).includes(row.label)) {
      no("The cited line does not state this field");
      continue;
    }
    if (row.value.toLowerCase() !== p.value.trim().toLowerCase()) {
      no("The value differs from the cited line");
      continue;
    }
    const bad = invalid(f.rule, row.value);
    if (bad) {
      no(bad);
      continue;
    }
    // Keep the document's own spelling, accents and capitals.
    accepted.set(p.field, {
      field: p.field,
      value: row.value,
      evidence: evidence(doc, p.source),
    });
  }

  // Application checks run on the evidence itself, whatever the adapter said.
  const docValue = (label: string | string[], kind: Doc["kind"]) =>
    live
      .filter((d) => d.kind === kind)
      .map((d) => {
        const hit = find(d, label);
        return hit && { doc: d, hit };
      })
      .find(Boolean);
  for (const ref of crossRefs) {
    const own = docValue(labelsFor(fieldOf(ref.field)), "identity");
    const theirs = docValue(ref.label, "invitation");
    if (!own || !theirs || own.hit.value.includes("?")) continue;
    if (fold(own.hit.value) === fold(theirs.hit.value)) continue;
    accepted.delete(ref.field);
    add({
      id: "conflict:" + ref.field,
      field: ref.field,
      kind: "conflict",
      blocking: true,
      action: "review",
      message:
        "Your " + fieldOf(ref.field).label.toLowerCase() +
        " differs between your identity record and the invitation.",
      values: [
        { value: own.hit.value, evidence: evidence(own.doc, own.hit) },
        { value: theirs.hit.value, evidence: evidence(theirs.doc, theirs.hit) },
      ],
    });
  }
  for (const c of proposal?.conflicts ?? []) {
    const values = c.values.flatMap((v) => {
      const doc = live.find(
        (d) => d.id === v.source.document && d.version === v.source.version,
      );
      const row = doc && parse(lineAt(doc, v.source.page, v.source.line));
      return doc && row && row.value.toLowerCase() === v.value.trim().toLowerCase()
        ? [{ value: row.value, evidence: evidence(doc, v.source) }]
        : [];
    });
    if (new Set(values.map((v) => fold(v.value))).size < 2) {
      rejected.push({ field: c.field, value: null, reason: "Conflict not supported by the cited lines" });
      continue;
    }
    accepted.delete(c.field);
    add({
      id: "conflict:" + c.field,
      field: c.field,
      kind: "conflict",
      blocking: true,
      action: "review",
      message: "Two documents disagree about this answer.",
      values,
    });
  }
  // A replacement invitation that moves the host must be confirmed.
  for (const inv of live.filter((d) => d.kind === "invitation" && d.version > 1)) {
    const before = docs.find((d) => d.id === inv.id && d.version === inv.version - 1);
    const a = before && find(before, "Host address");
    const b = find(inv, "Host address");
    if (!a || !b || fold(a.value) === fold(b.value)) continue;
    const id = "changed:hostAddress:" + inv.id + "#" + inv.version;
    if (confirmed.includes(id)) continue;
    add({
      id,
      field: "hostAddress",
      kind: "changed",
      blocking: true,
      action: "confirm",
      message: "The host address changed in invitation version " + inv.version + ".",
      values: [
        { value: a.value, evidence: evidence(before!, a) },
        { value: b.value, evidence: evidence(inv, b) },
      ],
    });
  }

  const entries = {} as Record<FieldId, Entry>;
  for (const f of form.fields) {
    const answer = answers[f.id];
    const conflict = issues.some((i) => i.field === f.id && i.kind === "conflict");
    let entry: Entry = accepted.get(f.id) ?? { field: f.id, value: "", evidence: null };
    if (answer && !conflict && travelerMayAnswer(f.id) && !invalid(f.rule, answer.value))
      entry = {
        field: f.id,
        value: answer.value.trim(),
        evidence: { kind: "traveler", via: answer.via, at: answer.at },
      };
    else if (answer && !travelerMayAnswer(f.id) && entry.value !== answer.value.trim())
      add({
        id: "override:" + f.id,
        field: f.id,
        kind: "override",
        blocking: true,
        action: "upload",
        message:
          "You entered “" + answer.value.trim() +
          "”. This answer must come from a document. Upload one that shows it or undo your edit.",
      });
    entries[f.id] = entry;
    if (entry.value || conflict || f.id === "declaration") continue;
    if (f.travelerOnly) {
      add({
        id: "declaration:" + f.id,
        field: f.id,
        kind: "declaration",
        blocking: true,
        action: "answer",
        message: "Only you can answer this. Poros will not answer it for you.",
      });
      continue;
    }
    const allowed = live.filter((d) => f.sources.includes(d.kind));
    const unreadable = allowed
      .map((d) => find(d, labelsFor(f)))
      .find((h) => h && (h.value.includes("?") || invalid(f.rule, h.value)));
    if (unreadable) {
      add({
        id: "unclear:" + f.id,
        field: f.id,
        kind: "unclear",
        blocking: true,
        action: "upload",
        message: "We couldn’t read this clearly. Please upload a clearer copy.",
      });
      continue;
    }
    if (f.required)
      add({
        id: "missing:" + f.id,
        field: f.id,
        kind: "missing",
        blocking: true,
        action: plannerField(f.id) ? "answer" : "upload",
        message: plannerField(f.id)
          ? "We don’t have this yet. Answer below or in the guided conversation."
          : "No supplied document shows this yet.",
      });
  }
  const values = Object.fromEntries(
    Object.values(entries).map((e) => [e.field, e.value]),
  );
  for (const c of crossCheck(values))
    add({
      id: "invalid:" + c.field,
      field: c.field,
      kind: "invalid",
      blocking: true,
      action: "review",
      message: c.message,
    });
  return {
    entries,
    issues,
    rejected,
    blocking: issues.filter((i) => i.blocking).length,
  };
}
export function filled(d: Draft) {
  return Object.values(d.entries).filter((e) => e.value);
}
export type Difference = { field: FieldId; before: string; after: string };
export function diff(before: Draft | undefined, after: Draft): Difference[] {
  if (!before) return [];
  return form.fields
    .map((f) => ({
      field: f.id,
      before: before.entries[f.id]?.value ?? "",
      after: after.entries[f.id]?.value ?? "",
    }))
    .filter((d) => d.before !== d.after);
}
