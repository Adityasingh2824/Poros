import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Clock3, LockKeyhole, Ticket, Undo2 } from "lucide-react";
import { passAction } from "@/app/actions";
import { openAction } from "@/app/review-actions";
import { fieldMap } from "@/lib/visa/maps";
import { Shell, one } from "@/components/account/Shell";
import { Costs, DayPlan, EntryResult, Suggestions, usd } from "@/components/Preview";
import { requireActor, server } from "@/lib/server/next";
import { getTrip } from "@/lib/server/trips";
import { passView } from "@/lib/server/passes";
import { planFor } from "@/lib/server/offers";
import { savedPlan } from "@/lib/server/itinerary";
import { serviceText } from "@/lib/coverage";
import { locations, travelDates } from "@/lib/travel";
import { shortPlace } from "@/lib/geo";
import "../../../account.css";

export const metadata = { title: "Preview & trip pass — Poros", robots: { index: false } };
type View = Awaited<ReturnType<typeof passView>>;

function Action({
  trip,
  action,
  token = "",
  consent,
  children,
  secondary,
}: {
  trip: string;
  action: string;
  token?: string;
  consent?: string;
  children: React.ReactNode;
  secondary?: boolean;
}) {
  return (
    <form action={passAction}>
      <input type="hidden" name="trip" value={trip} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="token" value={token} />
      {consent && <input type="hidden" name="consent" value={consent} />}
      <button className={secondary ? "acct-link" : "btn dark"}>{children}</button>
    </form>
  );
}

function Resolution({ trip, view }: { trip: string; view: View }) {
  const p = view.pass;
  if (!p || !p.channel) return null;
  const alt = p.alternative;
  const filing = p.filing && (
    <Link className="btn dark" href={"/cases/" + p.filing + "/filing"}>
      Open filing and status
    </Link>
  );
  if (p.state === "refunding" || p.state === "refunded")
    return (
      <section className="pass-resolution">
        <h2>{p.state === "refunded" ? "Your pass was refunded" : "Refund requested"}</h2>
        <p>
          {usd(p.amount)} {p.state === "refunded" ? "returned" : "will return"} to the original payer’s test payment
          method. Your companions keep their prices and benefits.
        </p>
        <p>Government and third-party refunds follow their own terms. Reservations are unchanged.</p>
        {p.state === "refunding" && <Link href={"/trips/" + trip + "/pass"}>Refresh status</Link>}
      </section>
    );
  if (p.attempt === "filed" || p.attempt === "refused")
    return (
      <section className="pass-resolution">
        <h2>{p.attempt === "refused" ? "Simulated official refusal" : "Earlier submission confirmed"}</h2>
        {filing}
        <p>The application was submitted in this exercise. The pre-submission refund policy doesn’t apply.</p>
      </section>
    );
  if (p.paused)
    return (
      <section className="pass-resolution">
        <p className="pass-kicker">Filing paused · simulation</p>
        <h2>Your filing route is unavailable</h2>
        <p>{p.channel.recipient} can no longer handle your filing. Unsent requests are on hold.</p>
        {p.attempt === "unknown" ? (
          <>
            <strong>Checking an earlier attempt</strong>
            <p>Wait for confirmation before changing route or requesting a refund.</p>
            {filing || (
              <>
                <Action trip={trip} token={p.token} action="not_sent">
                  Simulate confirmation of no submission
                </Action>
                <Action trip={trip} token={p.token} action="filed" secondary>
                  Simulate confirmation of filing
                </Action>
              </>
            )}
          </>
        ) : (
          <>
            {alt ? (
              <>
                <h3>Switch to {alt.channel.recipient}</h3>
                <p>
                  {alt.channel.steps} Allow {alt.channel.timing}. Additional cost {usd(alt.channel.extraMinor)}.
                </p>
                <p>This choice only changes the route. Document access and submission each need new approval.</p>
                <Action trip={trip} token={p.token} action="replace" consent={alt.token}>
                  Accept the new filing route
                </Action>
              </>
            ) : (
              <p>No verified replacement matches your journey.</p>
            )}
            <h3>End this pass for a full refund</h3>
            <p>
              Return {usd(p.amount)} to the original payer. Other passes, discounts, bookings and separately charged
              fees stay unchanged.
            </p>
            <Action trip={trip} token={p.token} action="refund" secondary>
              Refund my pass · {usd(p.amount)}
            </Action>
          </>
        )}
      </section>
    );
  return (
    <section className="preview-block">
      <h3>{p.replaced ? "New route accepted" : "Agreed filing route"}</h3>
      <p>
        {p.channel.recipient} · {p.channel.timing} · {usd(p.channel.extraMinor)} extra
      </p>
      <p>
        {p.channel.steps} {filing ? "An attempt is open. Check its status." : "Nothing has been submitted."}
      </p>
      {filing}
      <details className="test-controls">
        <summary>Simulate a route change or refusal</summary>
        <Action trip={trip} token={p.token} action="lost" secondary>
          Simulate unavailable route
        </Action>
        {!filing && (
          <>
            <Action trip={trip} token={p.token} action="uncertain" secondary>
              Simulate loss with an unresolved attempt
            </Action>
            <Action trip={trip} token={p.token} action="refused" secondary>
              Simulate refusal after filing
            </Action>
          </>
        )}
      </details>
    </section>
  );
}

