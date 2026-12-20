import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { Shell, one } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { getTrip } from "@/lib/server/trips";
import { saveDetailsAction, inviteAction, startCaseAction } from "@/app/actions";
import { countries, countryByCode } from "@/lib/geo";
import { purposes } from "@/lib/visa/form";
import { planFor } from "@/lib/server/offers";
import { EntryQuestions } from "@/components/Preview";
import "../../account.css";

export const metadata: Metadata = { title: "Trip — Poros", robots: { index: false } };
const kindLabel: Record<string, string> = { origin: "From", stop: "Via", destination: "To" };
const docTypes = ["Ordinary passport", "Diplomatic passport", "Official or service passport", "Other travel document"];
const country = (c: string | null | undefined) => (c ? (countryByCode(c)?.name ?? c) : "");

export default async function Page({ params, searchParams }: PageProps<"/trips/[id]">) {
  const { id } = await params;
  const q = await searchParams;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/trips/" + id);
  const trip = /^[0-9a-f-]{36}$/.test(id) ? await getTrip(s.db, actor, id) : null;
  if (!trip) notFound();
  const d = trip.details;
  const plan = planFor(trip);
  const destination = trip.legs.find((l) => l.kind === "destination");
  const open = trip.cases.find((c) => c.status !== "Ready for final review");
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} notice={one(q.notice)} error={one(q.error)}>
      <div>
        <p>
          <Link href="/trips">← My trips</Link>
        </p>
        <h1>{trip.title}</h1>
        <ol className="acct-route" aria-label="Route">
          {trip.legs.map((l, i) => (
            <li key={i}>
              <small>{kindLabel[l.kind]}</small>
              {l.name}
              {l.country ? ", " + country(l.country) : ""}
            </li>
          ))}
        </ol>
        <p className="acct-fine">
          {trip.start && trip.end ? trip.start + " to " + trip.end : "Dates not set"} · {trip.pace} pace
          {trip.themes.length ? " · " + trip.themes.join(", ") : ""}
        </p>
      </div>

      {trip.you.traveler && !actor.staffRole && <section className="acct-card pass-invite">
        <div>
          <h2>Your days</h2>
          <p>See today’s next stop, change your plan and ask for help along the way.</p>
        </div>
        <Link className="btn dark" href={"/trips/" + id + "/days"}>Open day plan</Link>
      </section>}

      {trip.you.traveler && !actor.staffRole && <section className="acct-card pass-invite">
        <div>
          <h2>Free preview & trip pass</h2>
          <p>See your sample day, costs and preliminary entry checks. You can keep planning without a pass.</p>
        </div>
        <Link className="btn dark" href={"/trips/" + id + "/pass"}>View preview & pass</Link>
      </section>}

      {trip.you.traveler && !actor.staffRole && s.cfg.bookings === "local" && (
        <section className="acct-card pass-invite">
          <div>
            <h2>Flights & stays</h2>
            <p>Compare test offers, manage permissions and check your reservations.</p>
          </div>
          <Link className="btn dark" href={"/trips/" + id + "/bookings"}>Open bookings</Link>
        </section>
      )}

      <section className="acct-card next" aria-labelledby="next-title">
        <h2 id="next-title">Your next task</h2>
        {open ? (
          <>
            <p>
              <strong>{open.status}.</strong> {open.next}
            </p>
            <p>
              <Link className="btn dark" href={"/cases/" + open.id}>
                Continue your application
              </Link>
            </p>
          </>
        ) : trip.you.traveler && !(d?.passportIssuer && d.residence && d.purpose) ? (
          <p>Add your passport, residence and visit purpose below. Only you can see them.</p>
        ) : s.cfg.testMode && trip.you.sample && trip.cases.length === 0 ? (
          <p>Open your sample application below.</p>
        ) : (
          <p>Nothing is waiting for you on this trip.</p>
        )}
      </section>

      <section className="acct-card" aria-labelledby="entry-title">
        <h2 id="entry-title">Entry and visa help for this journey</h2>
        <p>
          Entry rules depend on each traveler’s passport, residence and every stop on the route. Verified visa
          services for {destination ? destination.name : "this destination"}: <strong>none yet</strong>. Poros doesn’t
          show requirements it hasn’t verified and never guarantees approval.
        </p>
        {trip.cases.length > 0 && (
          <ul className="acct-list" aria-label="Your applications">
            {trip.cases.map((c) => (
              <li key={c.id}>
                <Link href={"/cases/" + c.id}>Your application to {country(c.destination)}</Link> —{" "}
                <span className="acct-tag">{c.status}</span> <span className="acct-fine">{c.next}</span>
              </li>
            ))}
          </ul>
        )}
        {s.cfg.testMode && trip.you.sample && trip.cases.length === 0 && (
          <form action={startCaseAction}>
            <input type="hidden" name="trip" value={trip.id} />
            <p className="acct-fine">
              Test mode: this fictional traveler has synthetic documents for a sample application. No real form is
              filed.
            </p>
            <button className="btn dark">Open the sample application</button>
          </form>
        )}
      </section>

      {trip.you.traveler && (
        <section className="acct-card private" aria-labelledby="details-title">
          <h2 id="details-title">
            <Lock size={18} aria-hidden="true" /> Your private traveler details
          </h2>
          <p className="acct-fine">
            Only you can see these. The organizer and other travelers see your name and role, never your passport,
            residence or answers.
          </p>
          <form className="acct-form" action={saveDetailsAction}>
            <input type="hidden" name="trip" value={trip.id} />
            <label>
              Passport issued by
              <select name="passportIssuer" defaultValue={d?.passportIssuer ?? ""}>
                <option value="">Choose a country</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Travel document
              <select name="documentType" defaultValue={d?.documentType ?? ""}>
                <option value="">Choose a document type</option>
                {docTypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Nationality used for this journey
              <select name="nationality" defaultValue={d?.nationality ?? ""}>
                <option value="">Choose a nationality</option>
                <option value="unknown">Stateless or unspecified</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Country of residence
              <select name="residence" defaultValue={d?.residence ?? ""}>
                <option value="">Choose a country</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Purpose of the visit
              <select name="purpose" defaultValue={d?.purpose ?? ""}>
                <option value="">Choose a purpose</option>
                {purposes.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <EntryQuestions trip={plan} sandbox={s.cfg.testMode} answers={d ?? {transit: [], existingPermission: ""}} />
            <label>
              Host address (only when visiting family or friends)
              <input name="hostAddress" defaultValue={d?.hostAddress ?? ""} maxLength={180} autoComplete="off" />
            </label>
            <div className="acct-row">
              <button className="btn dark">Save my details</button>
            </div>
          </form>
        </section>
      )}

      <section className="acct-card" aria-labelledby="people-title">
        <h2 id="people-title">Who’s on this trip</h2>
        <ul className="acct-list">
          {trip.members.map((m, i) => (
            <li key={i}>
              {m.name || "Traveler"} {m.you && <span className="acct-tag">You</span>}{" "}
              {m.organizer && <span className="acct-tag">Organizer</span>}
            </li>
          ))}
        </ul>
        {trip.you.organizer && (
          <>
            <h3>Invite a traveler</h3>
            <p className="acct-fine">
              The link works once, only for this email address, and expires in 7 days. Each adult keeps their own
              documents and applications private.
            </p>
            <form className="acct-form" action={inviteAction}>
              <input type="hidden" name="trip" value={trip.id} />
              <label>
                Email address
                <input name="email" type="email" required maxLength={254} autoComplete="off" />
              </label>
              <label className="check">
                <input type="checkbox" name="organizer" /> Also let them organize the trip
              </label>
              <div className="acct-row">
                <button className="btn secondary">Send invitation</button>
              </div>
            </form>
            {trip.invitations.length > 0 && (
              <ul className="acct-list" aria-label="Open invitations">
                {trip.invitations.map((i, n) => (
                  <li key={n} className="acct-fine">
                    {i.email} · expires {i.expires.slice(0, 10)}
                    {i.organizer ? " · organizer" : ""}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </Shell>
  );
}
