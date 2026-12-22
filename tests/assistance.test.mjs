import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { config } from "../lib/server/config.ts";
import { migrate } from "../lib/server/migrate.ts";
import { memoryStore } from "../lib/server/storage.ts";
import { claim, complete } from "../lib/server/queue.ts";
import { runOnce } from "../lib/server/jobs.ts";
import { changePlan, planView } from "../lib/server/itinerary.ts";
import { simulateRain } from "../lib/server/weather.ts";
import { scheduleMonitoring, simulateFailure } from "../lib/server/assistance.ts";
import { acknowledge, inbox, operations, saveAlerts, undoRain } from "../lib/server/inbox.ts";
import { openApplication, applicationView, changeApplication } from "../lib/server/reviews.ts";
import { assignReview, decide, specialistView } from "../lib/server/specialists.ts";
import { Denied, removeMember } from "../lib/server/trips.ts";
import { setupReview } from "./review-fixture.mjs";
import { rainTrip } from "./inbox-fixture.mjs";

process.env.POROS_QUIET = "1";
const cfg = config({ POROS_TEST_MODE: "1", POROS_SECRET_KEY: randomBytes(32).toString("base64") });
let db, s, actors;
before(async () => {
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  s = { db, cfg, store: memoryStore(), testMode: true, appUrl: cfg.appUrl };
  actors = await setupReview(s);
});
after(() => db.close());
const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
const drain = async () => {
  let count = 0;
  while (await runOnce(s, "resumed")) assert.ok(++count < 100, "queue did not drain");
  assert.deepEqual(await rows("select kind,last_error from jobs where last_error is not null"), []);
};
const task = async (actor, id) => (await inbox(s, actor, id)).tasks[0];
const edit = async (actor, trip, rev, op) => {
  const r = await changePlan(s, actor, trip, rev, { id: randomUUID(), ...op });
  assert.ok(r.plan, r.error);
  return r.plan;
};

test("two morning alerts and a worker restart move one walk, keep 11:00 fixed and respect later edits and rejection", async () => {
  const { lea, ines } = actors;
  const { id, plan } = await rainTrip(s, lea);
  await assert.rejects(simulateRain(s, ines, id, plan.rev, 0), Denied);
  await assert.rejects(simulateRain({ ...s, cfg: { ...cfg, testMode: false } }, lea, id, plan.rev, 0), Denied);
  const event = await simulateRain(s, lea, id, plan.rev, 0);
  assert.ok(event);
  assert.equal(await simulateRain(s, lea, id, plan.rev, 0), undefined);
  const interrupted = await claim(db, "stopped");
  assert.equal(interrupted.kind, "assist.sync");
  assert.deepEqual(Object.keys(interrupted.refs), ["event"]);
  await rows("update jobs set locked_until=now()-interval '1 second' where id=$1", interrupted.id);
  await drain();
  assert.equal(await complete(db, interrupted, "stopped"), false);
  const changed = (await planView(s, lea, id)).plan;
  const ticket = plan.items[1];
  assert.equal(changed.rev, plan.rev + 1);
  assert.equal(ticket.start, "11:00");
  assert.deepEqual(
    changed.items.find((i) => i.locked),
    ticket,
  );
  assert.equal(changed.items.find((i) => !i.locked).start, "15:00");
  assert.equal(changed.changes[0].before.length, 1);
  const tasks = (await inbox(s, lea)).tasks.filter((t) => t.trip_id === id);
  assert.equal(tasks.length, 1);
  const [rain] = tasks;
  assert.match(
    rain.detail,
    /09:00 to 15:00.*Museum ticket stays at 11:00.*Revised.*15 min travel.*US\$15 per person/s,
  );
  assert.equal((await rows("select * from alert_deliveries where task_id=$1", rain.id)).length, 1);
  await assert.rejects(undoRain(s, ines, rain.id, rain.version), Denied);
  const manual = await edit(lea, id, changed.rev, {
    type: "own",
    day: 0,
    name: "Afternoon tea",
    start: "17:00",
    minutes: 30,
    cost: null,
    fixed: false,
  });
  let next = manual;
  for (let i = 0; i < 12; i++)
    next = await edit(lea, id, next.rev, { type: "pin", item: manual.items.at(-1).id, on: i % 2 === 0 });
  await undoRain(s, lea, rain.id, rain.version);
  await drain();
  const restored = (await planView(s, lea, id)).plan;
  assert.deepEqual(restored.items, [...plan.items, manual.items.at(-1)]);
  assert.equal((await task(lea, rain.id)).stage, "restored");
  assert.ok((await task(lea, rain.id)).history.some((h) => h.detail === rain.detail));
  assert.equal(await simulateRain(s, lea, id, restored.rev, 0), undefined);
  assert.equal((await rows("select outcome from watch_events where id=$1", event))[0].outcome, "rejected");
  assert.deepEqual(await rows("select id from booking_orders where trip_id=$1", id), []);
});

