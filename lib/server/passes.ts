import { asActor, type Actor } from "./db.ts";
import {
  allocations,
  authorize,
  currentOrder,
  fingerprint,
  history,
  quote,
  replacementFor,
  type Allocation,
  type Commerce,
} from "./offers.ts";
import { Denied } from "./trips.ts";
import { requireProvider } from "./provider.ts";
import { enqueue } from "./queue.ts";
import { sentFiling, suspendApplications } from "./review-context.ts";

const closed = (p: Allocation) => p.attempt === "filed" || p.attempt === "refused";
const version = (s: Commerce, p: Allocation) =>
  fingerprint(s.cfg, [p.id, p.state, p.lost_channels, p.attempt, p.replacement]);

export async function passView(s: Commerce, actor: Actor, trip: string) {
  return asActor(s.db, actor, async (q) => {
    const { organizer, journey } = await authorize(q, actor, trip);
    const order = await currentOrder(q, trip);
    const offer = await quote(q, s.cfg, trip, journey);
    const me = offer.items.find((i) => i.id === actor.accountId)!;
    const passes = order ? await allocations(q, order) : [];
    const mine = passes.find((p) => p.account_id === actor.accountId);
    const channel = mine?.replacement ?? mine?.agreement.channel;
    const route = mine && replacementFor(s.cfg, mine, me);
    const paused =
      !!mine && !closed(mine) && (mine.state === "paused" || (mine.state === "active" && !!route?.lost));
    const paying = order ? order.payer_id === actor.accountId : organizer;
    const group = order
      ? passes.map((p) => ({
          name: offer.items.find((i) => i.id === p.account_id)?.name ?? "Former traveler",
          you: p.account_id === actor.accountId,
          amount: p.amount_minor,
          status:
            !paying && p.account_id !== actor.accountId
              ? "Group allocation"
              : p.state === "refunded"
                ? "Refunded"
                : p.state === "refunding"
                  ? "Refund requested"
                  : p.state === "pending"
                    ? "Pending"
                    : "Paid",
          services: paying || p.account_id === actor.accountId ? p.agreement.permissions : null,
        }))
      : offer.items.map((i) => ({
          name: i.name,
          you: i.id === actor.accountId,
          amount: offer.price.each,
          status:
            !paying && i.id !== actor.accountId
              ? "Group allocation"
              : i.accepted
                ? "Agreed"
                : i.id === actor.accountId
                  ? "Your offer"
                  : "Awaiting agreement",
          services: i.id === actor.accountId || (paying && i.accepted) ? i.agreement.permissions : null,
        }));
    const benefit =
      mine &&
      (
        await q.query<{ used: boolean; reserved: boolean }>(
          "select consumed_at is not null as used,reserved_issue is not null as reserved from included_reviews where pass_id=$1 and ended_at is null",
          [mine.id],
        )
      ).rows[0];
    return {
      group,
      paying,
      review: !!benefit,
      benefit,
      accepted: me.accepted,
      payerName: order ? (offer.items.find((i) => i.id === order.payer_id)?.name ?? "Original payer") : null,
      token: me.token,
      checkoutToken: paying ? offer.token : null,
      ready: offer.items.every((i) => i.accepted || i.id === actor.accountId),
      status: order?.status ?? "preview",
      provider: order?.provider ?? s.cfg.checkout,
      total: order?.total_minor ?? offer.price.total,
      discount: order?.discount_minor ?? offer.price.discount,
      refunded: passes.reduce((sum, p) => sum + (p.state === "refunded" ? p.amount_minor : 0), 0),
      agreement: mine?.agreement ?? me.agreement,
      current:
        mine && (paused || closed(mine) || mine.state === "refunding" || mine.state === "refunded")
          ? {
              ...me.agreement,
              channel: null,
              permissions: { ...me.agreement.permissions, filing: false, tracking: false },
            }
          : me.agreement,
      changed: !!order && order.fingerprint !== offer.token,
      pass: mine && {
        state: mine.state,
        amount: mine.amount_minor,
        token: version(s, mine),
        attempt: mine.attempt,
        channel,
        replaced: !!mine.replacement,
        filing: (await sentFiling(q, mine.id))?.case_id,
        paused,
        alternative: paused && route?.alternative,
      },
    };
  });
}

