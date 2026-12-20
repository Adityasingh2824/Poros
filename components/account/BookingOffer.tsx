import { BedDouble, Plane, TriangleAlert } from "lucide-react";
import { price, totalWithCurrency, type Offer } from "@/lib/booking";
import type { OfferRow } from "@/lib/server/booking-view";

export const stamp = (value: string) => new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";
export const total = totalWithCurrency;

export function BookingOffer({ offer: o, risk, quoted }: { offer: Offer; risk?: OfferRow["risk"]; quoted?: boolean }) {
  const flight = o.service === "flight";
  const Icon = flight ? Plane : BedDouble;
  return (
    <>
      <div className="bk-top">
        <div>
          <p className="eyebrow">
            <Icon size={16} aria-hidden /> {flight ? "Return flight" : "Stay"} · {o.supplier.name}
          </p>
          <h3>{o.title}</h3>
        </div>
        <strong className="bk-price">{total(o)}</strong>
      </div>
      <div>
        <p>{flight ? [o.from?.name, ...o.via, o.to.name].join(" → ") : o.address}</p>
        <p>
          {o.start} to {o.end} · {o.travelers} {o.travelers === 1 ? "traveler" : "travelers"}
        </p>
        {flight && (
          <p className="acct-fine">
            {o.out && o.back
              ? "Local times · Out " +
                o.out.depart.slice(11) +
                " → " +
                o.out.arrive.replace("T", " ") +
                " · Back " +
                o.back.depart.slice(11) +
                " → " +
                o.back.arrive.replace("T", " ")
              : "Flight times unavailable"}
          </p>
        )}
      </div>
      <ul className="bk-charges" aria-label="All mandatory charges">
        {o.charges.map((c, i) => (
          <li key={i}>
            <span>
              {c.label}
              {c.due === "stay" && " · due at property"}
            </span>
            <strong>{price({ total: c.amount, currency: o.currency })}</strong>
          </li>
        ))}
      </ul>
      <div>
        <p>
          <strong>{o.cancel.text}</strong>
        </p>
        {risk && (
          <p className={risk.warn ? "bk-warn" : "acct-fine"}>
            {risk.warn && <TriangleAlert aria-hidden size={16} />} {risk.text}
          </p>
        )}
      </div>
      <div className="acct-fine">
        {quoted && <p>Quote expires {stamp(o.expiresAt)}. We recheck before checkout.</p>}
        <p>
          Sold by {o.support.seller} · {o.support.contact}
        </p>
        <p>
          {o.support.refunds === o.support.changes
            ? "Changes and refunds through " + o.support.changes
            : "Changes through " + o.support.changes + " · Refunds through " + o.support.refunds}
        </p>
      </div>
    </>
  );
}
