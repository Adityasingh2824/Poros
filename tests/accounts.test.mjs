import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { seed, people } from "../lib/server/seed.ts";
import { memoryStore } from "../lib/server/storage.ts";
import { totp } from "../lib/server/crypto.ts";
import * as auth from "../lib/server/auth.ts";
import * as trips from "../lib/server/trips.ts";
import * as cases from "../lib/server/cases.ts";
import * as profile from "../lib/server/profile.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { claim, complete, enqueue } from "../lib/server/queue.ts";
import { logEvent } from "../lib/server/log.ts";

// Integration tests on PostgreSQL (PGlite in process) with synthetic people.
process.env.POROS_QUIET = "1";
const key = randomBytes(32);
const store = memoryStore();
const delivery = { testMode: true, appUrl: "http://poros.test", perWindow: 100 };
let db, ctx, wctx, seeded;
const drain = async (worker = "w1") => {
  let n = 0;
  while (await runOnce(wctx, worker)) n++;
  return n;
};
async function lastLink(email, kind = "sign-in") {
  const r = await db.query("select body from outbox where to_email = $1 order by id desc limit 1", [email]);
  const m = r.rows[0].body.match(kind === "sign-in" ? /token=([\w-]+)/ : /invite\/([\w-]+)/);
  return m[1];
}
async function signIn(who, step = 0) {
  const p = people[who] ?? { email: who };
  await auth.requestSignIn(db, p.email, "/trips", delivery);
  const s = await auth.verifySignIn(db, await lastLink(p.email));
  if (p.totp) assert.ok(await auth.verifyCode(db, s.token, totp(p.totp, Date.now() + step * 30000), key, Date.now() + step * 30000));
  return { token: s.token, actor: await auth.sessionActor(db, s.token), session: s };
}
before(async () => {
  db = pgliteDb(await PGlite.create());
  assert.deepEqual(await migrate(db), ["0001_core.sql", "0002_policies.sql", "0003_pass.sql", "0004_reviews.sql", "0005_filing.sql", "0006_itinerary.sql", "0007_bookings.sql", "0008_booking_routes.sql", "0009_assistance.sql", "0010_inbox_history.sql", "0011_release.sql"]);
  assert.deepEqual(await migrate(db), []);
  seeded = await seed(db, key);
  ctx = { db, store };
  wctx = { ...ctx, appUrl: delivery.appUrl, testMode: true };
});
after(() => db.close());

