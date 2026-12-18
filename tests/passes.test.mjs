import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import Stripe from "stripe";
import { pgliteDb, asActor } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrate.ts";
import { config } from "../lib/server/config.ts";
import { seed, people } from "../lib/server/seed.ts";
import { createTrip, invite, acceptInvite, saveDetails, Denied } from "../lib/server/trips.ts";
import { passView, resolvePass } from "../lib/server/passes.ts";
import { agree, checkout, localCheckout, checkPayment, reconcileRefund, webhook } from "../lib/server/payments.ts";
import { testTrip } from "../lib/visa/fixtures.ts";
import { assess, sandboxRules, registry } from "../lib/coverage.ts";
import { passPrice } from "../lib/travel.ts";
import { runOnce } from "../lib/server/jobs.ts";

const day = "2026-12-18";
const person = (code) => ({
  ...testTrip.travelers[0],
  passport: code,
  nationality: code,
  transit: ["airside"],
  existingPermission: "no",
});
const check = (facts, route = testTrip, rules = sandboxRules) => assess(route, facts, rules, day);

test("per-traveler decisions on one route never imply authority, including when a rule expires", () => {
  const f = person("IN");
  for (const [issuer, outcome] of Object.entries({
    IN: "visitor",
    PT: "authorization",
    BR: "evisa",
    NZ: "exempt",
    CA: "personal",
  }))
    assert.equal(check(person(issuer)).kind, outcome);
  assert.match(check(person("NZ")).actions[0], /arrival/);
  assert.equal(check(person("CA")).permissions.filing, false);
  assert.equal(check(f).permissions.tracking, true);
  const rule = sandboxRules.find((r) => r.id === check(f).evidence.id);
  for (const change of [
    { reviewBy: day },
    { effective: "2028-01-01" },
    { through: "2027-05-23" },
    { owner: "" },
    { source: "" },
  ]) {
    const r = check(f, testTrip, [{ ...rule, ...change }]);
    assert.equal(r.kind, "assessment");
    assert.ok(!Object.values(r.permissions).some(Boolean));
  }
  assert.equal(check(f, testTrip, [rule, { ...rule, kind: "exempt" }]).kind, "assessment");
  assert.equal(check(f, testTrip, registry(false)).kind, "unverified");
  assert.equal(
    check(f, testTrip, [{ ...rule, channels: rule.channels.map((c) => ({ ...c, reviewBy: day })) }]).permissions
      .filing,
    false,
  );
  const withoutFiling = check(f, testTrip, [
    { ...rule, permissionsEvidence: { ...rule.permissionsEvidence, filing: undefined } },
  ]);
  assert.equal(withoutFiling.permissions.review, true);
  assert.equal(withoutFiling.permissions.filing, false);
  assert.deepEqual(withoutFiling.channels, []);
  for (const change of [{ transit: [] }, { nationality: "" }, { existingPermission: "" }, { residence: "" }])
    assert.equal(check({ ...f, ...change }).kind, "missing");
  for (const change of [
    { nationality: "PT" },
    { residence: "IN" },
    { transit: ["enter"] },
    { purpose: "Work" },
    { docType: "Diplomatic passport" },
  ])
    assert.equal(check({ ...f, ...change }).kind, "unverified");
  for (const change of [
    { stops: [] },
    { from: testTrip.to },
    { to: { ...testTrip.to, kind: "custom" } },
    { end: "2027-06-12" },
  ])
    assert.equal(check(f, { ...testTrip, ...change }).kind, "unverified");
  assert.equal(check({ ...f, existingPermission: "yes" }).kind, "assessment");
  assert.equal(check({ ...f, transit: ["unsure"] }).kind, "assessment");
});

test("whole group pricing in USD minor units and fail-closed provider settings", () => {
  [6900, 11730, 17595, 23460, 29325].forEach((total, i) => {
    const price = passPrice(i + 1);
    assert.equal(price.total, total);
    assert.equal(price.each * (i + 1), total);
    assert.equal(price.currency, "USD");
    assert.equal(price.discount, (i + 1) * 6900 - total);
  });
  assert.throws(() => passPrice(0));
  assert.equal(config({ POROS_CHECKOUT: "local" }).checkout, "off");
  assert.equal(
    config({
      POROS_TEST_MODE: "1",
      POROS_CHECKOUT: "stripe",
      STRIPE_TEST_SECRET_KEY: "sk_live_invalid",
      STRIPE_TEST_WEBHOOK_SECRET: "whsec_test",
    }).checkout,
    "off",
  );
});

