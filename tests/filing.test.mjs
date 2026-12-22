import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { config } from "../lib/server/config.ts";
import { memoryStore } from "../lib/server/storage.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { Denied } from "../lib/server/trips.ts";
import { openApplication, applicationView, changeApplication } from "../lib/server/reviews.ts";
import { assignReview, decide, specialistView } from "../lib/server/specialists.ts";
import { passView, resolvePass } from "../lib/server/passes.ts";
import {
  approveFiling,
  cancelFiling,
  completeStep,
  confirmPersonal,
  deliverFiling,
  receive,
  reconcileFiling,
} from "../lib/server/filing.ts";
import {
  addFollowUpFile,
  bookAppointment,
  checkFiling,
  filingQueue,
  filingView,
  sendFollowUp,
  simulateFiling,
  startFollowUp,
} from "../lib/server/filing-desk.ts";
import { ProviderTimeout, seal, testProvider } from "../lib/server/filing-provider.ts";
import { filingRoute, liveRoutes, missingEvidence } from "../lib/filing.ts";
import { setupReview } from "./review-fixture.mjs";

const cfg = config({ POROS_TEST_MODE: "1", POROS_SECRET_KEY: randomBytes(32).toString("base64") });
let db, s;
before(async () => {
  process.env.POROS_QUIET = "1";
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  s = { cfg, db, store: memoryStore(), testMode: true, appUrl: cfg.appUrl };
});
after(async () => await db?.close());
const drain = async () => {
  while (await runOnce(s, "filing")) {}
};
const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
const count = async (sql, ...args) => (await one("select count(*)::int as n from " + sql, ...args)).n;

// A confirmed draft. Tourism needs one document and no mandatory review.
async function setup(issuer = "IN", purpose = "Tourism", desk = s) {
  const people = await setupReview(s, issuer, purpose);
  const { ines, trip, sam, ada } = people;
  const id = await openApplication(s, ines, trip);
  const app = () => applicationView(s, ines, id);
  const act = async (action, value) =>
    changeApplication(s, ines, id, (await app()).version, { action, value });
  const upload = async (key) => {
    await act("sample", key);
    await drain();
  };
  const review = async () => {
    if (!(await app()).state.issue) await act("help");
    await assignReview(s, sam, id, ada.accountId, "");
    await act("share", (await app()).sharing.token);
    const v = await specialistView(s, ada, id);
    await decide(s, ada, id, v.assignment, v.revision, "resolve");
  };
  await upload("passport");
  const view = () => filingView(desk, ines, id);
  const approve = async (rehearsal) =>
    approveFiling(desk, ines, id, (await view()).preview.token, true, rehearsal);
  const sign = async (step = "signature") => completeStep(desk, ines, id, (await view()).current.id, step);
  const sim = (event) => simulateFiling(desk, ines, id, event);
  const pass = async (who = ines) => (await passView(s, who, trip)).pass;
  return { ...people, id, app, act, upload, review, view, approve, sign, sim, pass };
}
const state = async (t) => (await t.view()).current?.state;

test("a review-only specialist cannot approve, sign, send, book or check a filing", async () => {
  const t = await setup();
  await t.review();
  await assert.rejects(t.approve(), TypeError); // No preview until the traveler declares.
  await t.act("declare");
  const { token } = (await t.view()).preview;
  for (const who of [t.ada, t.ben, t.sam, t.lea, t.kabir]) {
    await assert.rejects(approveFiling(s, who, t.id, token, true), Denied);
    await assert.rejects(filingView(s, who, t.id), Denied);
  }
  await assert.rejects(approveFiling(s, t.ines, t.id, token, false), /Confirm/);
  assert.equal(await count("filings where case_id=$1", t.id), 0);
  await t.approve();
  const filing = (await t.view()).current.id;
  // The signature belongs to the traveler. Nothing leaves before it.
  for (const who of [t.ada, t.sam, t.lea])
    await assert.rejects(completeStep(s, who, t.id, filing, "signature"), Denied);
  assert.equal(await state(t), "awaiting_personal");
  assert.equal(await deliverFiling(s, filing), "nothing to send");
  assert.equal(await count("sandbox_filing_ops where filing_id=$1", filing), 0);
  assert.equal((await t.pass()).attempt, "none");
  await t.sign();
  for (const who of [t.ada, t.lea]) {
    await assert.rejects(checkFiling(s, who, t.id), Denied);
    await assert.rejects(simulateFiling(s, who, t.id, "partner_files"), Denied);
  }
  // Database policies give signed-in sessions no direct access either.
  for (const table of ["filings", "filing_messages", "filing_steps", "filing_appointments"])
    await assert.rejects(
      asActor(db, t.ines, (q) => q.query("select * from " + table)),
      /permission denied/,
    );
});

