import Link from "next/link";
import { bookingAction } from "@/app/booking-actions";
import { bookingStates, price } from "@/lib/booking";
import { rehearsals } from "@/lib/server/suppliers";
import type { BookingRow, BookingsView } from "@/lib/server/booking-view";
import { BookingOffer, stamp, total } from "./BookingOffer";

type Props = { trip: string; b: BookingRow };

function Fields({ trip, b }: Props) {
  return (
    <>
      <input type="hidden" name="trip" value={trip} />
      <input type="hidden" name="order" value={b.id} />
      <input type="hidden" name="token" value={b.token} />
    </>
  );
}

function Action({
  action,
  children,
  secondary,
  ...props
}: Props & {
  action: string;
  children: React.ReactNode;
  secondary?: boolean;
}) {
  return (
    <form action={bookingAction}>
      <Fields {...props} />
      <button className={secondary ? "acct-link" : "btn dark small"} name="action" value={action}>
        {children}
      </button>
    </form>
  );
}

function Direct(props: Props) {
  const { b } = props;
  const ready = b.travelers.every((t) => t.ok);
  return (
    <>
      <p>
        Payer · {b.payer} · {b.paymentApproved ? "Final amount approved" : "Payment approval needed"}
      </p>
      <div className="acct-row">
        {b.mine && !b.myApproval && (
          <Action {...props} action="share">
            Approve my place
          </Action>
        )}
        {b.youPay && !b.paymentApproved && (
          <Action {...props} action="payment">
            Approve payment of {total(b.offer)}
          </Action>
        )}
        {b.youStarted && ready && b.offer.holds && b.state === "draft" && (
          <Action {...props} action="hold" secondary>
            Request a free hold
          </Action>
        )}
      </div>
      {b.youStarted ? (
        <form action={bookingAction} className="acct-form">
          <Fields {...props} />
          <input type="hidden" name="ref" value={b.offer.ref} />
          <details className="bk-sim">
            <summary>Simulate a supplier change or timeout</summary>
            <label>
              Next response
              <select name="rehearsal">
                {Object.entries(rehearsals)
                  .filter(([k]) => k !== "ticket_later" || b.service === "flight")
                  .map(([key, text]) => (
                    <option value={key} key={key}>
                      {text}
                    </option>
                  ))}
              </select>
            </label>
            {b.state !== "held" && (
              <div className="acct-row">
                <label>
                  Change before checkout
                  <select name="change">
                    <option value="dearer">Raise the price by 40 USD{b.service === "flight" && " per traveler"}</option>
                    <option value="dates">Move dates one day later</option>
                    <option value="reset">Restore sample terms</option>
                  </select>
                </label>
                <button className="acct-link" name="action" value="change">
                  Apply test change
                </button>
              </div>
            )}
          </details>
          <button className="btn dark small" name="action" value="book" disabled={!ready || !b.paymentApproved}>
            Recheck and book for {total(b.offer)}
          </button>
        </form>
      ) : (
        <p>{b.starter} can finish checkout after all approvals.</p>
      )}
    </>
  );
}

function External(props: Props) {
  const { b } = props;
  if (!b.mine)
    return <p>Only the traveler can approve and pay on this supplier’s site. Delegated limits are unavailable.</p>;
  if (!b.checkout)
    return (
      <Action {...props} action="redirect">
        Open simulated supplier checkout
      </Action>
    );
  return (
    <>
      <p>After paying, enter the confirmation code. We’ll check it against the supplier’s record.</p>
      <Link href={"/sandbox/supplier/" + b.checkout} prefetch={false}>
        Return to supplier checkout
      </Link>
      <form action={bookingAction} className="acct-form">
        <Fields {...props} />
        <label>
          Supplier confirmation code
          <input name="code" required maxLength={30} autoComplete="off" />
        </label>
        <button name="action" value="verify" className="btn dark small">
          Verify confirmation
        </button>
      </form>
      <Action {...props} action="exit" secondary>
        Check and close unused checkout
      </Action>
    </>
  );
}

export function Reservations({ view: v }: { view: BookingsView }) {
  const path = "/trips/" + v.trip + "/bookings";
  return (
    <section className="bk-stack" id="orders">
      <div className="bk-top">
        <h2>Booking status</h2>
        <a href={path}>Refresh status</a>
      </div>
      {v.bookings.map((b) => {
        const props = { b, trip: v.trip };
        const open = b.state === "draft" || b.state === "held";
        const supplier = b.offer.checkout === "supplier";
        const done = b.state === "ticketed" || b.state === "confirmed";
        const canChoose = v.you.organizer || (b.mine && b.travelers.length === 1);
        const query = new URLSearchParams();
        for (const t of b.travelers) query.append("member", t.key);
        const instead = (id: string) => path + "?" + query + "&" + id + "=" + b.id + "#offers";
        return (
          <article key={b.id} id={b.id} className="acct-card bk-order" aria-label={b.offer.title}>
            <div className="bk-top">
              <strong className={done ? "acct-note" : "bk-warn"}>{bookingStates[b.state]}</strong>
              {b.reference && <span>Supplier record · {b.reference}</span>}
              {b.holdUntil && <span>Held until {stamp(b.holdUntil)}</span>}
            </div>
            {b.reason && <p className="bk-warn">{b.reason}</p>}
            {b.replaces && (
              <p className="bk-warn">
                New stay instead of {b.replaces}. Check the first reservation separately. Both may cost money.
              </p>
            )}
            {b.replacedBy && b.state === "confirmed" && (
              <p className="bk-warn">
                Your plan uses {b.replacedBy}. This reservation remains with the original supplier.
              </p>
            )}
            <BookingOffer offer={b.offer} risk={open ? b.risk : null} quoted={b.state === "draft"} />
            <ul className="bk-people">
              {b.travelers.map((t, i) => (
                <li key={i}>
                  {t.name} · {price({ total: t.share, currency: b.offer.currency })}
                  {open && !supplier && <strong> · {t.text}</strong>}
                </li>
              ))}
            </ul>
            {b.note && <p>{b.note}</p>}
            {b.state === "refunded" && (
              <p>Supplier refund · {price({ total: b.refund, currency: b.offer.currency })}</p>
            )}
            {open && !supplier && <Direct {...props} />}
            {supplier && (open || b.state === "redirected") && <External {...props} />}
            {b.state === "unconfirmed" && (
              <p>We’re checking the original request. A second purchase is blocked until the supplier answers.</p>
            )}
            {b.state === "sold_out" && <p>Other reservations are unchanged. A replacement needs fresh approval.</p>}
            <div className="acct-row">
              {b.state === "sold_out" && canChoose && (
                <Link className="btn dark small" href={instead("instead")}>
                  Compare alternatives
                </Link>
              )}
              {b.state === "confirmed" && !b.replacedBy && canChoose && (
                <Link href={instead("replace")}>Compare replacement stays</Link>
              )}
              {(b.state === "unconfirmed" || b.state === "paid" || b.state === "held") && (
                <Action {...props} action="check">
                  Check supplier status
                </Action>
              )}
              {b.state === "paid" && (
                <Action {...props} action="ticket" secondary>
                  Simulate ticket issuance
                </Action>
              )}
              {b.state === "held" && (
                <Action {...props} action="hold_ended" secondary>
                  Simulate hold expiry
                </Action>
              )}
              {done && (
                <Action {...props} action="repeat" secondary>
                  Replay test confirmation
                </Action>
              )}
              {(open || b.state === "sold_out") && (
                <Action {...props} action="close" secondary>
                  Close unfinished request
                </Action>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
