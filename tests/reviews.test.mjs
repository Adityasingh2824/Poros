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
import { sampleText, fieldMap } from "../lib/visa/maps.ts";
import { intake, sampleUpload } from "../lib/server/documents.ts";
import { processDocument, sweepDocuments } from "../lib/server/document-jobs.ts";
import { openApplication, applicationView, changeApplication, privatePackage } from "../lib/server/reviews.ts";
import { assignReview, decide, reviewFile, reviewQueue, specialistView } from "../lib/server/specialists.ts";
import { assignSpecialist, specialistFinding, travelerCase, readEvidence } from "../lib/server/cases.ts";
import { passView, resolvePass } from "../lib/server/passes.ts";
import { setupReview } from "./review-fixture.mjs";
const cfg = config({ POROS_TEST_MODE: "1", POROS_SECRET_KEY: randomBytes(32).toString("base64") });
const store = memoryStore();
let db, s;
before(async () => {
  process.env.POROS_QUIET = "1";
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  s = { cfg, db, store, testMode: true, appUrl: cfg.appUrl };
});
after(async () => await db?.close());
const drain = async () => {
  while (await runOnce(s, "documents")) {}
  assert.deepEqual((await db.query("select kind,last_error from jobs where last_error is not null")).rows, []);
};
const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
const hidden = (data) => assert.doesNotMatch(JSON.stringify(data), /Sousa|Lilas|María|1992/);
async function setup(issuer, purpose) {
  const actors = await setupReview(s, issuer, purpose);
  const { ines, trip } = actors;
  const id = await openApplication(s, ines, trip);
  const view = (which = id) => applicationView(s, ines, which);
  const act = async (action, value, which = id) =>
    changeApplication(s, ines, which, (await view(which)).version, { action, value });
  const upload = async (key, which = id) => {
    await act("sample", key, which);
    await drain();
  };
  const share = async (which = id) => act("share", (await view(which)).sharing.token, which);
  return { ...actors, id, view, act, upload, share };
}
test("allowlisted fictional bytes, quarantine, rejection, retirement and independent expiry", async () => {
  for (const [bytes, name, type] of [
    [sampleText("match"), "f.pdf", "text/plain"],
    ["x".repeat(4097), "f.txt", "text/plain"],
    [sampleText("match"), "f.txt", "image/png"],
    ["%PDF-1.7", "f.txt", "text/plain"],
  ])
    await assert.rejects(intake(new File([bytes], name, { type })), Denied);
  const { id, ines, act, view, upload } = await setup();
  await upload("blocked");
  assert.equal((await view()).files[0].scan, "rejected");
  await changeApplication(s, ines, id, (await view()).version, { action: "upload", file: sampleUpload("unclear") });
  const pending = await view();
  assert.equal(pending.files[0].scan, "quarantine");
  await assert.rejects(
    processDocument({ ...s, store: memoryStore() }, id, pending.files[0].id),
    /unavailable for scanning/,
  );
  assert.equal((await view()).files[0].scan, "quarantine");
  assert.equal(await reviewFile(s, ines, pending.files[0].id), null);
  await drain();
  assert.match((await view()).draft.missing.join(","), /Family name/);
  await upload("passport");
  const clean = (await view()).files[0].id;
  assert.ok(await reviewFile(s, ines, clean));
  assert.equal(await processDocument(s, id, clean), "already handled");
  const key = (await one("select object_key from evidence where id=$1", clean)).object_key;
  await act("remove", "identity");
  assert.equal(await reviewFile(s, ines, clean), null);
  await drain();
  assert.equal(await store.get(key), null);
  await upload("passport");
  await db.query("update evidence set expires_at=now()-interval '1 day' where case_id=$1", [id]);
  const expired = await view();
  assert.equal(await reviewFile(s, ines, expired.files[0].id), null);
  hidden(expired.draft);
  await db.tx(sweepDocuments);
  await drain();
  assert.equal(store.size(), 0);
});
test("consent, two corrections, edition and reassignment are versioned and consume exactly one personal benefit", async () => {
  const { id, trip, ines, lea, kabir, sam, ada, ben, view, act, upload, share } = await setup();
  assert.equal(await openApplication(s, ines, trip), id);
  await assert.rejects(openApplication(s, kabir, trip), Denied);
  await assert.rejects(openApplication({ ...s, cfg: { ...cfg, testMode: false } }, ines, trip), Denied);
  await upload("passport");
  await upload("conflict");
  let v = await view();
  assert.ok(v.draft.conflict);
  assert.match(JSON.stringify(v.draft), /Inês María/);
  assert.match(JSON.stringify(v.draft), /23\/04\/1992/);
  assert.ok(!v.ready);
  await assert.rejects(act("declare"), Denied);
  assert.equal(await travelerCase(s, ines, id), null);
  await assert.rejects(assignSpecialist(s, sam, id, ada.accountId), Denied);
  const file = v.files[1].id;
  for (const a of [lea, kabir, sam, ada, { ...ada, level: 1 }]) {
    await assert.rejects(applicationView(s, a, id), Denied);
    assert.equal(await reviewFile(s, a, file), null);
    await assert.rejects(privatePackage(s, a, id, v.version), Denied);
  }
  hidden(await reviewQueue(s, sam));
  await assert.rejects(reviewQueue(s, { ...sam, level: 1 }), Denied);
  await assignReview(s, sam, id, ada.accountId, "");
  await assert.rejects(specialistFinding(s, ada, id, 1), Denied);
  assert.equal((await specialistView(s, ada, id)).files.length, 0);
  await act("keep", (await view()).sharing.token);
  assert.equal(await reviewFile(s, ada, file), null);
  await share();
  const first = await specialistView(s, ada, id);
  assert.equal(first.files.length, 2);
  const decision = (a, sv, what) => decide(s, a, id, sv.assignment, sv.revision, what);
  assert.ok(await reviewFile(s, ada, file));
  assert.equal(await readEvidence(s, ada, file), null);
  assert.deepEqual(
    await asActor(db, ada, async (q) => (await q.query("select id from evidence where case_id=$1", [id])).rows),
    [],
  );
  await assert.rejects(decision(ada, first, "resolve"), Denied);
  await decision(ada, first, "invitation");
  const waiting = await specialistView(s, ada, id);
  await upload("correction");
  assert.deepEqual(await specialistView(s, ada, id), waiting);
  v = await view();
  const stale = () => changeApplication(s, ines, id, v.version, { action: "share", value: v.sharing.token });
  await stale();
  await assert.rejects(stale(), Denied);
  const second = await specialistView(s, ada, id);
  assert.equal(second.files.length, 3);
  await decision(ada, second, "invitation");
  await upload("match");
  await assert.rejects(stale(), Denied);
  await assert.rejects(act("share", v.sharing.token), Denied);
  await assert.rejects(decision(ada, second, "resolve"), Denied);
  const latest = await view();
  const third = latest.files[1].id;
  assert.equal(await reviewFile(s, ada, third), null);
  assert.ok(latest.state.changed.includes("Host address"));
  assert.doesNotMatch(JSON.stringify(await specialistView(s, ada, id)), /16 Allée/);
  await share();
  const original = await specialistView(s, ada, id);
  await act("edition", "2026-B");
  await assert.rejects(decision(ada, original, "resolve"), Denied);
  assert.equal(await reviewFile(s, ada, file), null);
  assert.match(JSON.stringify((await view()).draft), /1992-04-23/);
  await assignReview(s, sam, id, ada.accountId, "");
  await share();
  const reassigned = await specialistView(s, ada, id);
  await assignReview(s, sam, id, ben.accountId, reassigned.assignment);
  await assert.rejects(decision(ada, reassigned, "resolve"), Denied);
  assert.equal(await reviewFile(s, ada, third), null);
  assert.deepEqual((await specialistView(s, ben, id)).files, []);
  const side = await openApplication(s, ines, trip, true);
  assert.notEqual(side, id);
  await upload("passport", side);
  await upload("match", side);
  await act("help", null, side);
  await assignReview(s, sam, side, ben.accountId, "");
  assert.equal((await view(side)).waiting, true);
  assert.equal((await view(side)).sharing, null);
  await share();
  const final = await specialistView(s, ben, id);
  assert.deepEqual(final.files.map((f) => f.version).sort(), [1, 3]);
  await decision(ben, final, "resolve");
  await assert.rejects(decision(ben, final, "resolve"), Denied);
  assert.equal(await reviewFile(s, ben, third), null);
  assert.ok((await view()).ready);
  assert.ok((await passView(s, ines, trip)).benefit.used);
  assert.ok(!(await passView(s, lea, trip)).benefit.reserved);
  await act("declare");
  const done = await view();
  assert.equal((await privatePackage(s, ines, id, done.version)).filingAuthorized, false);
  assert.deepEqual(
    done.history
      .filter((h) => h.refs.amountMinor !== undefined)
      .map((h) => h.refs.amountMinor)
      .filter(Boolean),
    [],
  );
  assert.equal((await view(side)).sharing.amountMinor, 3000);
  await assert.rejects(share(side), Denied);
  await act("quote", (await view(side)).sharing.token, side);
  await share(side);
  const sv = await specialistView(s, ben, side);
  await decide(s, ben, side, sv.assignment, sv.revision, "resolve");
  await act("declare", null, side);
  await assert.rejects(privatePackage(s, ines, side, (await view(side)).version), Denied);
  hidden((await db.query("select action,refs from events where case_id in ($1,$2)", [id, side])).rows);
  assert.equal(
    (
      await one(
        "select count(*)::int as n from included_reviews where trip_id=$1 and consumed_at is not null",
        trip,
      )
    ).n,
    1,
  );
});
test("routine case, changed route facts, map checks and scoped specialist availability", async () => {
  const { id, trip, ines, sam, ben, upload, view, act } = await setup("BR", "Tourism");
  await assert.rejects(upload("conflict"), Denied);
  await upload("passport");
  assert.ok((await view()).ready);
  const agreement = (await passView(s, ines, trip)).agreement;
  for (const args of [["unknown"], ["2026-A", "de"], ["2026-A", "en", "2028-01-01"]])
    assert.equal(fieldMap(agreement, ...args), null);
  await act("unusual");
  await assert.rejects(assignReview(s, sam, id, ben.accountId, ""), Denied);
  await db.query("update trips set end_date='2027-05-25' where id=$1", [trip]);
  assert.equal((await view()).held, true);
  await assert.rejects(act("declare"), Denied);
});
test("queues do not read private objects, and a pass change cannot restore old sharing", async () => {
  const { id, trip, ines, sam, ada, upload, act, share, view } = await setup();
  await upload("passport");
  await upload("match");
  await act("help");
  const noReads = { ...s, store: { ...store, get: async () => assert.fail("Opened unapproved evidence") } };
  await reviewQueue(noReads, sam);
  await assignReview(noReads, sam, id, ada.accountId, "");
  assert.deepEqual((await specialistView(noReads, ada, id)).files, []);
  await share();
  const previous = await specialistView(s, ada, id);
  await upload("passport");
  await assert.rejects(decide(s, ada, id, previous.assignment, previous.revision, "resolve"), Denied);
  const fresh = (await view()).files[0];
  assert.equal(await reviewFile(s, ada, fresh.id), null);
  await share();
  const active = (await passView(s, ines, trip)).pass;
  await resolvePass(s, ines, trip, "lost", active.token);
  assert.equal(await reviewFile(s, ada, fresh.id), null);
  const paused = (await passView(s, ines, trip)).pass;
  await resolvePass(s, ines, trip, "replace", paused.token, paused.alternative.token);
  await assert.rejects(specialistView(s, ada, id), Denied);
  await assignReview(s, sam, id, ada.accountId, "");
  assert.equal(await reviewFile(s, ada, fresh.id), null);
  assert.equal((await view()).sharing.amountMinor, 0);
});
test("a corrupted object cannot be extracted, downloaded, or used for a package", async () => {
  const { id, ines, upload, view, act } = await setup("IN", "Tourism");
  await upload("passport");
  await act("declare");
  const draft = await view();
  const broken = { ...s, store: { ...store, get: async () => Buffer.from("changed bytes") } };
  assert.equal(await reviewFile(broken, ines, draft.files[0].id), null);
  assert.ok(!(await applicationView(broken, ines, id)).ready);
  await assert.rejects(privatePackage(broken, ines, id, draft.version), Denied);
});
test("mandatory review stays blocked on refusal, late access and unavailable specialists", async () => {
  const { id, ines, sam, ada, ben, upload, view, act, share } = await setup("CA");
  await upload("passport");
  await upload("match");
  assert.equal((await view()).ready, false);
  await assignReview(s, sam, id, ada.accountId, "");
  const first = await specialistView(s, ada, id);
  await decide(s, ada, id, first.assignment, 0, "decline");
  await assert.rejects(assignReview(s, sam, id, ada.accountId, ""), Denied);
  await assignReview(s, sam, id, ben.accountId, "");
  await share();
  const second = await specialistView(s, ben, id);
  await db.query("update assignments set due_at=now()-interval '1 minute' where id=$1", [second.assignment]);
  assert.equal(await reviewFile(s, ben, second.files[0].id), null);
  await assert.rejects(decide(s, ben, id, second.assignment, second.revision, "resolve"), Denied);
  await db.tx(sweepDocuments);
  await db.query("update review_scopes set available=false where email=$1", [ben.email]);
  assert.match((await view()).delay, /No qualified/);
  await assert.rejects(act("declare"), Denied);
  await db.query("update review_scopes set available=true");
});