test("a reviewer acknowledgment never becomes a receipt, and a repeated receipt files once", async () => {
  const t = await setup();
  await t.act("declare");
  await t.approve();
  await t.sign();
  assert.equal(await state(t), "with_partner");
  let v = await t.view();
  assert.equal(v.current.reference, null);
  assert.match(v.messages[0].title, /not filed yet/);
  await t.sim("reviewer_ack");
  v = await t.view();
  assert.equal(v.current.state, "with_partner");
  assert.equal(v.current.filedAt, null);
  assert.match(v.messages.at(-1).title, /not a filing receipt/);
  assert.equal(v.messages.at(-1).reference, undefined);
  // The database refuses a filed state without a receipt.
  await assert.rejects(db.query("update filings set state='filed' where id=$1", [v.current.id]), /check constraint/);

  // Unsigned, mismatched and borrowed receipts change nothing.
  const row = await one("select * from filings where id=$1", v.current.id);
  const good = {
    event: "x1",
    provider: "test:harbor-partner",
    scope: "filing",
    kind: "filed",
    filing: row.id,
    operation: row.id,
    digest: row.package_hash,
    at: new Date().toISOString(),
    source: "t",
    reference: "R1",
    authority: "Fictional Visa Authority",
  };
  const otherKey = { ...cfg, secretKey: randomBytes(32) };
  const bad = [
    seal(otherKey, good),
    { ...seal(cfg, good), payload: JSON.stringify({ ...good, reference: "R2" }) },
    ...[
      { digest: "0".repeat(64) },
      { provider: "test:orchard-partner" },
      { reference: undefined },
      { authority: "Harbor Desk" },
      { filing: t.id },
    ].map((x) => seal(cfg, { ...good, ...x })),
  ];
  assert.equal(await receive(s, row.id, bad), 0);
  assert.equal(await state(t), "with_partner");

  await t.sim("partner_files");
  const filed = (await t.view()).current;
  assert.equal(filed.state, "filed");
  assert.match(filed.reference, /^SIM-/);
  await t.sim("repeat_receipt");
  await reconcileFiling(s, row.id);
  const again = (await t.view()).current;
  assert.deepEqual([again.reference, again.filedAt], [filed.reference, filed.filedAt]);
  assert.equal(await count("filings where case_id=$1", t.id), 1);
  assert.equal(await count("filing_messages where filing_id=$1 and kind='filed' and effect='applied'", row.id), 1);
  assert.equal(await count("filing_messages where filing_id=$1 and effect='duplicate'", row.id), 1);
  // A different reference is a conflict for a person to resolve.
  await receive(s, row.id, [seal(cfg, { ...good, event: "x9", reference: "OTHER" })]);
  assert.equal((await t.view()).current.reference, filed.reference);
  const queue = await filingQueue(s, t.sam);
  assert.equal(queue.find((x) => x.id === t.id).conflict, true);
  assert.doesNotMatch(JSON.stringify(queue), /Sousa|SIM-|1992/);
  await assert.rejects(t.approve(), TypeError);
});