function TicketPanel({ trip, view: v }: { trip: string; view: View }) {
  const preview = v.status === "preview";
  const pending = v.status === "pending";
  const paid = v.status === "paid";
  const refunded = v.pass?.state === "refunded";
  const Icon = preview ? Ticket : pending ? Clock3 : refunded ? Undo2 : CheckCircle2;
  return (
    <aside className="pass-ticket" aria-label="Trip pass">
      <p className="pass-kicker">
        <Icon aria-hidden size={20} />{" "}
        {preview ? "Optional trip pass" : pending ? "Payment pending" : "Payment confirmed"}
      </p>
      <h2>
        {preview
          ? "Poros trip pass"
          : pending
            ? "Waiting for confirmation"
            : refunded
              ? "Pass refunded"
              : v.pass?.state === "refunding"
                ? "Refund pending"
                : v.pass
                  ? "Active pass"
                  : "Group receipt"}
      </h2>
      <p className="acct-fine">
        {v.provider === "stripe"
          ? "Stripe test checkout"
          : v.provider === "local"
            ? "Local simulation"
            : "Purchases disabled"}{" "}
        · USD{v.payerName && " · Payer " + v.payerName}
      </p>
      <div className="pass-break">
        <div className="pass-line">
          {v.group.length} × {usd((v.total + v.discount) / v.group.length)}{" "}
          <strong>{usd(v.total + v.discount)}</strong>
        </div>
        {v.discount > 0 && (
          <div className="pass-line savings">
            Group savings · 15% <strong>−{usd(v.discount)}</strong>
          </div>
        )}
        {v.refunded > 0 && (
          <div className="pass-line">
            Pass refunds <strong>−{usd(v.refunded)}</strong>
          </div>
        )}
        <div className="pass-line pass-total">
          {paid ? "Net paid" : "Pass total"} <strong>{usd(v.total - v.refunded)}</strong>
        </div>
        {v.group.map((p, i) => (
          <div key={i} className="pass-person">
            <div className="pass-line">
              <strong>
                {p.name}
                {p.you && " (you)"}
              </strong>
              <span>{usd(p.amount)}</span>
            </div>
            <small>{p.status}</small>
            {p.services &&
              !p.you &&
              (preview ? (
                <p className="acct-fine">{serviceText(p.services)}</p>
              ) : (
                <details>
                  <summary>Services at checkout</summary>
                  <p className="acct-fine">{serviceText(p.services)}</p>
                </details>
              ))}
          </div>
        ))}
      </div>
      {pending ? (
        <>
          <p>We’ll activate the passes once the provider confirms payment. Check this order before trying again.</p>
          {v.paying && (
            <Action trip={trip} action="check">
              Check payment status
            </Action>
          )}
        </>
      ) : (
        <>
          {paid && !v.review ? (
            <p>{refunded ? "Your pass and included review have ended." : "You don’t have a pass on this order."}</p>
          ) : (
            <p>
              {paid
                ? v.benefit?.used
                  ? "Your included review is complete."
                  : v.benefit?.reserved
                    ? "Your included specialist review is open."
                    : "You have one specialist review."
                : "Includes a daily plan and one specialist review per traveler per trip."}{" "}
              Corrections to the original issue are included until it’s resolved. Review is available only on
              supported routes.
            </p>
          )}
          <p className="acct-fine">
            Flights, lodging, official and third-party fees are separate. Paying grants no permission to book, share
            documents or submit an application.
          </p>
        </>
      )}
      {preview && v.provider !== "off" && (
        <>
          {v.paying &&
            (v.ready ? (
              <Action trip={trip} token={v.checkoutToken!} action="checkout">
                Review & pay {usd(v.total)} in test mode
              </Action>
            ) : (
              <p className="acct-note">
                Each companion can agree to their own services from this page in their account.
              </p>
            ))}
          {(!v.paying || v.accepted || (v.group.length > 1 && !v.ready)) && (
            <>
              <small>
                Agreement shows only your service list to the organizer for group payment. Your answers and
                application stay private.
              </small>
              <Action
                trip={trip}
                action={v.accepted ? "withdraw" : "agree"}
                token={v.token}
                secondary={v.paying || v.accepted}
              >
                {v.accepted ? "Withdraw agreement" : "Agree to my group pass"}
              </Action>
            </>
          )}
        </>
      )}
    </aside>
  );
}

