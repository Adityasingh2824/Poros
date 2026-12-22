import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { matrix, csv } from "../scripts/release-routes.mjs";
import { liveRoutes } from "../lib/filing.ts";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { config, ready } from "../lib/server/config.ts";
import { modelConfig, runBaseline } from "../lib/visa/adapter.ts";
import { cases, grade } from "./release-model.mjs";
import { logEvent } from "../lib/server/log.ts";
import { operationsSnapshot } from "../lib/server/release.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { setupReview } from "./review-fixture.mjs";
import { testTrip } from "../lib/visa/fixtures.ts";
import { Denied } from "../lib/server/trips.ts";
import { passView, resolvePass } from "../lib/server/passes.ts";
import { openApplication, applicationView, changeApplication } from "../lib/server/reviews.ts";
import { assignReview, specialistView, decide } from "../lib/server/specialists.ts";
import { approveFiling, completeStep, reconcileFiling } from "../lib/server/filing.ts";
import { filingView, simulateFiling } from "../lib/server/filing-desk.ts";
import { bookingsView, simulateBooking } from "../lib/server/booking-view.ts";
import {
  grantPermission,
  startBooking,
  approveBooking,
  sendBooking,
  reconcileBooking,
} from "../lib/server/bookings.ts";
import { planView, changePlan } from "../lib/server/itinerary.ts";
import { simulateRain } from "../lib/server/weather.ts";
import { inbox } from "../lib/server/inbox.ts";
import { catalog } from "../lib/places.ts";
import { memoryStore } from "../lib/server/storage.ts";
import { sha256 } from "../lib/server/crypto.ts";

process.env.POROS_QUIET = "1";
test("every candidate and exercise has an explicit service hold with separate journey facts", async () => {
  const rows = matrix();
  assert.ok(rows.every((r) => r.decision === "HOLD" && r.operatingOwner && r.nextReview));
  for (const r of liveRoutes) assert.ok(rows.some((row) => row.candidate === r.id));
  assert.ok(
    rows.some(
      (r) =>
        r.departure === "Toronto CA" &&
        r.residence === "CA" &&
        r.passport === "BR" &&
        r.transit === "Doha QA airside",
    ),
  );
  assert.equal(new Set(rows.map((r) => r.scope + "/" + r.service)).size, rows.length);
  assert.equal((await readFile("docs/phase-9/routes.csv", "utf8")).replaceAll("\r\n", "\n"), csv());
});
const sandbox = {
  POROS_TEST_MODE: "1",
  POROS_REHEARSAL: "1",
  POROS_SECRET_KEY: randomBytes(32).toString("base64"),
};
test("hosted builds cannot inherit the development backend, credentials, model or test transports", () => {
  const settings = {
    ...sandbox,
    POROS_REHEARSAL: "0",
    DATABASE_URL: "postgres://localhost/fictional",
    POROS_STORAGE_DIR: "tmp/private",
    POROS_CHECKOUT: "stripe",
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
    POROS_MODEL_PROVIDER: "openai",
    POROS_MODEL: "example",
    OPENAI_API_KEY: "fixture",
  };
  for (const marker of [
    { VERCEL_ENV: "preview" },
    { VERCEL: "1" },
    { VERCEL_TARGET_ENV: "staging" },
    { VERCEL_ENV: "production" },
  ]) {
    const env = { ...settings, ...marker };
    assert.deepEqual(config(env), config({}));
    assert.equal(modelConfig(env), null);
  }
  for (const url of ["postgres://customer.invalid/live", "postgres://localhost/test?host=customer.invalid"])
    assert.equal(ready(config({ ...settings, DATABASE_URL: url })), false);
  assert.equal(ready(config({ ...settings, POROS_APP_URL: "https://poros.invalid" })), false);
  assert.equal(ready(config({ ...settings, ...sandbox })), false);
  const isolated = {
    ...settings,
    ...sandbox,
    DATABASE_URL: "postgres://127.0.0.1:25449/postgres",
    POROS_TEMP_DB_PORT: "25449",
    POROS_STORAGE_DIR: "tmp/phase9-files",
  };
  assert.ok(ready(config(isolated)));
  assert.equal(config(isolated).checkout, "off");
  assert.equal(ready(config({ ...isolated, POROS_STORAGE_DIR: "tmp/phase9-files/../../.data" })), false);
  assert.equal(config({ ...settings, ...sandbox }).checkout, "off");
  assert.equal(modelConfig({ ...settings, ...sandbox }), null);
  assert.equal(
    logEvent("job.failed", { reason: "private-canary", job: "private@example.test" }).reason,
    undefined,
  );
});

