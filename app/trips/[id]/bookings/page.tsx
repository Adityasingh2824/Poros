import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { bookingAction } from "@/app/booking-actions";
import { Shell, one } from "@/components/account/Shell";
import { BookingOffer, stamp } from "@/components/account/BookingOffer";
import { Reservations } from "@/components/account/Reservations";
import { requireActor, server } from "@/lib/server/next";
import { bookingsView, type BookingsView, type OfferRow } from "@/lib/server/booking-view";
import { Denied } from "@/lib/server/trips";
import { currencies, showMoney } from "@/lib/places";
import "../../../account.css";
import "../../../bookings.css";

export const metadata = { title: "Flights & stays — Poros", robots: { index: false } };
const usd = (amount: number) => showMoney({ amount, currency: "USD" });
const route = (v: BookingsView) => [v.journey.from, ...v.journey.stops, v.journey.to].map((p) => p?.name).join(" → ");

function Permissions({ v }: { v: BookingsView }) {
  const organizers = v.members.filter((m) => m.organizer && !m.you);
  return (
    <section className="acct-card" id="permissions">
      <h2>
        <ShieldCheck aria-hidden size={21} /> Booking permissions
      </h2>
      <p>
        Each adult can allow one purchase for their own place. The payer still approves the total. This never covers
        cancellations, extra fees, private cases, sharing, declarations or filing.
      </p>
      {v.given.map((p) => (
        <div className="bk-permission" key={p.id}>
          <strong>
            {p.organizer} · {p.status}
          </strong>
          <p>
            {p.text} · expires {stamp(p.expires)}
          </p>
          {p.live && (
            <form action={bookingAction}>
              <input type="hidden" name="trip" value={v.trip} />
              <input type="hidden" name="permission" value={p.id} />
              <button className="acct-link" name="action" value="revoke">
                Withdraw permission
              </button>
            </form>
          )}
        </div>
      ))}
      {v.received.map((p) => (
        <div className="bk-permission" key={p.id}>
          <strong>
            From {p.traveler} · {p.status}
          </strong>
          <p>
            {p.text} · expires {stamp(p.expires)}
          </p>
        </div>
      ))}
      {organizers.length && v.dated ? (
        <details>
          <summary>Give an organizer permission</summary>
          <form action={bookingAction} className="acct-form bk-grant">
            <input type="hidden" name="trip" value={v.trip} />
            <label>
              Organizer
              <select name="organizer" required defaultValue="">
                <option value="">Choose an organizer</option>
                {organizers.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Service and route
              <select name="service" required defaultValue="">
                <option value="">Choose one service</option>
                <option value="flight">Return flight · {route(v)}</option>
                <option value="stay">Stay in {v.journey.to?.name}</option>
              </select>
            </label>
            <label>
              Departure or check-in
              <input name="start" type="date" required defaultValue={v.journey.start} />
            </label>
            <label>
              Return or check-out
              <input name="end" type="date" required defaultValue={v.journey.end} />
            </label>
            <label>
              My maximum including tax and fees
              <input name="max" required type="number" step="0.01" min="1" max="1000000" />
            </label>
            <label>
              Currency
              <select name="currency">
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Free cancellation through
              <input name="freeUntil" type="date" />
            </label>
            <label>
              Permission lasts
              <select name="days">
                {[1, 3, 7].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "day" : "days"}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" name="any" value="yes" />
              If I leave the cancellation date blank, I accept any refund terms, including no refund.
            </label>
            <p className="acct-fine">
              This replaces your previous permission for this organizer and service. You can withdraw before the request
              is sent.
            </p>
            <button className="btn dark small" name="action" value="grant">
              Grant permission
            </button>
          </form>
        </details>
      ) : (
        <p className="acct-fine">You need trip dates and another named organizer to give permission.</p>
      )}
    </section>
  );
}

function Choice({ v, row, replaces }: { v: BookingsView; row: OfferRow; replaces?: string }) {
  const { offer: o } = row;
  const away = o.checkout === "supplier";
  const mine = v.travelers.includes(v.you.key);
  return (
    <article className="acct-card bk-choice" aria-label={o.title}>
      <BookingOffer offer={o} risk={row.risk} quoted />
      {row.over > 0 && <p className="bk-warn">{usd(row.over)} over the remaining budget.</p>}
      {away && (
        <p>Supplier checkout · One traveler must approve and pay personally. Delegated limits are unavailable.</p>
      )}
      {away && v.travelers.length !== 1 ? (
        <p>Choose one traveler to continue.</p>
      ) : (
        <form action={bookingAction} className="acct-form">
          <input type="hidden" name="trip" value={v.trip} />
          <input type="hidden" name="ref" value={o.ref} />
          <input type="hidden" name="token" value={row.token} />
          {v.travelers.map((key) => (
            <input key={key} type="hidden" name="member" value={key} />
          ))}
          {replaces && <input type="hidden" name="replaces" value={replaces} />}
          {!away && (
            <label>
              Payer
              <select name="payer" defaultValue={v.you.key}>
                {v.members.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                    {m.you && " (you)"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn dark small" name="action" value="choose">
            {away ? "Prepare supplier checkout" : mine ? "Choose and approve my place" : "Choose for approval"}
          </button>
        </form>
      )}
    </article>
  );
}

function Offers({ v, target, replacing }: { v: BookingsView; target?: string; replacing: boolean }) {
  const path = "/trips/" + v.trip + "/bookings";
  const chosen = v.members.filter((m) => v.travelers.includes(m.key));
  const previous = v.bookings.find(
    (b) =>
      b.id === target &&
      b.travelers.length === chosen.length &&
      b.travelers.every((t) => v.travelers.includes(t.key)) &&
      b.state === (replacing ? "confirmed" : "sold_out"),
  );
  if (target && !previous)
    return (
      <p>
        That selection changed. <Link href={path}>See current offers</Link>
      </p>
    );
  const groups: [string, OfferRow[]][] = previous
    ? [
        [
          replacing ? "Replacement stays" : "Alternatives",
          replacing ? v.stays.filter((r) => r.offer.ref !== previous.offer.ref) : v.alternatives[previous.id],
        ],
      ]
    : [
        ["Return flights", v.flights],
        ["Places to stay", v.stays],
      ];
  return (
    <section id="offers" className="bk-stack">
      <div>
        <h2>Compare offers</h2>
        <p>
          For <strong>{chosen.map((m) => m.name).join(", ")}</strong>. Prices include all required fees. Choosing an
          offer starts a request. No payment or reservation is made yet.
        </p>
        <p className="acct-fine">Visa estimates use your own fictional test records. Approval is never guaranteed.</p>
      </div>
      {previous ? (
        <div>
          <p className="bk-warn">
            {previous.offer.title} ·{" "}
            {replacing
              ? "Booking another stay leaves the original reservation and cost in place. Contact its supplier separately about changes or refunds."
              : "Sold out. Review a new offer and approve its terms before checkout."}
          </p>
          <Link href={path + "#offers"}>Back to all offers</Link>
        </div>
      ) : (
        v.you.organizer &&
        v.members.length > 1 && (
          <form method="get" action={path + "#offers"} className="acct-form bk-party">
            <fieldset>
              <legend>Travelers on this request</legend>
              {v.members.map((m) => (
                <label key={m.key} className="check">
                  <input type="checkbox" name="member" value={m.key} defaultChecked={v.travelers.includes(m.key)} />
                  {m.name}
                  {m.you && " (you)"}
                </label>
              ))}
            </fieldset>
            <button className="btn dark small">Update offers</button>
          </form>
        )
      )}
      {groups.map(([label, rows]) => (
        <div key={label} className="bk-stack">
          <h2>{label}</h2>
          <div className="bk-grid">
            {rows.map((row) => (
              <Choice
                key={row.offer.ref}
                v={v}
                row={row}
                replaces={replacing ? previous?.id : previous?.previousStay}
              />
            ))}
            {!rows.length && <p>No offers available.</p>}
          </div>
        </div>
      ))}
    </section>
  );
}

export default async function Page({ params, searchParams }: PageProps<"/trips/[id]/bookings">) {
  const { id } = await params;
  const q = await searchParams;
  const s = server();
  if (!s) redirect("/sign-in");
  if (s.cfg.bookings !== "local") notFound();
  const path = "/trips/" + id;
  const actor = await requireActor(path + "/bookings");
  const wanted = Array.isArray(q.member) ? q.member : q.member ? [q.member] : [];
  const v = await bookingsView(s, actor, id, wanted).catch((e) => {
    if (e instanceof Denied) notFound();
    throw e;
  });
  const b = v.budget;
  return (
    <Shell actor={actor} testMode wide error={one(q.error)}>
      <div className="bk-stack">
        <div className="bk-top">
          <Link href={path}>← {v.title}</Link>
          <Link href={path + "/days"}>Day plan →</Link>
        </div>
        <header>
          <h1>Flights & stays</h1>
          <p>
            {route(v)} {v.dated && " · " + v.journey.start + " to " + v.journey.end}
          </p>
          <p className="acct-fine">
            Simulated suppliers only. A day plan or checkout link is never proof of a reservation.
          </p>
        </header>
        <nav className="acct-row" aria-label="Bookings">
          {!!v.bookings.length && <a href="#orders">Booking status</a>}
          {v.dated && <a href="#offers">Compare offers</a>}
          <a href="#permissions">Booking permissions</a>
        </nav>
        <section className="bk-budget" aria-label="Booking budget">
          <dl>
            {[
              ["Trip budget", b.total],
              ["Passes paid", b.pass],
              ["Travel booked", b.booked],
              ["Remaining USD", b.left],
            ].map(([label, n]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{usd(Number(n))}</dd>
              </div>
            ))}
          </dl>
          <p>Includes bookings you’re involved in. Pending amounts and day plan estimates are excluded.</p>
          {b.waiting > 0 && <p>Pending · {usd(b.waiting)}</p>}
          {!!b.other.length && <p>Tracked separately without conversion · {b.other.join(" · ")}</p>}
        </section>
        {!!v.bookings.length && <Reservations view={v} />}
        {v.dated ? (
          <Offers v={v} target={one(q.replace) || one(q.instead)} replacing={!!q.replace} />
        ) : (
          <p>Set both trip dates before looking for offers.</p>
        )}
        <Permissions v={v} />
      </div>
    </Shell>
  );
}