const cfg = config({ POROS_TEST_MODE: "1", POROS_SECRET_KEY: randomBytes(32).toString("base64") });
let db, s, payer, friend, outsider;
const one = async (sql, ...args) => (await db.query(sql, args)).rows[0];
before(async () => {
  process.env.POROS_QUIET = "1";
  db = pgliteDb(await PGlite.create());
  await migrate(db);
  const { ids } = await seed(db, cfg.secretKey);
  s = { db, cfg };
  [payer, friend, outsider] = ["ines", "kabir", "lea"].map((key) => ({
    accountId: ids[key],
    ...people[key],
    level: 1,
    staffRole: null,
  }));
});
after(async () => {
  await db?.close();
});
const details = (code) => ({ ...person(code), documentType: "Ordinary passport", passportIssuer: code });
const view = (id, who = payer) => passView(s, who, id);
async function group(code = "IN") {
  const id = await createTrip(db, payer, { ...testTrip, budget: 420000 });
  const token = await invite(db, payer, id, friend.email, false, cfg.appUrl, true);
  assert.ok((await acceptInvite(db, friend, token)).ok);
  await saveDetails(db, payer, id, details("PT"));
  await saveDetails(db, friend, id, details(code));
  await agree(s, friend, id, (await view(id, friend)).token, true);
  return id;
}
async function paid(code) {
  const id = await group(code);
  const path = await checkout(s, payer, id, (await view(id)).checkoutToken);
  const ref = path.split("/").at(-1);
  await localCheckout(s, payer, ref, "paid");
  await checkPayment(s, payer, id);
  return id;
}
test("offer changes require fresh agreement, even if the fee is unchanged", async () => {
  const id = await group();
  const before = await view(id);
  assert.equal(before.agreement.kind, "authorization");
  assert.equal(before.ready, true);
  assert.ok(!JSON.stringify(before).includes("visitor"));
  await assert.rejects(view(id, outsider), Denied);
  await assert.rejects(checkout(s, friend, id, before.checkoutToken), Denied);
  await saveDetails(db, friend, id, details("NZ"));
  assert.equal((await view(id)).ready, false);
  await assert.rejects(checkout(s, payer, id, before.checkoutToken), Denied);
  await agree(s, friend, id, (await view(id, friend)).token, true);
  await assert.rejects(checkout(s, payer, id, before.checkoutToken), Denied);
  const token = (await view(id)).checkoutToken;
  await db.query("update trips set end_date='2027-06-30' where id=$1", [id]);
  await assert.rejects(checkout(s, payer, id, token), Denied);
  assert.equal(await one("select id from pass_orders where trip_id=$1", id), undefined);
});
test("signed delayed payment, no permission grants, held attempt and a single exact refund to another payer", async () => {
  const id = await group();
  const before = await view(id);
  const path = await checkout(s, payer, id, before.checkoutToken);
  assert.equal(await checkout(s, payer, id, before.checkoutToken), path);
  const ref = path.split("/").at(-1);
  await assert.rejects(localCheckout(s, friend, ref, "paid"), Denied);
  assert.equal(await checkPayment(s, payer, id), path);
  assert.equal((await view(id)).status, "pending");
  await localCheckout(s, payer, ref, "paid");
  assert.equal((await view(id)).status, "pending");
  const signed = await one("select * from sandbox_receipts where operation_id=$1", ref);
  await db.query("update sandbox_receipts set payload='{}' where operation_id=$1", [ref]);
  await assert.rejects(checkPayment(s, payer, id), Denied);
  await db.query("update sandbox_receipts set payload=$2 where operation_id=$1", [ref, signed.payload]);
  await Promise.all([checkPayment(s, payer, id), checkPayment(s, payer, id)]);
  assert.equal((await view(id)).total, 11730);
  assert.equal((await one("select count(*)::int n from included_reviews where trip_id=$1", id)).n, 2);
  assert.equal((await one("select count(*)::int n from approvals")).n, 0);
  await asActor(db, payer, async (q) => {
    assert.equal(
      (await q.query("select * from trip_passes where trip_id=$1 and account_id<>poros_me()", [id])).rows.length,
      0,
    );
  });
  await db.query(
    "insert into separate_charges(trip_id,account_id,kind,payee,terms,amount_minor,currency) values($1,$2,'official','Fictional','Separate terms',3000,'USD')",
    [id, friend.accountId],
  );
  const own = async () => (await view(id, friend)).pass;
  await assert.rejects(resolvePass(s, payer, id, "lost", (await own()).token), Denied);
  await resolvePass(s, friend, id, "uncertain", (await own()).token);
  const held = await own();
  await assert.rejects(resolvePass(s, friend, id, "refund", held.token), /earlier attempt/);
  await assert.rejects(
    resolvePass(s, friend, id, "replace", held.token, held.alternative.token),
    /earlier attempt/,
  );
  await resolvePass(s, friend, id, "not_sent", held.token);
  const token = (await own()).token;
  await Promise.all([resolvePass(s, friend, id, "refund", token), resolvePass(s, friend, id, "refund", token)]);
  const refund = await one(
    "select * from pass_refunds where pass_id=(select id from trip_passes where trip_id=$1 and account_id=$2)",
    id,
    friend.accountId,
  );
  assert.equal(refund.amount_minor, 5865);
  assert.equal(refund.payer_id, payer.accountId);
  assert.equal(refund.payment_id, "payment_" + ref);
  assert.equal((await own()).state, "refunding");
  assert.ok(await runOnce({ ...s, testMode: true }, "commerce"));
  await reconcileRefund(s, refund.id);
  await resolvePass(s, friend, id, "refund", token);
  const remaining = await view(id);
  assert.equal(remaining.refunded, 5865);
  assert.equal(remaining.pass.amount, 5865);
  assert.equal(remaining.review, true);
  assert.equal((await view(id, friend)).review, false);
  assert.equal((await one("select count(*)::int n from payment_events where order_id=$1", ref)).n, 2);
  assert.equal((await one("select refunded_minor from separate_charges where trip_id=$1", id)).refunded_minor, 0);
  assert.equal(
    (await one("select count(*)::int n from events where trip_id=$1 and action='Pass refund confirmed'", id)).n,
    1,
  );
});
test("fresh alternative consent is personal, version-bound and distinct from sharing or filing", async () => {
  const id = await paid();
  const mine = async () => (await view(id, friend)).pass;
  await resolvePass(s, friend, id, "lost", (await mine()).token);
  const offer = await mine();
  await assert.rejects(resolvePass(s, friend, id, "replace", offer.token, "stale"), Denied);
  await resolvePass(s, friend, id, "replace", offer.token, offer.alternative.token);
  assert.equal((await mine()).channel.id, "orchard");
  assert.equal((await mine()).attempt, "none");
  await assert.rejects(resolvePass(s, friend, id, "lost", offer.token), Denied);
  await resolvePass(s, friend, id, "lost", (await mine()).token);
  assert.equal((await mine()).alternative, null);
  assert.equal((await one("select count(*)::int n from approvals")).n, 0);
});
test("a refusal or a confirmed earlier filing cannot trigger a lost-route refund", async () => {
  for (const action of ["refused", "filed"]) {
    const id = await paid();
    const mine = async () => (await view(id, friend)).pass;
    if (action === "filed") await resolvePass(s, friend, id, "uncertain", (await mine()).token);
    await resolvePass(s, friend, id, action, (await mine()).token);
    assert.equal((await mine()).attempt, action);
    await assert.rejects(resolvePass(s, friend, id, "refund", (await mine()).token), Denied);
  }
});
test("a signed Stripe test event must match the order, test environment, currency, session and amount", async () => {
  const id = await group();
  const ref = (await checkout(s, payer, id, (await view(id)).checkoutToken)).split("/").at(-1);
  const test = {
    db,
    cfg: { ...cfg, checkout: "stripe", stripeKey: "sk_test_fake", webhookSecret: "whsec_" + randomUUID() },
  };
  await db.query("update pass_orders set provider='stripe',session_id='cs_test_123' where id=$1", [ref]);
  const secret = test.cfg.webhookSecret;
  const send = (override = {}, live = false, key = secret, event = "evt_1") => {
    const payload = JSON.stringify({
      id: event,
      type: "checkout.session.completed",
      livemode: live,
      data: {
        object: {
          id: "cs_test_123",
          mode: "payment",
          livemode: false,
          client_reference_id: ref,
          payment_status: "paid",
          status: "complete",
          payment_intent: "pi_1",
          currency: "usd",
          amount_total: 11730,
          ...override,
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: key });
    return webhook(test, payload, signature);
  };
  await assert.rejects(send({}, false, "whsec_wrong"));
  await assert.rejects(send({}, true));
  await assert.rejects(send({ amount_total: 1 }));
  await assert.rejects(send({ currency: "eur" }));
  await assert.rejects(send({ id: "cs_test_other" }));
  await send({ payment_status: "unpaid" });
  assert.equal((await view(id)).status, "pending");
  await send();
  await send();
  await send({}, false, secret, "evt_2");
  assert.equal((await view(id)).status, "paid");
  assert.equal((await one("select count(*)::int n from included_reviews where trip_id=$1", id)).n, 2);
});

test("a changed session cannot be completed, and a new planning-only agreement stays separate", async () => {
  const id = await group();
  const token = (await view(id)).checkoutToken;
  const ref = (await checkout(s, payer, id, token)).split("/").at(-1);
  await saveDetails(db, friend, id, details("ES"));
  await assert.rejects(localCheckout(s, payer, ref, "paid"), /changed/);
  await localCheckout(s, payer, ref, "expired");
  await checkPayment(s, payer, id);
  const mine = await view(id, friend);
  assert.equal(mine.status, "preview");
  assert.equal(mine.agreement.permissions.filing, false);
  await agree(s, friend, id, mine.token, true);
  await assert.rejects(checkout(s, payer, id, token), /changed/);
  const next = (await checkout(s, payer, id, (await view(id)).checkoutToken)).split("/").at(-1);
  assert.notEqual(next, ref);
  await localCheckout(s, payer, next, "paid");
  await checkPayment(s, payer, id);
  const pass = (await view(id, friend)).pass;
  assert.equal(pass.state, "active");
  await assert.rejects(resolvePass(s, friend, id, "lost", pass.token), Denied);
});

test("hosted Checkout and refund transport simulation recovers a timeout using the same operation", async (t) => {
  const id = await group();
  const test = {
    db,
    cfg: { ...cfg, checkout: "stripe", stripeKey: "sk_test_fake", webhookSecret: "whsec_simulator" },
  };
  const requests = [];
  const remote = {
    id: "cs_test_transport",
    status: "open",
    mode: "payment",
    payment_status: "unpaid",
    currency: "usd",
    livemode: false,
    amount_total: 11730,
    url: "https://checkout.stripe.com/c/pay/test",
  };
  let timeout = true;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(new URL(url).origin, "https://api.stripe.com");
    const body = new URLSearchParams(opts.body);
    const key = new Headers(opts.headers).get("idempotency-key");
    if (url.endsWith("/refunds")) {
      assert.equal(body.get("amount"), "5865");
      assert.equal(body.get("payment_intent"), "pi_transport");
      assert.equal(key, "refund-" + body.get("metadata[refund]"));
      return Response.json({
        id: "re_transport",
        amount: 5865,
        currency: "usd",
        payment_intent: "pi_transport",
        status: "succeeded",
        metadata: { order: body.get("metadata[order]"), refund: body.get("metadata[refund]") },
      });
    }
    if (url.endsWith("/sessions")) {
      remote.client_reference_id = body.get("client_reference_id");
      requests.push(key);
      assert.equal(key, "checkout-" + remote.client_reference_id);
      assert.equal(body.get("line_items[0][quantity]"), "2");
      assert.equal(body.get("line_items[0][price_data][unit_amount]"), "5865");
      assert.ok(!/passport|visitor|@example|authorization/i.test(String(body)));
      if (timeout) throw new Error("simulated lost response");
    } else assert.ok(url.endsWith("/sessions/" + remote.id));
    return Response.json(remote);
  });
  const offer = await passView(test, payer, id);
  await assert.rejects(checkout(test, payer, id, offer.checkoutToken));
  assert.equal((await passView(test, payer, id)).status, "pending");
  timeout = false;
  assert.equal(await checkPayment(test, payer, id), remote.url);
  assert.ok(requests.length >= 2);
  assert.equal(new Set(requests).size, 1);
  Object.assign(remote, { payment_status: "paid", status: "complete", payment_intent: "pi_transport", url: null });
  await checkPayment(test, payer, id);
  const mine = async () => (await passView(test, friend, id)).pass;
  await resolvePass(test, friend, id, "lost", (await mine()).token);
  await resolvePass(test, friend, id, "refund", (await mine()).token);
  const refund = await one("select id from pass_refunds where payment_id='pi_transport'");
  await reconcileRefund(test, refund.id);
  assert.equal((await mine()).state, "refunded");
  const payload = JSON.stringify({
    id: "evt_refunded",
    type: "refund.updated",
    livemode: false,
    data: {
      object: {
        id: "re_transport",
        status: "succeeded",
        amount: 5865,
        currency: "usd",
        payment_intent: "pi_transport",
        metadata: { order: remote.client_reference_id, refund: refund.id },
      },
    },
  });
  const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: test.cfg.webhookSecret });
  await webhook(test, payload, sig);
  await webhook(test, payload, sig);
  assert.equal(
    (await one("select count(*)::int n from events where trip_id=$1 and action='Pass refund confirmed'", id)).n,
    1,
  );
  assert.equal((await passView(test, payer, id)).refunded, 5865);
});
