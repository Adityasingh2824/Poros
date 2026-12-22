import { asActor, asSystem, type Actor, type Q } from "./db.ts";
import { allowDispatch } from "./release.ts";
import { Denied } from "./trips.ts";
import { enqueue } from "./queue.ts";
import { allocations, authorize, currentOrder, history, journeyFor, quote, type Commerce } from "./offers.ts";
import {
  hostedSession,
  issueLocal,
  readLocal,
  requireProvider,
  stripeRefund,
  verifyWebhook,
  type Order,
  type Receipt,
  type Refund,
} from "./provider.ts";

const changed = "The travelers, price or available services changed. Review the new offer before approving it.";
export async function agree(s: Commerce, actor: Actor, trip: string, token: string, yes: boolean) {
  return asActor(s.db, actor, async (q) => {
    const { journey } = await authorize(q, actor, trip);
    requireProvider(s.cfg, s.cfg.checkout);
    if (await currentOrder(q, trip)) throw new Denied("Checkout already started.");
    const offer = await quote(q, s.cfg, trip, journey);
    const me = offer.items.find((i) => i.id === actor.accountId);
    if (me?.token !== token) throw new Denied(changed);
    if (me.accepted === yes) return;
    if (yes)
      await q.query(
        `insert into pass_consents(trip_id,account_id,fingerprint) values ($1,$2,$3)
        on conflict(trip_id,account_id) do update set fingerprint=$3,agreed_at=now()`,
        [trip, actor.accountId, token],
      );
    else await q.query("delete from pass_consents where trip_id=$1 and account_id=$2", [trip, actor.accountId]);
    await history(
      q,
      trip,
      actor.accountId,
      yes ? "Accepted pass services for group checkout" : "Withdrew pass agreement",
      {},
      true,
    );
  });
}

// No amount, payer, traveler list, permissions or services come from the browser.
export async function checkout(s: Commerce, actor: Actor, trip: string, token: string) {
  const order = await asActor(s.db, actor, async (q) => {
    const { organizer, journey } = await authorize(q, actor, trip);
    requireProvider(s.cfg, s.cfg.checkout);
    if (!organizer) throw new Denied("Only an organizer can pay for the group.");
    await allowDispatch(q, "checkout", s.cfg.checkout);
    const previous = await currentOrder(q, trip);
    if (previous) {
      if (previous.payer_id !== actor.accountId || previous.fingerprint !== token)
        throw new Denied("Check the existing order.");
      return previous;
    }
    const { items, price, token: latest } = await quote(q, s.cfg, trip, journey);
    if (latest !== token || items.some((i) => i.id !== actor.accountId && !i.accepted)) throw new Denied(changed);
    const created = (
      await q.query<Order>(
        `insert into pass_orders(trip_id,payer_id,provider,fingerprint,total_minor,discount_minor,currency)
       values ($1,$2,$3,$4,$5,$6,$7) returning *`,
        [trip, actor.accountId, s.cfg.checkout, latest, price.total, price.discount, price.currency],
      )
    ).rows[0];
    for (const item of items) {
      await q.query(
        `insert into trip_passes(order_id,trip_id,account_id,amount_minor,currency,agreement,facts_hash)
        values ($1,$2,$3,$4,$5,$6,$7)`,
        [created.id, trip, item.id, price.each, price.currency, JSON.stringify(item.agreement), item.factsHash],
      );
    }
    await history(q, trip, actor.accountId, "Approved a test checkout", { order: created.id });
    await enqueue(q, "pass.reconcile", { order: created.id }, "pay:" + created.id, 60);
    return created;
  });
  if (order.status !== "pending") return null;
  return reconcilePayment(s, order.id);
}