export default async function Page({ params, searchParams }: PageProps<"/trips/[id]/pass">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/trips/" + id + "/pass");
  const trip = /^[0-9a-f-]{36}$/.test(id) && !actor.staffRole && (await getTrip(s.db, actor, id));
  if (!trip || !trip.you.traveler) notFound();
  const plan = { ...planFor(trip), itinerary: await savedPlan(s, actor, id) };
  const v = await passView(s, actor, id);
  const active = v.status === "paid" && ["active", "paused"].includes(v.pass?.state ?? "");
  const channel = v.agreement.channel;
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} wide error={one((await searchParams).error)}>
      <div className="pass-page">
        <Link className="acct-link" href={"/trips/" + id}>
          ← Trip details
        </Link>
        <header className="pass-hero">
          <div>
            <p className="pass-kicker">
              {v.status === "preview" ? "Free personalized preview" : "Trip pass"} · {plan.people}{" "}
              {plan.people === 1 ? "traveler" : "travelers"}
            </p>
            <h1>{locations(plan).map(shortPlace).join(" → ")}</h1>
            <p>
              {travelDates(plan)} · {plan.pace} pace{plan.themes.length > 0 && " · " + plan.themes.join(" & ")}
            </p>
          </div>
          <img src="/art/boat.webp" alt="" width="174" />
        </header>
        <div className={"pass-layout " + v.status}>
          <div className="pass-content">
            {s.cfg.testMode &&
              v.status === "paid" &&
              v.pass?.state === "active" &&
              !v.pass.paused &&
              ["none", "not_sent"].includes(v.pass.attempt) &&
              v.agreement.permissions.preparation &&
              v.agreement.permissions.review &&
              fieldMap(v.current, "2026-A") && (
                <section className="preview-block">
                  <h2>Private application</h2>
                  <p>
                    Use supplied fictional evidence to prepare your form. You decide which versions a specialist can
                    see.
                  </p>
                  <form action={openAction}>
                    <input type="hidden" name="trip" value={id} />
                    <button className="btn dark">Open private application</button>
                  </form>
                </section>
              )}
            {v.status === "paid" && <Resolution trip={id} view={v} />}
            {v.changed && (
              <p className="acct-alert">
                The trip or offer changed. Your original terms are saved. Check current services before acting.
              </p>
            )}
            <section className="preview-block pass-entry">
              <h2>
                <LockKeyhole aria-hidden size={18} /> Your preliminary entry check
              </h2>
              <EntryResult
                result={v.current}
                hideServices={v.pass?.state === "refunded" || v.pass?.state === "refunding"}
              />
              {channel && v.status !== "paid" && (
                <p>
                  {channel.recipient} · {channel.steps} Allow {channel.timing}. Additional cost{" "}
                  {usd(channel.extraMinor)}.
                </p>
              )}
              <p className="acct-fine">
                No real visa service is verified. Only the authority decides. Approval is never guaranteed.
              </p>
              <Link className="acct-link" href={"/trips/" + id + "#details-title"}>
                Edit private answers
              </Link>
            </section>
            <div className="preview-pair">
              <DayPlan trip={plan} active={active} sandbox={s.cfg.testMode} />
              <Costs trip={plan} sandbox={s.cfg.testMode} netPass={v.status === "paid" ? v.total - v.refunded : undefined} />
            </div>
            {!active && <Suggestions trip={plan} />}
            <Link className="acct-link" href={"/trips/" + id}>
              {active ? "Return to your trip" : "Keep planning for free"}
            </Link>
          </div>
          <TicketPanel trip={id} view={v} />
        </div>
      </div>
    </Shell>
  );
}