test("an edit racing a forecast makes it stale, and undo refuses to push a newer stop aside", async () => {
  const { lea } = actors;
  const { id, plan } = await rainTrip(s, lea);
  const event = await simulateRain(s, lea, id, plan.rev, 0);
  const pinned = await edit(lea, id, plan.rev, { type: "pin", item: plan.items[0].id, on: true });
  await drain();
  assert.equal((await rows("select outcome from watch_events where id=$1", event))[0].outcome, "stale");
  assert.deepEqual((await planView(s, lea, id)).plan, pinned);
  const fresh = await edit(lea, id, pinned.rev, { type: "pin", item: plan.items[0].id, on: false });
  await simulateRain(s, lea, id, fresh.rev, 0);
  await drain();
  const rain = (await inbox(s, lea)).tasks.find((t) => t.trip_id === id);
  const latest = await edit(lea, id, fresh.rev + 1, {
    type: "own",
    day: 0,
    name: "Breakfast",
    start: "09:15",
    minutes: 30,
    cost: null,
    fixed: false,
  });
  await assert.rejects(undoRain(s, lea, rain.id, rain.version), Denied);
  assert.deepEqual((await planView(s, lea, id)).plan, latest);
  await drain();
});

async function correction(group, stopBeforeDelivery = false) {
  const { ines, sam, ada, trip } = group;
  const id = await openApplication(s, ines, trip);
  const view = () => applicationView(s, ines, id);
  const act = async (action, value) => changeApplication(s, ines, id, (await view()).version, { action, value });
  await act("sample", "passport");
  await drain();
  await act("sample", "conflict");
  await drain();
  await assignReview(s, sam, id, ada.accountId, "");
  await act("share", (await view()).sharing.token);
  const v = await specialistView(s, ada, id);
  await decide(s, ada, id, v.assignment, v.revision, "invitation");
  if (stopBeforeDelivery) {
    while (!(await rows("select 1 from inbox_tasks where case_id=$1 and stage='upload'", id)).length)
      assert.ok(await runOnce(s, "before-restart"));
  } else await drain();
  const list = async () => (await inbox(s, ines)).tasks.filter((t) => t.case_id === id);
  assert.equal((await list()).length, 1);
  const [upload] = await list();
  assert.equal(upload.stage, "upload");
  return { id, act, view, upload, list };
}