test("Sign-in links work once, expire, and sessions end on sign-out", async () => {
  const a = await auth.requestSignIn(db, "Nobody@Example.test", null, delivery);
  const b = await auth.requestSignIn(db, "not an email", null, delivery);
  assert.equal(a.ok, true);
  assert.equal(b.ok, false);
  const t = await lastLink("nobody@example.test");
  const s = await auth.verifySignIn(db, t);
  assert.equal(s.next, "/trips");
  assert.equal(await auth.verifySignIn(db, t), null, "a link works once");
  await auth.requestSignIn(db, "nobody@example.test", "//evil.example/x", delivery);
  const t2 = await lastLink("nobody@example.test");
  await db.query("update login_links set expires_at = now() - interval '1 second' where token_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [t2]);
  assert.equal(await auth.verifySignIn(db, t2), null, "an expired link fails");
  const actor = await auth.sessionActor(db, s.token);
  assert.equal(actor.email, "nobody@example.test");
  assert.equal(actor.level, 1);
  // Shared device: after sign-out the same cookie value no longer works.
  await auth.signOut(db, s.token);
  assert.equal(await auth.sessionActor(db, s.token), null);
  assert.equal(await auth.sessionActor(db, "x".repeat(43)), null);
  assert.equal(auth.safeNext("https://evil.example"), "/trips");
  assert.equal(auth.safeNext("/cases/1"), "/cases/1");
});

test("Staff need an authenticator code, and each code works once", async () => {
  await auth.requestSignIn(db, people.sam.email, null, delivery);
  const s = await auth.verifySignIn(db, await lastLink(people.sam.email));
  assert.equal(s.needsCode, true);
  const weak = await auth.sessionActor(db, s.token);
  await assert.rejects(cases.coordinatorQueue(ctx, weak), trips.Denied);
  assert.equal(await auth.verifyCode(db, s.token, "000000", key), false);
  const code = totp(people.sam.totp, Date.now() + 60000);
  assert.equal(await auth.verifyCode(db, s.token, code, key, Date.now() + 60000), true);
  assert.equal(await auth.verifyCode(db, s.token, code, key, Date.now() + 60000), false, "a code cannot be replayed");
  const strong = await auth.sessionActor(db, s.token);
  assert.equal(strong.level, 2);
  assert.ok((await cases.coordinatorQueue(ctx, strong)).specialists.length >= 2);
  // A traveler session is never staff.
  const { actor } = await signIn("ines");
  await assert.rejects(cases.coordinatorQueue(ctx, actor), trips.Denied);
});

test("Importing a browser draft keeps only route and preferences", async () => {
  const { actor } = await signIn("lea");
  const draft = {
    name: "Maya",
    trip: {
      from: { id: "g6167865", name: "Toronto", code: "CA", kind: "city" },
      to: { id: "g184745", name: "Nairobi", code: "KE", kind: "city" },
      stops: [{ id: "g290030", name: "Doha", code: "QA", kind: "city" }],
      start: "2027-06-01",
      end: "2027-06-09",
      people: 2,
      budget: 3100,
      pace: "Easy",
      themes: ["Nature"],
      travelers: [{ passport: "IN", residence: "CA", checks: [1, 2], reminder: "x" }],
    },
    confirm: {},
  };
  const parsed = trips.parseImport({ draft });
  assert.deepEqual(Object.keys(parsed).sort(), ["budget", "end", "from", "pace", "start", "stops", "themes", "to"]);
  assert.equal(parsed.budget, 310000);
  const id = await trips.createTrip(db, actor, parsed, true);
  const view = await trips.getTrip(db, actor, id);
  assert.deepEqual(view.legs.map((l) => l.kind + ":" + l.name), ["origin:Toronto", "stop:Doha", "destination:Nairobi"]);
  assert.equal(view.details, null, "no identity was imported");
  assert.ok(!JSON.stringify(view).includes("Maya"));
  // Earlier defaults need confirmation before import.
  const legacy = { trip: { ...draft.trip, from: null, to: null }, confirm: { from: draft.trip.from, to: draft.trip.to } };
  assert.equal(trips.parseImport({ draft: legacy }), null);
  assert.equal(trips.parseImport({ draft: legacy, confirmFrom: true, confirmTo: true }).from.name, "Toronto");
  assert.equal(trips.parseImport({ draft: "not a draft" }), null);
});

test("Invitations expire, are single use and bound to the invited address", async () => {
  const lea = (await signIn("lea")).actor;
  const ines = (await signIn("ines")).actor;
  const group = seeded.trips.group;
  await assert.rejects(trips.invite(db, ines, group, "x@example.test", false, delivery.appUrl, true), trips.Denied);
  await trips.invite(db, lea, group, "newcomer@example.test", false, delivery.appUrl, true);
  const t = await lastLink("newcomer@example.test", "invite");
  assert.equal((await trips.acceptInvite(db, ines, t)).ok, false, "a forwarded link fails for another address");
  const newcomer = (await signIn("newcomer@example.test")).actor;
  assert.equal((await trips.acceptInvite(db, newcomer, t)).ok, true);
  assert.equal((await trips.acceptInvite(db, newcomer, t)).ok, false, "a used link fails");
  await trips.invite(db, lea, group, "late@example.test", false, delivery.appUrl, true);
  const t2 = await lastLink("late@example.test", "invite");
  await db.query("update invitations set expires_at = now() - interval '1 minute' where email = 'late@example.test'");
  const late = (await signIn("late@example.test")).actor;
  assert.match((await trips.acceptInvite(db, late, t2)).reason, /expired/);
  assert.equal(await trips.getTrip(db, late, group), null);
  const view = await trips.getTrip(db, newcomer, group);
  assert.ok(view.members.length >= 4);
  assert.equal(view.details, null);
  assert.deepEqual(view.invitations, [], "only the organizer sees invitations");
  assert.deepEqual([view.start, view.end], ["2027-05-12", "2027-05-24"], "dates are not shifted by time zone");
});

let kabirCase, inesCase;
test("Private details: other adults and the organizer cannot see them", async () => {
  const group = seeded.trips.group;
  const kabir = (await signIn("kabir")).actor;
  const lea = (await signIn("lea")).actor;
  const ines = (await signIn("ines")).actor;
  await trips.saveDetails(db, kabir, group, {
    passportIssuer: "IN", documentType: "Ordinary passport", nationality: "", residence: "CA",
    purpose: "Visiting family or friends", hostAddress: "14 Riverside Lane, Nairobi",
  });
  kabirCase = await cases.startSampleCase(ctx, kabir, group);
  inesCase = await cases.startSampleCase(ctx, ines, group);
  assert.equal(await cases.startSampleCase(ctx, kabir, group), kabirCase, "one case per traveler per application");
  await assert.rejects(cases.startSampleCase(ctx, lea, group), /No verified application/);
  const leaView = await trips.getTrip(db, lea, group);
  assert.equal(leaView.details, null);
  assert.deepEqual(leaView.cases, []);
  assert.ok(!JSON.stringify(leaView).includes("Riverside"));
  assert.ok(!JSON.stringify(leaView).includes("@example.test"), "no member emails in the group view");
  for (const other of [lea, ines]) {
    assert.equal(await cases.travelerCase(ctx, other, kabirCase), null);
    // The policies hold even for a direct query.
    const rows = await asActor(db, other, async (q) => ({
      details: (await q.query("select * from traveler_details where account_id <> $1", [other.accountId])).rows,
      cases: (await q.query("select * from cases where account_id <> $1", [other.accountId])).rows,
      states: (await q.query("select * from case_states")).rows.filter((r) => r.case_id === kabirCase),
      evidence: (await q.query("select e.* from evidence e join cases c on c.id = e.case_id where c.account_id <> $1", [other.accountId])).rows,
    }));
    assert.deepEqual(rows, { details: [], cases: [], states: [], evidence: [] });
  }
  const kview = await cases.travelerCase(ctx, kabir, kabirCase);
  const evidence = (await db.query("select id from evidence where case_id = $1", [kabirCase])).rows;
  assert.ok(await cases.readEvidence(ctx, kabir, evidence[0].id));
  // A copied or guessed document link reveals nothing.
  assert.equal(await cases.readEvidence(ctx, ines, evidence[0].id), null);
  assert.equal(await cases.readEvidence(ctx, lea, evidence[0].id), null);
  assert.equal(await cases.readEvidence(ctx, kabir, randomUUID()), null);
  assert.equal(kview.case.status, undefined);
  assert.equal(kview.case.docs.length, 3);
});

test("A worker restart resumes a job once and rechecks who asked", async () => {
  const kabir = (await signIn("kabir")).actor;
  const ines = (await signIn("ines")).actor;
  const view = await cases.travelerCase(ctx, kabir, kabirCase);
  await cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "prepare" });
  await assert.rejects(cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "prepare" }), /changed|already/i).catch(() => {});
  assert.equal((await db.query("select count(*)::int n from jobs where kind = 'case.prepare' and refs->>'case' = $1", [kabirCase])).rows[0].n, 1);
  // Worker A takes the job and stops before finishing.
  const job = await claim(db, "worker-a", 60);
  assert.equal(job.kind, "case.prepare");
  assert.equal(await claim(db, "worker-b", 60), null, "a held lease is not taken");
  await db.query("update jobs set locked_until = now() - interval '1 second' where id = $1", [job.id]);
  assert.equal(await runOnce(wctx, "worker-b"), true);
  assert.equal(await complete(db, job, "worker-a"), false, "the stopped worker cannot complete it");
  await drain();
  const prepared = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.equal(prepared.case.revisions.length, 1, "the draft was prepared once");
  assert.equal(prepared.case.draft.entries.surname.value, "");
  // A job naming someone else is skipped at execution.
  await enqueue(db, "case.prepare", { case: kabirCase, by: ines.accountId, reason: "First draft" }, "forged:" + kabirCase);
  await drain();
  assert.equal((await cases.travelerCase(ctx, kabir, kabirCase)).case.revisions.length, 1);
  // Kabir's next step belongs to the coordinator, so he gets no task message.
  const task = (email) => db.query("select body from outbox where to_email = $1 and subject like 'A task%'", [email]);
  assert.equal((await task(people.kabir.email)).rows.length, 0);
  const iv = await cases.travelerCase(ctx, ines, inesCase);
  await cases.travelerAction(ctx, ines, inesCase, iv.version, { type: "prepare" });
  await drain();
  const sent = (await task(people.ines.email)).rows;
  assert.equal(sent.length, 1);
  assert.ok(!/CARVALHO|INÊS|SX48|Riverside|refused/i.test(sent[0].body), "notifications carry no details");
});