test("an edit ends the approval, shows the change since review and needs fresh consent", async () => {
  const t = await setup("IN", "Visiting family or friends");
  await t.upload("match");
  await t.review();
  await t.act("declare");
  let v = await t.view();
  assert.equal(v.preview.changes.by, "specialist");
  assert.deepEqual(v.preview.changes.fields, []);
  assert.equal(v.preview.route.recipient, "Harbor Desk (fictional)");
  assert.equal(v.preview.package.documents.length, 2);
  assert.deepEqual(v.preview.route.fees.map((f) => f.amountMinor), [3500, 0]);
  const old = v.preview.token;
  await t.approve();
  const first = (await t.view()).current.id;
  await t.act("address", "16 Allée des Lilas, Apt 4B");
  v = await t.view();
  assert.equal(v.current, null);
  assert.match(v.past[0].reason, /changed after you approved/);
  await assert.rejects(completeStep(s, t.ines, t.id, first, "signature"), Denied);
  await t.act("declare");
  v = await t.view();
  assert.deepEqual(
    v.preview.changes.fields.map((f) => [f.label, f.to]),
    [["Host address", "16 Allée des Lilas, Apt 4B"]],
  );
  await assert.rejects(approveFiling(s, t.ines, t.id, old, true), /changed/);

  // A trip change bypasses the draft. The check at sending still stops it.
  await t.approve();
  await db.query("update trips set end_date='2027-05-23' where id=$1", [t.trip]);
  await t.sign();
  v = await t.view();
  assert.equal(v.current, null);
  assert.match(v.past[0].reason, /changed before sending/);
  assert.equal(await count("sandbox_filing_messages m join filings f on f.id=m.filing_id where f.case_id=$1", t.id), 0);
  assert.equal((await t.pass()).attempt, "none");
});

test("a lost answer stays one unconfirmed request until the provider confirms it", async () => {
  const t = await setup("BR");
  await t.act("declare");
  await t.approve("response_lost");
  await Promise.all([t.sign(), t.sign().catch(() => {})]);
  const { id } = (await t.view()).current;
  assert.equal(await state(t), "unconfirmed");
  assert.equal((await t.view()).messages.length, 0);
  assert.equal((await t.pass()).attempt, "unknown");
  assert.ok((await filingQueue(s, t.sam)).some((x) => x.id === t.id));
  // No edit, second approval, cancellation, resend or manual settlement.
  assert.equal(await deliverFiling(s, id), "nothing to send");
  await assert.rejects(cancelFiling(s, t.ines, t.id, id), /already sent/);
  await assert.rejects(approveFiling(s, t.ines, t.id, "x", true), /already open/);
  await assert.rejects(t.act("declare"), Denied);
  for (const action of ["not_sent", "filed", "refused", "uncertain"])
    await assert.rejects(resolvePass(s, t.ines, t.trip, action, (await t.pass()).token), /provider must confirm/);
  assert.equal(await count("sandbox_filing_ops where filing_id=$1", id), 1);
  // A coordinator can ask for status, which never sends.
  await checkFiling(s, t.sam, t.id);
  assert.equal(await state(t), "filed");
  assert.equal(await count("sandbox_filing_messages where filing_id=$1 and payload like '%\"filed\"%'", id), 1);
  assert.equal((await t.pass()).attempt, "filed");
});

test("a status outage keeps the attempt open, and a closed reference cannot be used late", async () => {
  let online = false;
  let submits = 0;
  const route = filingRoute(
    {
      kind: "evisa",
      evidence: { id: "CA-BR-tour" },
      permissions: { filing: true },
    },
    { id: "harbor", recipient: "Harbor Desk (fictional)", timing: "3 test days" },
  );
  const real = testProvider(db, cfg, route);
  const provider = {
    ...real,
    submit: async () => {
      submits++;
      throw new ProviderTimeout();
    },
    lookup: (...args) => (online ? real.lookup(...args) : Promise.reject(new ProviderTimeout())),
  };
  const desk = { ...s, provider };
  const t = await setup("BR", "Tourism", desk);
  await t.act("declare");
  await t.approve();
  await t.sign();
  const { id } = (await t.view()).current;
  await assert.rejects(checkFiling(desk, t.ines, t.id), /not confirmed/);
  assert.equal(await state(t), "unconfirmed");
  online = true;
  await checkFiling(desk, t.ines, t.id);
  let v = await t.view();
  assert.equal(v.current, null);
  assert.equal(v.past[0].state, "not_sent");
  assert.equal(submits, 1);
  // The delayed original arrives after the provider closed its reference.
  const row = await one("select package_hash from filings where id=$1", id);
  const late = await real.submit({ filing: id, digest: row.package_hash, package: {}, rehearsal: "normal" });
  assert.ok(late.every((e) => JSON.parse(e.payload).kind === "not_filed"));
  // Another try is a new approval with a new reference.
  await t.approve();
  assert.notEqual((await t.view()).current.id, id);
});

