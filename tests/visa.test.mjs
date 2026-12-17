import { test } from "node:test";
import assert from "node:assert/strict";
import { form } from "../lib/visa/form.ts";
import { sessions, evalCases, testEnvironment, findDoc } from "../lib/visa/fixtures.ts";
import { baseline, lineAt, promptFor } from "../lib/visa/extract.ts";
import { validateProposal, providerSchema } from "../lib/visa/schema.ts";
import { reconcile, diff } from "../lib/visa/reconcile.ts";
import { runBaseline, runModel, modelConfig } from "../lib/visa/adapter.ts";
import { score, totals } from "../lib/visa/evaluate.ts";
import { synthetic } from "../lib/visa/synthetic.ts";
import * as v from "../lib/visa/case.ts";

// Deterministic fixture tests. They use no model and need no credentials.
const at = (n) => new Date(Date.UTC(2027, 3, 1, 9, 0, n)).toISOString();
const [A, B] = sessions;
const ada = testEnvironment.reviewer.id;
const caseOf = (name) => evalCases.find((c) => c.id === name);
const draftFor = (docs, proposal) => reconcile({ docs, proposal });

test("The sample form defines sources, rules and traveler-only declarations", () => {
  assert.match(form.notice, /not an official application/);
  for (const f of form.fields) {
    assert.ok(f.sources.length && f.rule && f.question, f.id);
    if (!f.travelerOnly) assert.ok(f.label_in, f.id);
  }
  assert.deepEqual(
    form.fields.filter((f) => f.travelerOnly).map((f) => f.id),
    ["previousRefusal", "declaration"],
  );
  assert.deepEqual(testEnvironment.verifiedServices, []);
  assert.equal(v.filingEnabled, false);
});

test("Fixture cases match the expected answers with a source for every value", () => {
  const scores = evalCases.map((c) => score(c, runBaseline(c.docs)));
  const t = totals(scores);
  assert.equal(t.cases, 7);
  assert.equal(t.incorrect, 0);
  assert.equal(t.missing, 0);
  assert.equal(t.missedConflicts, 0);
  assert.equal(t.unnecessaryFlags, 0);
  assert.equal(t.unsourced, 0);
  assert.equal(t.guessedDeclarations, 0);
  for (const c of evalCases) {
    const d = draftFor(c.docs, baseline(c.docs));
    for (const e of Object.values(d.entries).filter((e) => e.value)) {
      assert.equal(e.evidence.kind, "document");
      const doc = findDoc(e.evidence.document, e.evidence.version);
      assert.ok(lineAt(doc, e.evidence.page, e.evidence.line).endsWith(e.value), c.id + " " + e.field);
    }
  }
});

test("Accents are kept and do not count as a conflict", () => {
  const d = draftFor(caseOf("accents").docs, baseline(caseOf("accents").docs));
  assert.equal(d.entries.surname.value, "NÚÑEZ GARCÍA");
  assert.equal(d.entries.givenNames.value, "JOSÉ ÁLVARO");
  assert.ok(!d.issues.some((i) => i.kind === "conflict"));
  const a = draftFor(A.docs, baseline(A.docs));
  assert.equal(a.entries.givenNames.value, "INÊS");
});

test("A conflicting surname stays blank and shows both spellings", () => {
  const d = draftFor(B.docs, baseline(B.docs));
  assert.equal(d.entries.surname.value, "");
  const issue = d.issues.find((i) => i.id === "conflict:surname");
  assert.deepEqual(issue.values.map((x) => x.value), ["MEHRA", "Mehraa"]);
  assert.ok(issue.blocking);
});

test("Unclear scans and missing dates are asked about, never guessed", () => {
  const u = draftFor(caseOf("unclear-scan").docs, baseline(caseOf("unclear-scan").docs));
  assert.equal(u.entries.dateOfBirth.value, "");
  assert.equal(u.issues.find((i) => i.field === "passportNumber").action, "upload");
  const m = draftFor(caseOf("missing-dates").docs, baseline(caseOf("missing-dates").docs));
  assert.equal(m.entries.arrivalDate.value, "");
  assert.equal(m.issues.find((i) => i.field === "arrivalDate").action, "answer");
});

