import Stripe from "stripe";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.ts";
import type { Q } from "./db.ts";
import { Denied } from "./trips.ts";

export type Order = {
  id: string;
  trip_id: string;
  payer_id: string;
  provider: "local" | "stripe";
  status: "pending" | "paid" | "expired";
  fingerprint: string;
  total_minor: number;
  discount_minor: number;
  currency: string;
  session_id: string | null;
  payment_id: string | null;
  accepted_at: Date;
};
export type Refund = {
  id: string;
  payment_id: string;
  amount_minor: number;
  currency: string;
  requested_at: Date;
  provider_ref: string | null;
  confirmed_at: Date | null;
  pass_id: string;
  payer_id: string;
};
export type Receipt = {
  event: string;
  order: string;
  amount: number;
  currency: string;
  payment: string | null;
} & ({ kind: "paid" | "expired"; session: string } | { kind: "refunded"; refund: string; reference: string });

export function requireProvider(cfg: Config, provider: string) {
  if (!cfg.testMode || !cfg.secretKey || cfg.checkout === "off" || provider !== cfg.checkout)
    throw new Denied("Checkout is disabled or the test provider changed.");
}
function stripe(cfg: Config) {
  requireProvider(cfg, "stripe");
  if (!cfg.stripeKey?.startsWith("sk_test_") || !cfg.webhookSecret?.startsWith("whsec_"))
    throw new Denied("Stripe test credentials required.");
  return new Stripe(cfg.stripeKey, {
    maxNetworkRetries: 1,
    timeout: 7000,
    httpClient: Stripe.createFetchHttpClient(),
  });
}

// The simulator accepts no card input. It has its own durable record of the
// outcome, so a lost response can be recovered without a second payment.
function sign(cfg: Config, payload: string) {
  requireProvider(cfg, "local");
  return createHmac("sha256", cfg.secretKey!)
    .update("sandbox-receipt\n" + payload)
    .digest();
}
export async function issueLocal(q: Q, cfg: Config, receipt: Receipt) {
  const payload = JSON.stringify(receipt);
  await q.query(
    `insert into sandbox_receipts (operation_id,order_id,payload,signature)
     values ($1,$2,$3,$4) on conflict (operation_id) do nothing`,
    [
      receipt.kind === "refunded" ? receipt.refund : receipt.order,
      receipt.order,
      payload,
      sign(cfg, payload).toString("hex"),
    ],
  );
}
export async function readLocal(q: Q, cfg: Config, operation: string) {
  const r = (
    await q.query<{ payload: string; signature: string }>(
      "select payload,signature from sandbox_receipts where operation_id=$1",
      [operation],
    )
  ).rows[0];
  if (!r) return null;
  if (
    !/^[a-f0-9]{64}$/.test(r.signature) ||
    !timingSafeEqual(sign(cfg, r.payload), Buffer.from(r.signature, "hex"))
  )
    throw new Denied("Invalid provider signature.");
  return JSON.parse(r.payload) as Receipt;
}

function checkoutReceipt(s: Stripe.Checkout.Session, event: string): Receipt | null {
  if (
    s.livemode !== false ||
    s.mode !== "payment" ||
    !s.id.startsWith("cs_test_") ||
    !s.client_reference_id ||
    s.amount_total === null ||
    !s.currency
  )
    return null;
  const expired = s.status === "expired" && s.payment_status === "unpaid";
  if (!expired && (s.status !== "complete" || s.payment_status !== "paid" || typeof s.payment_intent !== "string"))
    return null;
  return {
    event,
    order: s.client_reference_id,
    session: s.id,
    amount: s.amount_total,
    currency: s.currency.toUpperCase(),
    kind: expired ? "expired" : "paid",
    payment: typeof s.payment_intent === "string" ? s.payment_intent : null,
  };
}
function refundReceipt(r: Stripe.Refund, event: string): Receipt | null {
  if (r.status !== "succeeded" || !r.metadata?.order || !r.metadata.refund || typeof r.payment_intent !== "string")
    return null;
  return {
    event,
    kind: "refunded",
    order: r.metadata.order,
    refund: r.metadata.refund,
    reference: r.id,
    amount: r.amount,
    currency: r.currency.toUpperCase(),
    payment: r.payment_intent,
  };
}
export function verifyWebhook(cfg: Config, body: string, signature: string): Receipt | null {
  const event = stripe(cfg).webhooks.constructEvent(body, signature, cfg.webhookSecret!);
  if (event.livemode !== false) throw new Denied("Only test events are accepted.");
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired":
      return checkoutReceipt(event.data.object, event.id);
    case "refund.created":
    case "refund.updated":
      return refundReceipt(event.data.object, event.id);
    default:
      return null;
  }
}

// Never use a new operation key after a timeout. Past Stripe's minimum
// idempotency window, require reconciliation by an operator instead.
function withinRetryWindow(t: Date) {
  if (Date.now() - new Date(t).getTime() >= 23 * 3600000)
    throw new Denied("This attempt needs operator reconciliation.");
}
export async function hostedSession(cfg: Config, order: Order, count: number, changed: boolean) {
  requireProvider(cfg, order.provider);
  if (order.provider === "local")
    return { id: "local_" + order.id, url: "/sandbox/checkout/" + order.id, receipt: null };
  const api = stripe(cfg);
  const back = cfg.appUrl + "/trips/" + order.trip_id + "/pass";
  if (!order.session_id) withinRetryWindow(order.accepted_at);
  let s = order.session_id
    ? await api.checkout.sessions.retrieve(order.session_id)
    : await api.checkout.sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card"],
          client_reference_id: order.id,
          line_items: [
            {
              quantity: count,
              price_data: {
                currency: "usd",
                unit_amount: order.total_minor / count,
                product_data: { name: "Poros trip pass · test only" },
              },
            },
          ],
          success_url: back,
          cancel_url: back,
        },
        { idempotencyKey: "checkout-" + order.id },
      );
  if (
    s.livemode !== false ||
    !s.id.startsWith("cs_test_") ||
    s.client_reference_id !== order.id ||
    s.amount_total !== order.total_minor ||
    s.currency !== "usd" ||
    (s.url && new URL(s.url).origin !== "https://checkout.stripe.com")
  )
    throw new Denied("Check the provider session.");
  // Never send the payer back to an obsolete session. A payment in flight
  // takes precedence and must be reconciled against its original allocation.
  if (changed && s.status === "open") {
    s = await api.checkout.sessions.expire(s.id, {}, { idempotencyKey: "expire-" + order.id });
  }
  return { id: s.id, url: changed ? null : s.url, receipt: checkoutReceipt(s, "lookup:" + s.id + ":" + s.status) };
}

export async function stripeRefund(cfg: Config, order: Order, refund: Refund) {
  const api = stripe(cfg);
  if (!refund.provider_ref) withinRetryWindow(refund.requested_at);
  const r = refund.provider_ref
    ? await api.refunds.retrieve(refund.provider_ref)
    : await api.refunds.create(
        {
          payment_intent: refund.payment_id,
          amount: refund.amount_minor,
          metadata: { order: order.id, refund: refund.id },
        },
        { idempotencyKey: "refund-" + refund.id },
      );
  if (
    r.metadata?.order !== order.id ||
    r.metadata.refund !== refund.id ||
    r.payment_intent !== refund.payment_id ||
    r.amount !== refund.amount_minor ||
    r.currency !== "usd" ||
    r.status === "failed" ||
    r.status === "canceled"
  )
    throw new Denied("The provider refund needs attention.");
  return { id: r.id, receipt: refundReceipt(r, "lookup:" + r.id) };
}