test("lost, withdrawn, missing and changed appointments need a fresh approval each time", async () => {
  const t = await setup();
  await t.act("declare");
  await t.approve();
  await t.sign();
  await t.sim("partner_files");
  let v = await t.view();
  const book = async (n = 0, who = t.ines) => {
    const slot = (await t.view()).slots[n];
    await bookAppointment(s, who, t.id, slot.id, slot.token);
    return slot.id;
  };
  assert.equal(v.slots.length, 4);
  assert.equal(v.slots[0].zone, "America/Toronto");
  assert.ok(v.slots.every((x) => x.instructions && Date.parse(x.startsAt) > Date.now()));
  await assert.rejects(book(0, t.ada), Denied);
  await assert.rejects(bookAppointment(s, t.ines, t.id, v.slots[0].id, v.slots[1].token), Denied);
  await t.sim("booking_taken");
  const lost = await book();
  v = await t.view();
  assert.equal(v.current.appointments[0].state, "lost");
  assert.equal(v.current.appointments[0].reference, null);
  assert.equal(v.slots.length, 3);
  assert.ok(!v.slots.some((x) => x.id === lost));
  await assert.rejects(bookAppointment(s, t.ines, t.id, lost, "x"), /no longer available/);
  // A lost booking answer is one request, then one confirmation.
  await t.sim("booking_timeout");
  const kept = await book();
  v = await t.view();
  assert.equal(v.current.appointments[0].state, "unconfirmed");
  await assert.rejects(book(), /unconfirmed/);
  await checkFiling(s, t.ines, t.id);
  v = await t.view();
  assert.equal(v.current.appointments[0].state, "confirmed");
  assert.equal(v.current.appointments[0].slot.id, kept);
  assert.match(v.current.appointments[0].reference, /^APT-/);
  // Failing to change keeps the confirmed time.
  await t.sim("booking_taken");
  await book();
  assert.equal((await t.view()).current.appointments.find((a) => a.state === "confirmed").slot.id, kept);
  const moved = await book();
  v = await t.view();
  assert.deepEqual(
    v.current.appointments.map((a) => a.state),
    ["confirmed", "lost", "replaced", "lost"],
  );
  assert.equal(v.current.appointments[0].slot.id, moved);
  await t.sim("slot_withdrawn");
  await t.sim("no_slots");
  v = await t.view();
  assert.equal(v.current.appointments[0].state, "withdrawn");
  assert.deepEqual(v.slots, []);
  assert.equal(v.current.state, "filed");
});