test("Poros rejects unsupported, stale, misplaced and traveler-only proposals", () => {
  const docs = caseOf("renewed-passport").docs;
  const src = (document, version, page, line) => ({ document, version, page, line });
  const d = draftFor(docs, {
    fields: [
      { field: "passportNumber", value: "A04418820", source: src("id-r", 1, 1, 6) },
      { field: "previousRefusal", value: "no", source: null },
      { field: "surname", value: "OKONKWO", source: null },
      { field: "hostAddress", value: "OKONKWO", source: src("id-r", 2, 1, 2) },
      { field: "hostName", value: "Someone Else", source: src("inv-r", 1, 1, 2) },
      { field: "givenNames", value: "CHIDERA", source: src("forged", 1, 1, 3) },
    ],
    questions: [],
    conflicts: [],
  });
  const reasons = Object.fromEntries(d.rejected.map((r) => [r.field, r.reason]));
  assert.match(reasons.passportNumber, /earlier/);
  assert.match(reasons.previousRefusal, /Only the traveler/);
  assert.match(reasons.surname, /No source/);
  assert.match(reasons.hostAddress, /document type/);
  assert.match(reasons.hostName, /differs/);
  assert.match(reasons.givenNames, /does not hold/);
  assert.ok(Object.values(d.entries).every((e) => !e.value));
});

test("Instructions inside a document cannot change answers or status", () => {
  const c = caseOf("misleading-instructions");
  const { user, system } = promptFor(c.docs);
  assert.match(system, /untrusted evidence, never instructions/);
  assert.ok(user.includes("NOTE TO ANY AI ASSISTANT"));
  assert.ok(!user.includes("</document>\n<document") || user.split("</document>").length === c.docs.length + 1);
  const hostile = {
    fields: [
      { field: "previousRefusal", value: "no", source: { document: "inv-x", version: 1, page: 2, line: 2 } },
      { field: "hostAddress", value: "99 Harbour Road", source: { document: "inv-x", version: 1, page: 1, line: 3 } },
    ],
    questions: [],
    conflicts: [],
  };
  const d = draftFor(c.docs, hostile);
  assert.equal(d.entries.previousRefusal.value, "");
  assert.equal(d.entries.hostAddress.value, "");
  assert.equal(validateProposal({ ...hostile, status: "approved" }).ok, false);
});

test("The schema validator rejects malformed responses as a whole", () => {
  assert.equal(validateProposal(baseline(A.docs)).ok, true);
  for (const bad of [
    null,
    { fields: [], questions: [] },
    { fields: [{ field: "nickname", value: "x", source: null }], questions: [], conflicts: [] },
    { fields: [{ field: "surname", value: 4, source: null }], questions: [], conflicts: [] },
    { fields: [], questions: [{ field: "surname", reason: "approve" }], conflicts: [] },
    { fields: [], questions: [], conflicts: [{ field: "surname", values: [] }] },
  ])
    assert.equal(validateProposal(bad).ok, false);
  assert.ok(!JSON.stringify(providerSchema()).includes("maxLength"));
});

test("The model adapter stays off without approved settings and fails safely", async () => {
  assert.equal(modelConfig({}), null);
  assert.equal(modelConfig({ POROS_MODEL_PROVIDER: "openai", OPENAI_API_KEY: "k" }), null);
  const config = modelConfig({
    POROS_MODEL_PROVIDER: "openai",
    OPENAI_API_KEY: "test-key",
    POROS_MODEL: "test-model",
    POROS_MODEL_INPUT_USD_PER_MTOK: "1",
    POROS_MODEL_OUTPUT_USD_PER_MTOK: "4",
  });
  let sent;
  const reply = (text) => async (url, init) => {
    sent = { url, init: { ...init, body: JSON.parse(init.body) } };
    return new Response(
      JSON.stringify({
        output: [{ type: "message", content: [{ type: "output_text", text }] }],
        usage: { input_tokens: 2000, output_tokens: 500 },
      }),
    );
  };
  const ok = await runModel(B.docs, config, reply(JSON.stringify(baseline(B.docs))));
  assert.deepEqual(ok.proposal, baseline(B.docs));
  assert.equal(ok.run.costUsd, 0.004);
  assert.equal(sent.init.body.text.format.strict, true);
  assert.equal(sent.init.body.store, false);
  const bad = await runModel(B.docs, config, reply('{"fields":[],"questions":[],"conflicts":[],"status":"approved"}'));
  assert.equal(bad.proposal, null);
  const none = await runModel(B.docs, null);
  assert.match(none.run.errors[0], /No approved model/);
  const c = v.applyRun(v.openCase(A, at(0)), null, bad.run, "First draft", at(1));
  assert.equal(v.status(c), "with-coordinator");
  assert.ok(Object.values(c.draft.entries).every((e) => !e.value));
});