test("one private review, replacement before reminder, opt-out, changed local time, bounce and separate approval", async () => {
  const { lea, ines, sam, ada } = actors;
  const { id, view, act, upload, list } = await correction(actors);
  const old = await rows(
    "select id from jobs where kind='assist.reminder' and refs->>'task'=$1 and refs->>'version'=$2",
    upload.id,
    String(upload.version),
  );
  assert.equal(old.length, 1);
  await rows("update jobs set run_after=now() where id=$1", old[0].id);
  await rows("update assignments set due_at=now()+interval '1 hour' where case_id=$1", id);
  await saveAlerts(s, ines, { email: true, whatsapp: true, zone: "America/Toronto" });
  await act("sample", "match");
  await saveAlerts(s, ines, { email: true, whatsapp: false, zone: "Pacific/Auckland" });
  await drain();
  const [waiting] = await list();
  assert.equal((await list()).length, 1);
  assert.equal(waiting.id, upload.id);
  assert.equal(waiting.title, "Waiting for your approval");
  assert.equal(waiting.approved_at, null);
  assert.equal(waiting.resolved_at, null);
  const deliveries = await rows("select * from alert_deliveries where task_id=$1", upload.id);
  assert.ok(deliveries.every((d) => d.purpose !== "reminder" && d.channel === "email"));
  const last = deliveries.find((d) => d.version === waiting.version);
  assert.ok(last.urgent && last.body.includes("Pacific/Auckland"));
  assert.match(last.body, new RegExp("/inbox\\?task=" + waiting.id));
  assert.doesNotMatch(
    JSON.stringify(deliveries),
    /Inês|identity|passport|invitation|specialist|Carvalho|1992|Sousa|conflict|approval/i,
  );
  const mail = await rows("select distinct to_email from outbox where body like $1", "%" + waiting.id + "%");
  assert.deepEqual(mail, [{ to_email: ines.email }]);
  await assert.rejects(inbox(s, lea, waiting.id), Denied);
  await assert.rejects(acknowledge(s, lea, waiting.id, waiting.version), Denied);
  await assert.rejects(acknowledge(s, ines, waiting.id, upload.version), Denied);
  assert.equal((await task(ines, waiting.id)).acknowledged_at, null);
  await acknowledge(s, ines, waiting.id, waiting.version);
  assert.ok((await task(ines, waiting.id)).acknowledged_at);
  assert.equal((await task(ines, waiting.id)).approved_at, null);
  assert.equal((await specialistView(s, ada, id)).revision, null);
  assert.equal(await simulateFailure(s, last.id), true);
  assert.equal(await simulateFailure(s, last.id), false);
  assert.ok((await operations(s, sam)).find((f) => f.id === waiting.id).failed);
  await assert.rejects(operations(s, ada), Denied);
  await assert.rejects(operations(s, { ...sam, level: 1 }), Denied);
  await assert.rejects(
    asActor(db, lea, (q) => q.query("select * from inbox_tasks")),
    /permission denied/,
  );
  const share = (await view()).sharing.token;
  await assert.rejects(
    changeApplication(s, lea, id, (await view()).version, { action: "share", value: share }),
    Denied,
  );
  await act("share", share);
  await drain();
  const [shared] = await list();
  assert.ok(shared.approved_at);
  assert.equal(shared.stage, "shared");
  assert.equal(shared.resolved_at, null);
  const v = await specialistView(s, ada, id);
  await drain();
  assert.equal((await list())[0].stage, "reviewing");
  await decide(s, ada, id, v.assignment, v.revision, "resolve");
  await drain();
  assert.equal((await list()).length, 1);
  assert.ok((await list())[0].resolved_at);
});

test("a delayed record and reminder coalesce, a changed zone is used and opt-out stops the queued phone alert", async () => {
  const group = await setupReview(s);
  const { ines } = group;
  await saveAlerts(s, ines, { email: true, whatsapp: true, zone: "UTC" });
  const { upload } = await correction(group, true);
  // Restart after the clock has passed both scheduled sends.
  const due = await rows(
    "update jobs set run_after=now() where status='queued' and refs->>'task'=$1 and refs->>'version'=$2 and kind in ('assist.record','assist.reminder') returning id",
    upload.id,
    String(upload.version),
  );
  assert.equal(due.length, 2);
  const original = Date.now;
  try {
    Date.now = () => upload.due_at.getTime() - 3600_000;
    await saveAlerts(s, ines, { email: true, whatsapp: false, zone: "America/Toronto" });
    await drain();
    const alerts = await rows(
      "select channel,body,urgent from alert_deliveries where task_id=$1 and version=$2",
      upload.id,
      upload.version,
    );
    assert.equal(alerts.length, 1);
    assert.ok(alerts[0].channel === "email" && alerts[0].urgent && alerts[0].body.includes("America/Toronto"));
  } finally {
    Date.now = original;
  }
});

test("keeping a replacement private cancels approval prompts without resolving the issue", async () => {
  const group = await setupReview(s);
  const { id, act, view, list } = await correction(group);
  await act("sample", "match");
  await drain();
  const [before] = await list();
  assert.equal(before.stage, "approval");
  await act("keep", (await view()).sharing.token);
  await rows("update jobs set run_after=now() where kind='assist.reminder' and refs->>'task'=$1", before.id);
  await drain();
  const [held] = await list();
  assert.equal(held.stage, "private");
  assert.equal(held.approved_at, null);
  assert.equal(held.resolved_at, null);
  assert.equal((await specialistView(s, group.ada, id)).revision, null);
  assert.deepEqual(
    await rows(
      "select id from jobs where kind='assist.reminder' and refs->>'task'=$1 and refs->>'version'=$2",
      held.id,
      String(held.version),
    ),
    [],
  );
  assert.deepEqual(
    await rows("select id from alert_deliveries where task_id=$1 and version=$2", held.id, held.version),
    [],
  );
});