test("an authority request reopens one task, and the filed record never changes", async () => {
  const t = await setup();
  await t.act("declare");
  await t.approve();
  await t.sign();
  await t.sim("partner_files");
  const frozen = await one("select package,package_hash,reference,revision from filings where case_id=$1", t.id);
  await assert.rejects(t.act("edition", "2026-B"), Denied);
  for (const sql of [
    "package='{}'",
    "reference='X'",
    "revision=99",
    "state='not_sent'",
    "filed_at=now()+interval '1 day'",
  ])
    await assert.rejects(db.query("update filings set " + sql + " where case_id=$1", [t.id]), /frozen/);
  await assert.rejects(db.query("update filing_messages set effect='applied'"), /append only/);

  await t.sim("request");
  let v = await t.view();
  assert.equal(v.current.state, "info_requested");
  const [task] = v.current.followups;
  assert.equal(task.origin, "authority");
  assert.ok(task.due);
  assert.equal(task.token, null);
  await assert.rejects(addFollowUpFile(s, t.ines, t.id, task.id, "match"), /asks for/);
  await assert.rejects(addFollowUpFile(s, t.ada, t.id, task.id, "passport"), Denied);
  await addFollowUpFile(s, t.ines, t.id, task.id, "passport");
  assert.equal((await t.view()).current.followups[0].token, null); // Still being scanned.
  await drain();
  const issue = "response:" + task.id;
  assert.equal(await count("inbox_tasks where issue=$1", issue), 1);
  assert.deepEqual(await one("select account_id,title,approved_at from inbox_tasks where issue=$1", issue),
    {account_id:t.ines.accountId,title:"Waiting for your approval",approved_at:null});
  const old = (await t.view()).current.followups[0];
  assert.equal(old.file.version, 2);
  // A newer file needs a newer approval.
  await addFollowUpFile(s, t.ines, t.id, task.id, "passport");
  await drain();
  await assert.rejects(sendFollowUp(s, t.ines, t.id, task.id, old.token), Denied);
  const ready = (await t.view()).current.followups[0];
  await assert.rejects(sendFollowUp(s, t.ada, t.id, task.id, ready.token), Denied);
  await sendFollowUp(s, t.ines, t.id, task.id, ready.token);
  await drain();
  assert.equal(await count("inbox_tasks where issue=$1 and approved_at is not null and resolved_at is not null", issue), 1);
  v = await t.view();
  assert.equal(v.current.state, "filed");
  assert.deepEqual(v.current.followups[0].sent, { kind: "identity", version: 3 });
  await assert.rejects(sendFollowUp(s, t.ines, t.id, task.id, ready.token), Denied);
  // The traveler's own correction is another separate follow-up.
  await startFollowUp(s, t.ines, t.id, "identity");
  await assert.rejects(startFollowUp(s, t.ines, t.id, "identity"), /already open/);
  v = await t.view();
  assert.equal(v.current.state, "filed");
  assert.deepEqual(v.current.followups.map((u) => u.state), ["confirmed", "open"]);
  assert.deepEqual(
    await one("select package,package_hash,reference,revision from filings where case_id=$1", t.id),
    frozen,
  );
});

test("an unavailable route stops unsent work, then allows an alternative or one refund", async () => {
  const t = await setup();
  await t.act("declare");
  await t.approve();
  // Lost before sending. The approval ends and nothing was submitted.
  await resolvePass(s, t.ines, t.trip, "lost", (await t.pass()).token);
  let v = await t.view();
  assert.equal(v.unavailable, true);
  assert.equal(v.preview, null);
  assert.equal(v.past[0].state, "cancelled");
  let p = await t.pass();
  await resolvePass(s, t.ines, t.trip, "replace", p.token, p.alternative.token);
  // A new recipient inherits no approval or declaration.
  assert.equal((await t.view()).preview, null);
  await t.act("declare");
  v = await t.view();
  assert.equal(v.preview.route.recipient, "Orchard Desk (fictional)");
  await t.approve("never_arrived");
  await t.sign("identity");
  assert.equal(await state(t), "awaiting_personal");
  await t.sign("signature");
  assert.equal(await state(t), "unconfirmed");
  // Lost while uncertain. No alternative or refund until the status is known.
  await resolvePass(s, t.ines, t.trip, "lost", (await t.pass()).token);
  p = await t.pass();
  assert.equal(p.attempt, "unknown");
  await assert.rejects(resolvePass(s, t.ines, t.trip, "refund", p.token), /earlier attempt/);
  await checkFiling(s, t.ines, t.id);
  p = await t.pass();
  assert.equal(p.attempt, "not_sent");
  assert.equal(p.alternative, null);
  await resolvePass(s, t.ines, t.trip, "refund", p.token);
  await drain();
  assert.equal((await t.pass()).state, "refunded");
  assert.equal((await t.pass(t.lea)).state, "active");
  assert.equal(await count("pass_refunds r join trip_passes p on p.id=r.pass_id where p.trip_id=$1", t.trip), 1);
});

test("a companion can still file while another traveler is blocked", async () => {
  const t = await setup();
  await resolvePass(s, t.ines, t.trip, "lost", (await t.pass()).token);
  const { lea, trip } = t;
  const id = await openApplication(s, lea, trip);
  const act = async (action, value) =>
    changeApplication(s, lea, id, (await applicationView(s, lea, id)).version, { action, value });
  // Lea's own saved answers are for a family visit.
  for (const key of ["passport", "match"].slice(0, (await applicationView(s, lea, id)).form.host ? 2 : 1)) {
    await act("sample", key);
    await drain();
  }
  await act("declare");
  await approveFiling(s, lea, id, (await filingView(s, lea, id)).preview.token, true);
  await completeStep(s, lea, id, (await filingView(s, lea, id)).current.id, "signature");
  assert.equal((await filingView(s, lea, id)).current.state, "filed");
  assert.equal((await t.view()).unavailable, true);
});