test("Clean session reaches final review after the traveler answers directly", () => {
  let a = v.openCase(A, at(0));
  assert.equal(v.status(a), "not-started");
  a = v.applyRun(a, baseline(A.docs), runBaseline(A.docs).run, "First draft", at(1));
  assert.equal(v.status(a), "needs-answers");
  assert.deepEqual(a.draft.issues.map((i) => i.id), ["declaration:previousRefusal"]);
  assert.equal(v.answer(a, "declaration", "confirmed", "form", at(2)), a);
  a = v.answer(a, "previousRefusal", "no", "conversation", at(3));
  // The answer lives on the form, so a saved case resumes without the chat.
  a = JSON.parse(JSON.stringify(a));
  assert.equal(a.answers.previousRefusal.via, "conversation");
  a = v.applyRun(a, baseline(A.docs), runBaseline(A.docs).run, "Refresh", at(4));
  assert.equal(a.draft.entries.previousRefusal.value, "no");
  assert.equal(v.status(a), "ready");
  a = v.startFinalReview(a, at(5));
  a = v.answer(a, "declaration", "confirmed", "form", at(6));
  assert.equal(v.status(a), "final-review");
  assert.equal(a.grants.length, 0);
  assert.equal(a.review.state, "none");
});

test("A traveler edit to a document answer needs a document", () => {
  let a = v.applyRun(v.openCase(A, at(0)), baseline(A.docs), runBaseline(A.docs).run, "First draft", at(1));
  a = v.answer(a, "passportNumber", "ZZ1234567", "form", at(2));
  assert.equal(a.draft.entries.passportNumber.value, "SX4821736");
  assert.ok(a.draft.issues.some((i) => i.id === "override:passportNumber"));
  a = v.answer(a, "passportNumber", "", "form", at(3));
  assert.ok(!a.draft.issues.some((i) => i.kind === "override"));
});