async function apply(q: Q, provider: Order["provider"], r: Receipt) {
  const order = (await q.query<Order>("select * from pass_orders where id=$1 for update", [r.order])).rows[0];
  if (!order || order.provider !== provider || r.currency !== order.currency)
    throw new Denied("Unknown provider order.");
  const refund =
    r.kind === "refunded"
      ? (
          await q.query<Refund>(
            `select f.* from pass_refunds f join trip_passes p on p.id=f.pass_id
     where f.id=$1 and p.order_id=$2 and f.amount_minor=p.amount_minor and f.currency=p.currency for update of f`,
            [r.refund, order.id],
          )
        ).rows[0]
      : null;
  if (r.kind === "refunded") {
    if (
      !refund ||
      order.status !== "paid" ||
      r.payment !== order.payment_id ||
      refund.payment_id !== order.payment_id ||
      refund.payer_id !== order.payer_id ||
      refund.amount_minor !== r.amount ||
      !r.reference ||
      (refund.provider_ref && refund.provider_ref !== r.reference)
    )
      throw new Denied("Refund does not match the pass.");
  } else if (
    r.amount !== order.total_minor ||
    !order.session_id ||
    r.session !== order.session_id ||
    (r.kind === "paid" && !r.payment) ||
    (order.payment_id && order.payment_id !== r.payment)
  ) {
    throw new Denied("Confirmation does not match checkout.");
  }
  const event = await q.query(
    `insert into payment_events(provider,event_id,order_id,kind) values ($1,$2,$3,$4)
    on conflict do nothing returning event_id`,
    [provider, r.event, r.order, r.kind],
  );
  if (!event.rows.length) return;
  if (r.kind === "refunded" && refund) {
    if (refund.confirmed_at) return;
    await q.query("update pass_refunds set confirmed_at=now(),provider_ref=$2 where id=$1", [
      refund.id,
      r.reference,
    ]);
    await q.query("update trip_passes set state='refunded' where id=$1 and state='refunding'", [refund.pass_id]);
    await q.query("update included_reviews set ended_at=now() where pass_id=$1", [refund.pass_id]);
    await history(q, order.trip_id, null, "Pass refund confirmed", { refund: refund.id });
    return;
  }
  if (order.status !== "pending") return;
  if (r.kind === "expired") {
    await q.query("update pass_orders set status='expired' where id=$1", [order.id]);
    await q.query("update trip_passes set state='expired' where order_id=$1", [order.id]);
    await history(q, order.trip_id, null, "Test checkout expired", { order: order.id });
    return;
  }
  if (r.kind !== "paid") throw new Denied("Unknown payment event.");
  const passes = await allocations(q, order);
  if (
    passes.some((p) => p.currency !== order.currency || p.state !== "pending") ||
    passes.reduce((sum, p) => sum + p.amount_minor, 0) !== order.total_minor
  )
    throw new Denied("Check the allocation.");
  await q.query("update pass_orders set status='paid',paid_at=now(),payment_id=$2 where id=$1", [
    order.id,
    r.payment,
  ]);
  await q.query("update trip_passes set state='active' where order_id=$1", [order.id]);
  await q.query(
    `insert into included_reviews(trip_id,account_id,pass_id)
    select trip_id,account_id,id from trip_passes where order_id=$1`,
    [order.id],
  );
  await history(q, order.trip_id, null, "Test payment confirmed and passes activated", { order: order.id });
}

export async function webhook(s: Commerce, raw: string, signature: string) {
  const receipt = verifyWebhook(s.cfg, raw, signature);
  if (receipt) await asSystem(s.db, (q) => apply(q, "stripe", receipt));
}

export async function reconcilePayment(s: Commerce, id: string) {
  const order = (await s.db.query<Order>("select * from pass_orders where id=$1", [id])).rows[0];
  if (!order || order.status !== "pending") return null;
  requireProvider(s.cfg, order.provider);
  const count = (await allocations(s.db, order)).length;
  const stale =
    order.provider === "stripe" &&
    (await asSystem(s.db, async (q) => {
      const current = await quote(q, s.cfg, order.trip_id, await journeyFor(q, order.trip_id));
      return current.token !== order.fingerprint;
    }));
  if (!order.session_id) await s.db.tx(q => allowDispatch(q, "checkout", order.provider));
  const session = await hostedSession(s.cfg, order, count, stale);
  return asSystem(s.db, async (q) => {
    const update = await q.query(
      `update pass_orders set session_id=$2 where id=$1 and status='pending'
      and (session_id is null or session_id=$2) returning id`,
      [order.id, session.id],
    );
    if (!update.rows.length) return null;
    const receipt = order.provider === "local" ? await readLocal(q, s.cfg, order.id) : session.receipt;
    if (!receipt) return session.url;
    await apply(q, order.provider, receipt);
    return null;
  });
}