// Simulation commands exercise only the signed-in traveler's pass. There is
// no filing, document transfer or booking adapter behind these transitions.
export async function resolvePass(
  s: Commerce,
  actor: Actor,
  trip: string,
  action: string,
  token: string,
  consent?: string,
) {
  return asActor(s.db, actor, async (q) => {
    const { journey } = await authorize(q, actor, trip);
    const order = await currentOrder(q, trip);
    if (!order || order.status !== "paid" || !order.payment_id) throw new Denied("Payment has not been confirmed.");
    requireProvider(s.cfg, order.provider);
    const pass = (await allocations(q, order)).find((p) => p.account_id === actor.accountId);
    if (!pass || !pass.agreement.permissions.filing || !pass.agreement.channel)
      throw new Denied("No agreed filing route.");
    if (action === "refund" && ["refunding", "refunded"].includes(pass.state)) return;
    if (version(s, pass) !== token || closed(pass) || !["active", "paused"].includes(pass.state))
      throw new Denied("This pass changed. Check its latest status.");
    const current = pass.replacement ?? pass.agreement.channel;
    const item = (await quote(q, s.cfg, trip, journey)).items.find((i) => i.id === actor.accountId)!;
    const { lost, alternative } = replacementFor(s.cfg, pass, item);
    const paused = pass.state === "paused" || lost;
    const record = (action: string, refs = {}) =>
      history(q, trip, actor.accountId, action, { pass: pass.id, ...refs }, true);
    // A recorded attempt is settled only by the provider's evidence.
    if (["uncertain", "refused", "not_sent", "filed"].includes(action) && (await sentFiling(q, pass.id)))
      throw new Denied("Check this filing from your application. The provider must confirm its status.");
    if (action === "lost" || action === "uncertain") {
      if (paused) throw new Denied("Filing is already paused.");
      await suspendApplications(q, actor, trip);
      await q.query(
        "update trip_passes set state='paused',lost_channels=array_append(lost_channels,$2),attempt=$3 where id=$1",
        [pass.id, current.id, action === "uncertain" || pass.attempt === "unknown" ? "unknown" : "none"],
      );
      return record(
        action === "uncertain"
          ? "Simulated route loss with an unresolved attempt"
          : "Simulated route loss before filing",
      );
    }
    if (action === "refused" && !paused) {
      await suspendApplications(q, actor, trip);
      await q.query("update trip_passes set attempt='refused' where id=$1", [pass.id]);
      return record("Simulated official refusal after submission");
    }
    if (!paused) throw new Denied("The agreed route is available.");
    if (pass.attempt === "unknown") {
      if (action !== "not_sent" && action !== "filed") throw new Denied("Reconcile the earlier attempt first.");
      await q.query("update trip_passes set attempt=$2,state=$3 where id=$1", [
        pass.id,
        action,
        action === "filed" ? "active" : "paused",
      ]);
      return record(
        action === "filed" ? "Test provider confirmed submission" : "Test provider confirmed no submission",
      );
    }
    if (action === "replace") {
      if (!alternative || consent !== alternative.token || alternative.channel.extraMinor !== 0)
        throw new Denied("The alternative changed. Review the current recipient and terms.");
      if (pass.state !== "paused") await suspendApplications(q, actor, trip);
      await q.query(
        `update trip_passes set state='active',replacement=$2,consent_at=now(),attempt='none',
        lost_channels=case when $3=any(lost_channels) then lost_channels else array_append(lost_channels,$3) end where id=$1`,
        [pass.id, JSON.stringify(alternative.channel), current.id],
      );
      return record("Accepted a replacement filing route only", {
        channel: alternative.channel.id,
        version: alternative.channel.version,
      });
    }
    if (action !== "refund") throw new Denied("Choose an available resolution.");
    if (pass.state !== "paused") await suspendApplications(q, actor, trip);
    const refund = (
      await q.query<{ id: string }>(
        `insert into pass_refunds(pass_id,payer_id,payment_id,amount_minor,currency)
       values ($1,$2,$3,$4,$5) returning id`,
        [pass.id, order.payer_id, order.payment_id, pass.amount_minor, pass.currency],
      )
    ).rows[0];
    await q.query("update trip_passes set state='refunding' where id=$1", [pass.id]);
    await enqueue(q, "pass.refund", { refund: refund.id }, "refund:" + refund.id);
    await history(q, trip, actor.accountId, "Requested a pass refund to the original payer", { refund: refund.id });
  });
}