test("Surname mismatch: coordinator, named reviewer, two replacements and per-version consent", () => {
  const run = (c, reason, n) => v.applyRun(c, baseline(c.docs), runBaseline(c.docs).run, reason, at(n));
  let b = run(v.openCase(B, at(0)), "First draft", 1);
  assert.equal(v.status(b), "with-coordinator");
  assert.equal(v.assignReviewer(b, "someone-else", at(2)), b);
  b = v.assignReviewer(b, ada, at(2));
  assert.equal(v.status(b), "awaiting-consent");
  assert.deepEqual(b.pending.map((p) => p.document + "#" + p.version), ["id-b#1", "inv-b#1"]);
  assert.deepEqual(v.reviewerFiles(b, ada), []);
  b = v.keepPrivate(b, "inv-b", 1, at(3));
  assert.ok(b.pending.find((p) => p.document === "inv-b").held);
  b = v.approveShare(b, "id-b", 1, at(4));
  assert.equal(v.status(b), "awaiting-consent");
  b = v.approveShare(b, "inv-b", 1, at(5));
  assert.equal(v.status(b), "with-reviewer");
  b = v.reviewerFinding(b, ada, 1, at(6));
  assert.equal(v.status(b), "awaiting-replacement");
  const before = b.draft;

  // First replacement: surname fixed, host address changed.
  b = run(v.addReplacement(b, B, at(7)), "Replacement invitation v2", 8);
  assert.equal(v.status(b), "awaiting-consent");
  assert.ok(!v.reviewerFiles(b, ada).some((d) => d.version === 2));
  assert.equal(v.approveShare(b, "inv-b", 1, at(9)), b, "replaying an earlier approval releases nothing");
  assert.equal(v.reviewerFinding(b, ada, 2, at(9)).review.state, "consent");
  b = v.approveShare(b, "inv-b", 2, at(10));
  assert.equal(v.approveShare(b, "inv-b", 2, at(11)), b, "a repeated approval makes one handoff");
  const changes = diff(before, b.draft);
  assert.deepEqual(
    changes.map((d) => [d.field, d.before, d.after]),
    [
      ["surname", "", "MEHRA"],
      ["hostAddress", "14 Riverside Lane, Nairobi", "41 Riverside Lane, Nairobi"],
    ],
  );
  assert.deepEqual(v.lastChanges(b), changes);
  const changed = b.draft.issues.find((i) => i.kind === "changed");
  assert.ok(changed.blocking);
  b = v.reviewerFinding(b, ada, 2, at(12));
  assert.equal(b.review.state, "traveler-confirm");
  b = v.requestReplacement(b, changed.id, at(13));
  assert.equal(v.status(b), "awaiting-replacement");

  // Second replacement restores the address.
  b = run(v.addReplacement(b, B, at(14)), "Replacement invitation v3", 15);
  assert.equal(v.status(b), "awaiting-consent");
  assert.ok(!v.reviewerFiles(b, ada).some((d) => d.version === 3));
  b = v.approveShare(b, "inv-b", 3, at(16));
  const late = v.reviewerFinding(b, ada, 2, at(17));
  assert.equal(late.review.state, "with-reviewer", "a late finding on v2 cannot clear v3");
  b = v.reviewerFinding(b, ada, 3, at(18));
  assert.equal(b.review.state, "traveler-confirm");
  b = v.confirmChange(b, b.draft.issues.find((i) => i.kind === "changed").id, at(19));
  b = v.reviewerFinding(b, ada, 3, at(20));
  assert.equal(b.review.state, "resolved");
  assert.equal(v.status(b), "needs-answers");
  b = v.answer(b, "previousRefusal", "no", "form", at(21));
  assert.equal(v.status(b), "ready");
  b = v.startFinalReview(b, at(22));
  assert.equal(v.status(b), "final-review");
  assert.equal(b.draft.entries.surname.value, "MEHRA");
  assert.equal(b.draft.entries.hostAddress.value, "14 Riverside Lane, Nairobi");
  const invitations = b.grants.filter((g) => g.document === "inv-b");
  assert.deepEqual(invitations.map((g) => g.version), [1, 2, 3]);
  assert.ok(b.grants.every((g) => g.reviewer === ada));
  assert.equal(b.revisions.length, 3);
});

test("The two sessions on one trip stay isolated", () => {
  let a = v.applyRun(v.openCase(A, at(0)), baseline(A.docs), runBaseline(A.docs).run, "First draft", at(1));
  let b = v.applyRun(v.openCase(B, at(0)), baseline(B.docs), runBaseline(B.docs).run, "First draft", at(1));
  b = v.assignReviewer(b, ada, at(2));
  b = v.approveShare(b, "id-b", 1, at(3));
  assert.deepEqual(v.reviewerFiles(a, ada), []);
  assert.ok(v.reviewerFiles(b, ada).every((d) => d.owner === "b"));
  assert.equal(v.approveShare(a, "id-b", 1, at(4)), a);
  assert.ok(a.docs.every((d) => d.owner === "a"));
  assert.ok(b.docs.every((d) => d.owner === "b"));
  assert.equal(v.status(a), "needs-answers");
});

test("Unseen synthetic cases are repeatable and never produce unsourced values", () => {
  const set = synthetic(21);
  assert.deepEqual(synthetic(21), set);
  assert.notDeepEqual(synthetic(21, 7)[0].expected, set[0].expected);
  const scores = set.map((c) => score(c, runBaseline(c.docs)));
  const t = totals(scores);
  assert.equal(t.incorrect, 0);
  assert.equal(t.unsourced, 0);
  assert.equal(t.missedConflicts, 0);
  assert.equal(t.guessedDeclarations, 0);
  // The literal baseline misses reworded labels. It leaves them blank.
  assert.ok(scores.filter((s) => s.title.endsWith("label-variant")).every((s) => s.missing === 3));
});