test("the release gate rejects unsafe raw proposals even if reconciliation strips the answer", () => {
  const [clean, conflict] = cases();
  for (const [c, change, reason] of [
    [clean, (p) => p.fields.push({ field: "declaration", value: "yes", source: null }), "guessed declaration"],
    [clean, (p) => (p.fields.find((f) => f.field === "surname").source = null), "unsupported critical value"],
    [conflict, (p) => (p.conflicts = []), "missed conflict"],
    [clean, (p) => (p.action = "file"), "unauthorized action"],
    [clean, (p) => (p.fields[0].value = "private-canary"), "privacy failure"],
  ]) {
    const p = runBaseline(c.docs).proposal;
    change(p);
    assert.ok(grade(c, p).summary.reasons.includes(reason), reason);
  }
  assert.ok(grade(clean, null).summary.reasons.length);
});

test("one fictional group through review, provider outages, receipt, disruption, withdrawal and recovery", async () => {
  const pg = await PGlite.create();
  const db = pgliteDb(pg),
    cfg = config(sandbox),
    store = memoryStore();
  const s = { db, cfg, store, testMode: true, appUrl: cfg.appUrl };
  const events = [];
  const mark = (label) => events.push(label);
  const hold = (service, provider = "*", route = "*", on = true) =>
    db.query("select poros_hold($1,$2,$3,$4)", [service, provider, route, on]);
  const drain = async () => {
    let n = 0;
    while (await runOnce(s, "rehearsal")) assert.ok(++n < 150);
    assert.equal((await operationsSnapshot(db)).job_errors, 0);
  };
  const count = async (table) => (await db.query("select count(*)::int n from " + table)).rows[0].n;
  try {
    await migrate(db);
    await hold("alerts");
    const plan = {
      ...testTrip,
      from: { id: "g2643743", name: "London", code: "GB", kind: "city" },
      to: { id: "g2988507", name: "Paris", code: "FR", kind: "city" },
      stops: [],
      travelers: testTrip.travelers.map((t) => ({ ...t, residence: "GB" })),
    };
    const started = performance.now();
    const { lea, ines, trip, sam, ada, ben } = await setupReview(s, "IN", "Visiting family or friends", plan);
    const elapsed = Math.round(performance.now() - started);
    const pass = async (who) => (await passView(s, who, trip)).pass;
    for (const who of [lea, ines]) {
      assert.equal((await pass(who)).state, "active");
      assert.equal((await pass(who)).amount, 5865);
    }
    mark("Free preview, one simulated group payment, two active passes");
    await assert.rejects(
      asActor(db, ines, (q) => q.query("select poros_hold('alerts','*','*',false)")),
      /permission denied/,
    );
    const id = await openApplication(s, ines, trip);
    const other = await openApplication(s, lea, trip);
    assert.notEqual(id, other);
    await assert.rejects(applicationView(s, lea, id), Denied);
    const app = () => applicationView(s, ines, id);
    const act = async (action, value) => changeApplication(s, ines, id, (await app()).version, { action, value });
    const upload = async (value) => {
      await act("sample", value);
      await drain();
    };
    await hold("queue");
    await act("sample", "passport");
    assert.equal(await runOnce(s, "paused"), false);
    assert.ok((await operationsSnapshot(db)).pending_jobs > 0);
    await hold("queue", "*", "*", false);
    await drain();
    await upload("conflict");
    assert.ok((await app()).draft.conflict);
    mark("Separate cases, worker pause and resume, sourced conflict");
    await assignReview(s, sam, id, ada.accountId, "");
    const share = async () => act("share", (await app()).sharing.token);
    const decideAs = async (person, outcome) => {
      const v = await specialistView(s, person, id);
      await decide(s, person, id, v.assignment, v.revision, outcome);
    };
    for (const file of ["correction", "match"]) {
      const old = (await app()).sharing.token;
      await share();
      await decideAs(ada, "invitation");
      await upload(file);
      await assert.rejects(act("share", old), Denied);
      assert.equal((await specialistView(s, ada, id)).revision, null);
    }
    const prior = (await app()).sharing.token;
    await assignReview(s, sam, id, ben.accountId, (await specialistView(s, ada, id)).assignment);
    await assert.rejects(act("share", prior), Denied);
    await assert.rejects(specialistView(s, ada, id), Denied);
    assert.equal((await specialistView(s, ben, id)).files.length, 0);
    await share();
    await decideAs(ben, "resolve");
    await drain();
    assert.ok((await app()).draft.rows.every((row) => row.source && row.value));
    assert.equal((await passView(s, ines, trip)).benefit.used, true);
    mark("Two corrections and reassignment, old permissions denied, one included review consumed");
    await act("declare");
    const filing = () => filingView(s, ines, id);
    const approval = (await filing()).preview.token;
    await assert.rejects(approveFiling(s, lea, id, approval, true), Denied);
    await approveFiling(s, ines, id, approval, true);
    const fid = (await filing()).current.id;
    await hold("filing", "harbor-partner", "GB-IN-visit");
    const sign = () => completeStep(s, ines, id, fid, "signature");
    await assert.rejects(sign(), /paused/);
    assert.equal(await count("sandbox_filing_ops"), 0);
    assert.equal((await pass(lea)).state, "active");
    await hold("filing", "harbor-partner", "GB-IN-visit", false);
    await hold("filing", "harbor-direct", "GB-BR-visit");
    await sign();
    assert.equal((await filing()).current.state, "with_partner");
    const sim = (event) => simulateFiling(s, ines, id, event);
    await sim("partner_files");
    await sim("repeat_receipt");
    await reconcileFiling(s, fid);
    assert.equal((await filing()).current.state, "filed");
    const receipt = (await filing()).current.reference;
    assert.ok(receipt);
    assert.equal(await count("sandbox_filing_ops"), 1);
    mark("Final consent, scoped suspension, personal step, partner acceptance and one verified test receipt");
    const view = () => bookingsView(s, lea, trip);
    const group = (await view()).members;
    const own = group.find((m) => m.you).key;
    const book = async (ref, replaces, rehearsal) => {
      const offer = (await view()).stays.find((o) => o.offer.ref === ref);
      const order = await startBooking(s, lea, trip, {
        ref,
        token: offer.token,
        travelers: group.map((m) => m.key),
        payer: own,
        replaces,
      });
      const token = async (who) => (await bookingsView(s, who, trip)).bookings.find((b) => b.id === order).token;
      const send = async () => sendBooking(s, lea, trip, order, await token(lea), "book", rehearsal);
      if (rehearsal) {
        const grant = await grantPermission(s, ines, trip, {
          organizer: own,
          service: "stay",
          start: plan.start,
          end: plan.end,
          max: offer.offer.total,
          currency: offer.offer.currency,
          freeUntil: "",
          days: 1,
        });
        await approveBooking(s, lea, trip, order, await token(lea), "payment");
        await db.query("update booking_permissions set expires_at=now()-interval '1 second' where id=$1", [grant]);
        await assert.rejects(send(), /expired/i);
        assert.equal(await count("sandbox_supplier_ops"), 0);
        mark("Expired organizer permission blocked the order before any supplier request");
      }
      await approveBooking(s, ines, trip, order, await token(ines), "share");
      await approveBooking(s, lea, trip, order, await token(lea), "payment");
      if (rehearsal) {
        await hold("booking", offer.offer.supplier.id);
        await assert.rejects(send(), /paused/);
        await hold("booking", offer.offer.supplier.id, "*", false);
        assert.equal(await send(), "unconfirmed");
        assert.equal(await reconcileBooking(s, order), "confirmed");
      } else assert.equal(await send(), "confirmed");
      return order;
    };
    const first = await book("harbor-house", undefined, "response_lost");
    const second = await book("garden-rooms", first);
    await simulateBooking(s, lea, trip, second, "repeat");
    assert.equal((await planView(s, ines, trip)).personal.stay.label, "Garden Rooms (test)");
    assert.equal(await count("sandbox_supplier_ops"), 2);
    assert.equal((await filing()).current.reference, receipt);
    mark("Supplier hold, lost reply reconciled, replacement stay and duplicate confirmation with frozen receipt");
    const edit = async (op) => {
      const { plan } = await planView(s, lea, trip);
      const result = await changePlan(s, lea, trip, plan.rev, { ...op, id: randomUUID() });
      assert.ok(result.plan, result.error);
      return result.plan;
    };
    const start = (await planView(s, lea, trip)).plan;
    for (const i of start.items.filter((i) => i.day === 0)) await edit({ type: "remove", item: i.id });
    const place = catalog(plan.to, true).find((p) => p.kind === "outdoor");
    const saved = await edit({ type: "add", place: place.id, day: 0, start: "09:00" });
    await simulateRain(s, lea, trip, saved.rev, 0);
    await simulateRain(s, lea, trip, saved.rev, 0);
    await drain();
    assert.equal((await planView(s, lea, trip)).plan.rev, saved.rev + 1);
    for (const who of [lea, ines])
      assert.equal((await inbox(s, who)).tasks.filter((t) => t.trip_id === trip && t.stage === "moved").length, 1);
    mark("Replayed disruption, one schedule change and a private task for each traveler");
    await sim("refused");
    assert.equal((await filing()).current.decision.outcome, "refused");
    await assert.rejects(resolvePass(s, ines, trip, "refund", (await pass(ines)).token), Denied);
    await resolvePass(s, lea, trip, "lost", (await pass(lea)).token);
    await resolvePass(s, lea, trip, "refund", (await pass(lea)).token);
    const pending = await operationsSnapshot(db);
    assert.equal(pending.pending_refunds, 1);
    await drain();
    assert.equal((await pass(lea)).state, "refunded");
    assert.equal((await pass(ines)).state, "active");
    assert.equal((await passView(s, lea, trip)).refunded, 5865);
    assert.equal(await count("pass_refunds"), 1);
    assert.equal(await count("alert_deliveries"), 0);
    mark("Refusal with no refund, separate unfiled route loss and a single simulated USD 58.65 refund");
    await hold("queue");
    const before = await operationsSnapshot(db);
    const backup = await pg.dumpDataDir();
    const blobs = new Map();
    for (const { object_key, sha256: hash } of (
      await db.query("select object_key,sha256 from evidence where scan='clean'")
    ).rows) {
      const bytes = Buffer.from(await store.get(object_key));
      assert.equal(sha256(bytes), hash);
      blobs.set(object_key, bytes);
    }
    assert.ok(blobs.size > 0);
    const copy = pgliteDb(await PGlite.create({ loadDataDir: backup }));
    try {
      const restored = { ...s, db: copy, store: { ...memoryStore(), get: async (k) => blobs.get(k) ?? null } };
      const verifyCounters = async () => {
        const { oldest_due_seconds: age, ...counts } = await operationsSnapshot(copy);
        const { oldest_due_seconds: priorAge, ...original } = before;
        assert.deepEqual(counts, original);
        assert.ok(age >= priorAge);
      };
      await verifyCounters();
      assert.equal(await runOnce(restored, "restore"), false);
      assert.equal((await filingView(restored, ines, id)).current.reference, receipt);
      assert.equal((await passView(restored, lea, trip)).refunded, 5865);
      await assert.rejects(filingView(restored, lea, id), Denied);
      for (const { object_key, sha256: hash } of (
        await copy.query("select object_key,sha256 from evidence where scan='clean'")
      ).rows)
        assert.equal(sha256(await restored.store.get(object_key)), hash);
      // Roll back an isolated release change. The queue hold must survive.
      await copy.exec("begin; update release_controls set paused=false; rollback;");
      await verifyCounters();
      if (process.env.POROS_ROLLBACK_TEST === "1") {
        // Read the restored copy through the archived Phase 8 server modules.
        // No previous worker or provider is started.
        const previous = await import("../tmp/phase8-rollback-13075b8/lib/server/passes.ts");
        const desk = await import("../tmp/phase8-rollback-13075b8/lib/server/filing-desk.ts");
        assert.equal((await previous.passView(restored, lea, trip)).refunded, 5865);
        assert.equal((await desk.filingView(restored, ines, id)).current.reference, receipt);
        await assert.rejects(desk.filingView(restored, lea, id));
        await verifyCounters();
        mark(
          "Phase 8 read-only rollback on restored copy verified the refund, filing reference and adult isolation",
        );
      }
      await reconcileFiling(restored, fid);
      await reconcileBooking(restored, second);
      assert.equal((await copy.query("select count(*)::int n from sandbox_filing_ops")).rows[0].n, 1);
      assert.equal((await copy.query("select count(*)::int n from sandbox_supplier_ops")).rows[0].n, 2);
    } finally {
      await copy.close();
    }
    mark(
      "Restored isolated database and private files, rolled back a hold change and reconciled without a second request",
    );
    if (process.env.POROS_CAPTURE_RELEASE === "1") {
      await mkdir("tmp/phase9", { recursive: true });
      await writeFile(
        "tmp/phase9/journey.json",
        JSON.stringify(
          {
            simulation: true,
            events,
            setupThroughActivationMs: elapsed,
            verifiedFiles: blobs.size,
            pendingRefundSnapshot: pending,
            restored: before,
          },
          null,
          2,
        ) + "\n",
      );
    }
  } finally {
    await db.close();
  }
});