export async function checkPayment(s: Commerce, actor: Actor, trip: string) {
  const id = await asActor(s.db, actor, async (q) => {
    await authorize(q, actor, trip);
    const order = await currentOrder(q, trip);
    if (!order || order.payer_id !== actor.accountId) throw new Denied("Only the payer can reopen checkout.");
    return order.id;
  });
  return reconcilePayment(s, id);
}

export async function localCheckout(s: Commerce, actor: Actor, id: string, result?: "paid" | "expired") {
  requireProvider(s.cfg, "local");
  return asActor(s.db, actor, async (q) => {
    // Only the signed-in payer can open this test provider's session.
    const row = (await q.query<{ trip_id: string }>("select trip_id from pass_orders where id=$1", [id])).rows[0];
    if (!row) throw new Denied("Checkout unavailable.");
    const { journey } = await authorize(q, actor, row.trip_id);
    const order = await currentOrder(q, row.trip_id);
    if (!order || order.id !== id || order.provider !== "local" || !order.session_id)
      throw new Denied("Checkout unavailable.");
    const prior = await readLocal(q, s.cfg, id);
    const fresh = (await quote(q, s.cfg, row.trip_id, journey)).token === order.fingerprint;
    if (!prior && order.status === "pending" && result) {
      if (result === "paid" && !fresh) throw new Denied(changed);
      if (result === "paid") await allowDispatch(q, "checkout", "local");
      await issueLocal(q, s.cfg, {
        event: "local:" + id,
        order: id,
        amount: order.total_minor,
        currency: order.currency,
        kind: result,
        session: order.session_id,
        payment: result === "paid" ? "payment_" + id : null,
      });
      // Even if the payer closes the tab after a delayed payment, deliver the
      // signed provider record independently of the return navigation.
      await enqueue(q, "pass.reconcile", { order: id }, "receipt:" + id, 45);
    }
    return { trip: row.trip_id, total: order.total_minor, fresh, done: !!prior || order.status !== "pending" };
  });
}

export async function reconcileRefund(s: Commerce, id: string) {
  const refund = (await s.db.query<Refund>("select * from pass_refunds where id=$1", [id])).rows[0];
  if (!refund || refund.confirmed_at) return;
  const order = (
    await s.db.query<Order>(
      `select o.* from pass_orders o join trip_passes p on p.order_id=o.id where p.id=$1 and p.state='refunding'
     and p.amount_minor=$2 and p.currency=$3 and o.payer_id=$4 and o.payment_id=$5 and o.status='paid'`,
      [refund.pass_id, refund.amount_minor, refund.currency, refund.payer_id, refund.payment_id],
    )
  ).rows[0];
  if (!order) throw new Denied("Refund unavailable.");
  requireProvider(s.cfg, order.provider);
  if (order.provider === "local") {
    await issueLocal(s.db, s.cfg, {
      kind: "refunded",
      event: "local:" + id,
      order: order.id,
      payment: refund.payment_id,
      refund: id,
      amount: refund.amount_minor,
      currency: refund.currency,
      reference: "refund_" + id,
    });
    return asSystem(s.db, async (q) => {
      const r = await readLocal(q, s.cfg, id);
      if (!r) throw new Denied("Refund still pending.");
      await apply(q, order.provider, r);
    });
  }
  const result = await stripeRefund(s.cfg, order, refund);
  await s.db.query("update pass_refunds set provider_ref=$2 where id=$1 and provider_ref is null", [id, result.id]);
  if (!result.receipt) throw new Denied("Refund still pending.");
  await asSystem(s.db, (q) => apply(q, order.provider, result.receipt!));
}