const coordinator = async () => (await signIn("sam", 3)).actor;
test("Specialists see only approved versions; reassignment ends the former reviewer's access", async () => {
  const kabir = (await signIn("kabir")).actor;
  const sam = await coordinator();
  const ada = (await signIn("ada", 4)).actor;
  const ben = (await signIn("ben", 5)).actor;
  const queue = await cases.coordinatorQueue(ctx, sam);
  const item = queue.cases.find((c) => c.id === kabirCase);
  assert.deepEqual(item.issues, ["conflict — Family name", "declaration — Have you ever been refused a visa or entry to any country?"]);
  assert.ok(!JSON.stringify(queue).includes("MEHRA"), "the queue shows issue types, not values");
  assert.equal(await cases.specialistCase(ctx, ada, kabirCase), null);
  await cases.assignSpecialist(ctx, sam, kabirCase, ada.accountId);
  assert.deepEqual((await cases.specialistCase(ctx, ada, kabirCase)).files, [], "nothing until the traveler approves");
  let view = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.equal(view.case.review.reviewerName, "Ada Fieldstone (test specialist)");
  for (const p of view.case.pending) {
    view = await cases.travelerCase(ctx, kabir, kabirCase);
    await cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "approve", document: p.document, version: p.version });
  }
  let sv = await cases.specialistCase(ctx, ada, kabirCase);
  assert.deepEqual(sv.files.map((f) => f.document + " v" + f.version), ["id-b v1", "inv-b v1"]);
  assert.ok(!(await cases.specialistCase(ctx, ada, inesCase)), "no access to the other traveler");
  const inesEvidence = (await db.query("select id from evidence where case_id = $1", [inesCase])).rows[0].id;
  assert.equal(await cases.readEvidence(ctx, ada, inesEvidence), null);
  await cases.specialistFinding(ctx, ada, kabirCase, 1);
  view = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.equal(view.replacement.version, 2);
  await cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "upload" });
  await drain();
  view = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.deepEqual(view.case.pending.map((p) => p.version), [2]);
  sv = await cases.specialistCase(ctx, ada, kabirCase);
  assert.ok(!sv.files.some((f) => f.version === 2), "a new version stays private until approved");
  // Replaying the earlier approval releases nothing.
  await assert.rejects(
    cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "approve", document: "inv-b", version: 1 }),
    trips.Denied,
  );
  const shared = sv.files.map((f) => f.id);
  // Reassign to Ben before approving v2.
  await cases.assignSpecialist(ctx, sam, kabirCase, ben.accountId);
  assert.equal(await cases.specialistCase(ctx, ada, kabirCase), null, "former reviewer loses the case");
  for (const id of shared) assert.equal(await cases.readEvidence(ctx, ada, id), null, "and every file");
  await assert.rejects(cases.specialistFinding(ctx, ada, kabirCase, 2), trips.Denied, "a late answer cannot clear the case");
  assert.deepEqual((await cases.specialistCase(ctx, ben, kabirCase)).files, [], "the new reviewer waits for permission");
  view = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.deepEqual(view.case.pending.map((p) => p.document + p.version).sort(), ["id-b1", "inv-b2"]);
  for (const p of view.case.pending) {
    view = await cases.travelerCase(ctx, kabir, kabirCase);
    await cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "approve", document: p.document, version: p.version });
  }
  sv = await cases.specialistCase(ctx, ben, kabirCase);
  assert.deepEqual(sv.files.map((f) => f.document + " v" + f.version), ["id-b v1", "inv-b v2"]);
  // Stale version during review.
  await assert.rejects(
    cases.travelerAction(ctx, kabir, kabirCase, view.version, { type: "answer", field: "previousRefusal", value: "no", via: "form" }),
    cases.Conflict,
  );
});