test("several saved itinerary edits leave a single current update for the other traveler", async () => {
  const { lea, ines, trip } = await setupReview(s);
  const { plan } = await planView(s, lea, trip);
  const item = plan.items.find((i) => !i.locked).id;
  const first = await edit(lea, trip, plan.rev, { type: "pin", item, on: true });
  const second = await edit(lea, trip, first.rev, { type: "pin", item, on: false });
  await drain();
  const updates = await rows("select id,account_id,detail from inbox_tasks where trip_id=$1", trip);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].account_id, ines.accountId);
  assert.ok(updates[0].detail.includes("revision " + second.rev));
  await assert.rejects(inbox(s, lea, updates[0].id), Denied);
  assert.deepEqual(await rows("select id from alert_deliveries where task_id=$1", updates[0].id), []);
});

test("quiet hours defer an urgent alert and removing the traveler stops the deferred delivery", async () => {
  const group = await setupReview(s);
  const { lea, ines, trip } = group;
  await saveAlerts(s, ines, { email: false, whatsapp: true, zone: "UTC" });
  const { id, upload } = await correction(group, true);
  const noon = new Date(upload.due_at);
  noon.setUTCHours(12, 0, 0, 0);
  await rows("update assignments set due_at=$1 where case_id=$2", noon, id);
  const original = Date.now;
  try {
    Date.now = () => noon.getTime() - 14 * 3600_000; // 22:00 the previous evening
    await drain();
    const postponed = await rows(
      "select id from jobs where kind='assist.record' and status='queued' and refs->>'task'=$1",
      upload.id,
    );
    assert.equal(postponed.length, 1);
    await removeMember(db, lea, trip, ines.accountId);
    Date.now = () => noon.getTime() - 4 * 3600_000;
    await rows("update jobs set run_after=now() where id=$1", postponed[0].id);
    await drain();
    assert.deepEqual(await rows("select id from alert_deliveries where task_id=$1", upload.id), []);
  } finally {
    Date.now = original;
  }
});

test("monitored availability, urgent template, expired reviewer deadline and removed membership", async () => {
  const group = await setupReview(s);
  const { ines, sam, lea, trip, ada } = group;
  const { id, upload, list } = await correction(group);
  await assert.rejects(saveAlerts(s, ines, { email: true, whatsapp: true, zone: "Invalid" }), Denied);
  await saveAlerts(s, ines, { email: false, whatsapp: true, zone: "UTC" });
  await rows("update assignments set due_at=now()+interval '30 minutes' where case_id=$1", id);
  await scheduleMonitoring(s);
  await drain();
  const [wa] = await rows("select * from alert_deliveries where task_id=$1 and channel='whatsapp'", upload.id);
  assert.ok(wa.urgent);
  assert.equal(wa.template, "poros-urgent-test-v1");
  assert.equal(
    (await list())[0].due_at.getTime(),
    (await rows("select due_at from assignments where case_id=$1", id))[0].due_at.getTime(),
  );
  await rows("update review_scopes set available=false where email=$1", ada.email);
  const inspect = async () => {
    await rows("update jobs set status='queued',run_after=now() where kind='assist.inspect'");
    await drain();
  };
  await inspect();
  assert.ok((await operations(s, sam)).some((f) => f.id === upload.id && f.missing));
  await rows("update review_scopes set available=true where email=$1", ada.email);
  await rows("update assignments set due_at=now()-interval '1 minute' where case_id=$1", id);
  await inspect();
  assert.equal((await list())[0].stage, "overdue");
  assert.ok((await operations(s, sam)).some((f) => f.id === upload.id && f.late));
  assert.equal((await list()).length, 1);
  await removeMember(db, lea, trip, ines.accountId);
  await assert.rejects(inbox(s, ines, upload.id), Denied);
  assert.doesNotMatch(
    JSON.stringify(await rows("select refs,last_error from jobs where kind like 'assist.%'")),
    /@|passport|invitation|Carvalho|1992|Sousa|whatsapp|conflict|approval/i,
  );
});