test("a personal step is filed only after the desk confirms the traveler's reference", async () => {
  const t = await setup("CA");
  await t.review();
  await t.act("declare");
  assert.equal((await t.view()).preview.route.mode, "personal");
  await t.approve();
  await assert.rejects(t.sim("partner_files"), Denied);
  await assert.rejects(confirmPersonal(s, t.ines, t.id, "I did it"), /recognize/);
  assert.equal(await state(t), "awaiting_personal");
  await t.sim("desk_visit");
  assert.equal(await state(t), "awaiting_personal");
  const { slip } = (await t.view()).current;
  await assert.rejects(confirmPersonal(s, t.ada, t.id, slip), Denied);
  await confirmPersonal(s, t.ines, t.id, slip);
  const v = await t.view();
  assert.equal(v.current.state, "filed");
  assert.equal(v.current.reference, slip);
  assert.equal(v.slots, null);
});

test("a refusal and a grant keep their source and time, and neither opens a refund", async () => {
  for (const outcome of ["refused", "granted"]) {
    const t = await setup("BR");
    await t.act("declare");
    await t.approve();
    await t.sign();
    await t.sim(outcome);
    const { current } = await t.view();
    assert.equal(current.state, "decided");
    assert.equal(current.decision.outcome, outcome);
    assert.match(current.decision.source, /Fictional Visa Authority/);
    assert.ok(Date.parse(current.decision.at) >= new Date(current.filedAt).getTime());
    const p = await t.pass();
    assert.equal(p.attempt, outcome === "refused" ? "refused" : "filed");
    for (const action of ["lost", "refund"])
      await assert.rejects(resolvePass(s, t.ines, t.trip, action, p.token), Denied);
    await assert.rejects(startFollowUp(s, t.ines, t.id, "identity"), Denied);
    await assert.rejects(db.query("update filings set decision='{}' where id=$1", [current.id]), /frozen/);
    const history = await db.query("select action,refs from events where case_id=$1", [t.id]);
    assert.doesNotMatch(JSON.stringify(history.rows), /Sousa|1992|Inês/);
  }
});

test("live routes stay off and unknown journeys have no filing path", async () => {
  for (const env of [
    {},
    { POROS_TEST_MODE: "0", POROS_FILING: "local" },
    { POROS_TEST_MODE: "1", POROS_FILING: "off" },
    { POROS_TEST_MODE: "1", POROS_FILING: "live" },
  ])
    assert.equal(config(env).filing, "off");
  const t = await setup("BR");
  await t.act("declare");
  const { token } = (await t.view()).preview;
  const off = { ...s, cfg: { ...cfg, filing: "off" } };
  await assert.rejects(approveFiling(off, t.ines, t.id, token, true), /No live route/);
  await t.approve();
  // Switched off between approval and sending. The request stays unsent.
  await assert.rejects(completeStep(off, t.ines, t.id, (await t.view()).current.id, "signature"), /No live route/);
  assert.ok(liveRoutes.length);
  for (const r of liveRoutes) assert.deepEqual(missingEvidence(r), r.needs, r.id);
  const permissions = { guidance: true, preparation: true, review: true, filing: true, tracking: true };
  const channel = { id: "harbor", recipient: "H", timing: "t" };
  for (const [coverage, c, today] of [
    [{ kind: "unverified", permissions }, channel],
    [{ kind: "visitor", permissions: { ...permissions, filing: false }, evidence: { id: "CA-IN-tour" } }, channel],
    [{ kind: "visitor", permissions, evidence: { id: "CA-IN-tour" } }, null],
    [{ kind: "visitor", permissions, evidence: { id: "CA-IN-tour" } }, channel, "2028-01-01"],
  ])
    assert.equal(filingRoute(coverage, c, today), null);
});