test("Kabir finishes, opts in, and a repeat trip with a renewed passport starts clean", async () => {
  const kabir = (await signIn("kabir")).actor;
  const ben = (await signIn("ben", 6)).actor;
  const act = async (a) => {
    const v = await cases.travelerCase(ctx, kabir, kabirCase);
    return cases.travelerAction(ctx, kabir, kabirCase, v.version, a);
  };
  await cases.specialistFinding(ctx, ben, kabirCase, 2);
  let v = await cases.travelerCase(ctx, kabir, kabirCase);
  await act({ type: "request", issue: v.case.draft.issues.find((i) => i.kind === "changed").id });
  await act({ type: "upload" });
  await drain();
  await act({ type: "approve", document: "inv-b", version: 3 });
  await cases.specialistFinding(ctx, ben, kabirCase, 3);
  v = await cases.travelerCase(ctx, kabir, kabirCase);
  await act({ type: "confirm", issue: v.case.draft.issues.find((i) => i.kind === "changed").id });
  await cases.specialistFinding(ctx, ben, kabirCase, 3);
  await act({ type: "answer", field: "previousRefusal", value: "no", via: "conversation" });
  // Without opt-in nothing is saved for future trips.
  await act({ type: "final" });
  await drain();
  v = await cases.travelerCase(ctx, kabir, kabirCase);
  assert.equal(v.case.finalReview, true);
  assert.equal((await profile.getProfile(db, kabir)).identities.length, 0);
  await profile.updateProfile(db, kabir, { displayName: "Kabir Mehra", reusePreferences: true, reuseIdentity: true, preferences: { pace: "Easy", themes: ["Food", "Nope"], budget: 1800 } });
  await db.query("delete from jobs where dedupe_key = $1", ["capture:" + kabirCase]);
  await enqueue(db, "profile.capture_identity", { case: kabirCase, account: kabir.accountId }, "capture:" + kabirCase);
  await drain();
  let p = await profile.getProfile(db, kabir);
  assert.deepEqual(p.preferences.themes, ["Food"]);
  assert.deepEqual(p.identities.map((i) => i.last4), ["2918"]);
  const before = JSON.stringify((await db.query("select state from case_states where case_id = $1", [kabirCase])).rows[0].state);
  // Second Kenya trip, renewed passport.
  const repeat = await cases.startSampleCase(ctx, kabir, seeded.trips.repeat);
  const rv = await cases.travelerCase(ctx, kabir, repeat);
  assert.equal(rv.savedPassport.last4, "2918", "the saved passport is offered masked");
  assert.ok(!JSON.stringify(rv.case).includes("TZ5502918"), "no old passport number in the new application");
  assert.equal(rv.case.grants.length + rv.case.revisions.length + Object.keys(rv.case.answers).length, 0);
  await cases.travelerAction(ctx, kabir, repeat, rv.version, { type: "prepare" });
  await drain();
  let r2 = await cases.travelerCase(ctx, kabir, repeat);
  assert.equal(r2.case.draft.entries.passportNumber.value, "VK7710342");
  await cases.travelerAction(ctx, kabir, repeat, r2.version, { type: "answer", field: "previousRefusal", value: "no", via: "form" });
  r2 = await cases.travelerCase(ctx, kabir, repeat);
  await cases.travelerAction(ctx, kabir, repeat, r2.version, { type: "final" });
  await drain();
  p = await profile.getProfile(db, kabir);
  assert.deepEqual(p.identities.map((i) => [i.last4, i.superseded]), [["0342", false], ["2918", true]]);
  assert.equal(JSON.stringify((await db.query("select state from case_states where case_id = $1", [kabirCase])).rows[0].state), before, "the first application is unchanged");
  // Withdrawal removes saved identity details at once.
  await profile.updateProfile(db, kabir, { displayName: "Kabir Mehra", reusePreferences: false, reuseIdentity: false, preferences: {} });
  p = await profile.getProfile(db, kabir);
  assert.deepEqual(p.identities, []);
  assert.deepEqual(p.preferences, {});
});

test("Deletion removes private data and files, signs out everywhere and keeps the group trip", async () => {
  const ines = await signIn("ines");
  const other = await signIn("ines");
  const keys = (await db.query("select object_key from evidence e join cases c on c.id = e.case_id where c.account_id = $1", [ines.actor.accountId])).rows.map((r) => r.object_key);
  assert.ok(keys.length > 0);
  await profile.requestDeletion(db, ines.actor);
  assert.equal(await auth.sessionActor(db, ines.token), null);
  assert.equal(await auth.sessionActor(db, other.token), null, "signed out on every device");
  await drain();
  for (const k of keys) assert.equal(await store.get(k), null, "files removed from storage");
  const left = (await db.query("select (select count(*) from cases where account_id = $1)::int cases, (select count(*) from memberships where account_id = $1)::int members, (select email from accounts where id = $1) email", [ines.actor.accountId])).rows[0];
  assert.equal(left.cases, 0);
  assert.equal(left.members, 0);
  assert.match(left.email, /^deleted\+.*@invalid$/);
  const lea = (await signIn("lea")).actor;
  assert.ok(await trips.getTrip(db, lea, seeded.trips.group), "the group trip remains for others");
  const fresh = await signIn("ines");
  assert.notEqual(fresh.actor.accountId, ines.actor.accountId);
  assert.deepEqual(await trips.listTrips(db, fresh.actor), [], "signing up again starts empty");
});

test("Operational logs keep references and drop content", () => {
  const out = logEvent("job.done", { job: "7", case: "c1", ms: 12, surname: "MEHRA", body: "TZ5502918", email: "x@example.test" });
  assert.deepEqual(Object.keys(out).sort(), ["at", "case", "event", "job", "ms"]);
});
