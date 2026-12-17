"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, X } from "lucide-react";
import { pricing, money, routeIssue, entryNotice } from "@/lib/travel";
import { locationLabel, regions, shortPlace } from "@/lib/geo";
import { useTrip } from "./TripContext";
import { Postmark } from "./Hero";
import { PlanButton } from "./Navigation";
import { PlacePicker } from "./PlacePicker";
import { Counter, Dates, Ideas, Preferences, RouteSheet } from "./RouteSheet";
import { PersonSwitch, Summary, TravelerDetails } from "./TravelerPreview";

export function TravelPlanner() {
  return (
    <section className="scene stage island-stage" id="plan" tabIndex={-1}>
      <div className="spread">
        <div className="chapter">
          <h2>Where can your budget take you?</h2>
          <p>
            Start anywhere. Choose a destination or try “I’m flexible” to
            compare sample trips for your group.
          </p>
          <img
            className="island"
            width="1050"
            height="700"
            src="/art/islands.webp"
            loading="lazy"
            alt="Palm trees, striped beach umbrellas and cabins on an island"
          />
        </div>
        <div className="sheet planner-sheet">
          <RouteSheet embedded />
        </div>
      </div>
    </section>
  );
}

function Account() {
  const { account, trip, reset, saving } = useTrip();
  const [confirm, setConfirm] = useState(false);
  const route = trip.from && trip.to;
  return (
    <>
      <img className="welcome-boat" src="/art/boat.webp" width="100" alt="" />
      <h2 id="dialog-title">
        {account?.signedIn ? "Signed in" + (account.name ? " as " + account.name : "") : "Save trips to your account"}
      </h2>
      {!account ? (
        <p className="muted" aria-busy="true">
          Checking your account…
        </p>
      ) : !account.available ? (
        <p className="muted">
          Accounts aren’t available on this server yet. Your route stays only in this browser
          {saving ? "" : " until you reload"}.
        </p>
      ) : account.signedIn ? (
        <div className="vertical">
          <p className="muted">
            Your trips and applications are saved to your account, so you can continue on any device.
          </p>
          <a className="btn dark" href={account.staff ? "/staff" : "/trips"}>
            {account.staff ? "Open work queue" : "Go to my trips"}
          </a>
          {!account.staff && route && (
            <a className="btn secondary" href="/trips?import=1">
              Save this route to my account
            </a>
          )}
        </div>
      ) : (
        <div className="vertical">
          <p className="muted">
            Planning and the free preview work without an account. Sign in to keep trips, invite fellow travelers and
            continue an application on another device. We email you a one-time link; no password needed.
          </p>
          <a className="btn dark" href={"/sign-in?next=" + encodeURIComponent(route ? "/trips?import=1" : "/trips")}>
            Sign in with email
          </a>
          <p className="muted small">
            Only your route and preferences can be copied from this browser, and only if you choose to. Passport,
            residence and visa answers are never copied.
          </p>
        </div>
      )}
      <button
        className="link destructive"
        onClick={() => (confirm ? reset() : setConfirm(true))}
      >
        {confirm ? "Confirm clearing this browser’s draft" : "Clear this browser’s trip draft"}
      </button>
      {confirm && (
        <button className="link" onClick={() => setConfirm(false)}>
          Cancel
        </button>
      )}
    </>
  );
}
export function TravelDialog() {
  const { dialog, show } = useTrip();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!dialog) {
      el.close();
      return;
    }
    if (!el.open) el.showModal();
    el.scrollTop = 0;
    const target =
      el.querySelector<HTMLElement>("[data-focus]") ||
      el.querySelector<HTMLElement>("#dialog-title") ||
      el.querySelector("button");
    if (target?.tagName === "H2") target.tabIndex = -1;
    target?.focus({ preventScroll: true });
  }, [dialog]);
  return (
    <dialog
      className={"modal " + (dialog === "preferences" ? "prefs" : dialog)}
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={() => show(null)}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            show(null);
        }
      }}
    >
      <div className="dialog-bar">
        <button
          className="close"
          aria-label="Close dialog"
          onClick={() => show(null)}
        >
          <X size={21} />
        </button>
      </div>
      {dialog === "search" && <PlacePicker />}
      {dialog === "account" && <Account />}
      {dialog === "planner" && <RouteSheet />}
      {dialog === "dates" && <Dates />}
      {dialog === "ideas" && <Ideas />}
      {dialog === "preferences" && <Preferences />}
      {dialog === "travelers" && <TravelerDetails />}
      {dialog === "trip" && <Summary />}
    </dialog>
  );
}
function calendarFile(date: string, destination: string) {
  const start = new Date(date);
  const iso = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  return (
    "data:text/calendar;charset=utf-8," +
    encodeURIComponent(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Poros//Trip//EN",
        "BEGIN:VEVENT",
        "UID:" + start.getTime() + "-" + destination + "@poros.example",
        "DTSTAMP:" + iso(new Date()),
        "DTSTART:" + iso(start),
        "DTEND:" + iso(new Date(start.getTime() + 1800000)),
        "SUMMARY:Review " + destination + " travel documents",
        "BEGIN:VALARM",
        "TRIGGER:-PT30M",
        "ACTION:DISPLAY",
        "DESCRIPTION:Review travel documents",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    )
  );
}

export function VisaPreparation() {
  const { trip: t, person, editTraveler, show, sample: d } = useTrip();
  const p = t.travelers[person];
  const tasks = [
    "Check passport validity and entry conditions",
    ...t.stops.map((s) => "Check transit rules for " + locationLabel(s)),
    "Check what supporting documents apply",
    "Review any application steps and fees",
    "Check if you need an appointment",
  ];
  const [expanded, toggle] = useState(false);
  return (
    <section className="scene stage preparation" id="prepare" tabIndex={-1}>
      <div className="spread">
        <div className="chapter">
          <h2>Leave the paperwork to us.</h2>
          <p>
            From your first passport check to the day of your appointment, keep
            track of what’s still on your list.
          </p>
          <img
            src="/art/port.webp"
            loading="lazy"
            className="port"
            alt="A sunlit harbor with fishing boats"
            width="1050"
            height="700"
          />
        </div>
        <div className="file-wrap">
          <div className="passport" aria-hidden="true">
            <img src="/mark.svg" alt="" />
            PASSPORT
          </div>
          <div className="sheet paperwork">
            {d && <Postmark d={d} />}
            <h3>{t.to ? "Before " + shortPlace(t.to) : "Before you travel"}</h3>
            <div className="route-actions">
              <PersonSwitch />
              <button className="route-link" onClick={() => show("travelers")}>
                {routeIssue(t) ? "Choose your route" : "Edit traveler details"}
              </button>
            </div>
            <p className="fine">
              {p.passport ? regions[p.passport] + " passport issuer. " : ""}
              {p.residence ? "Resident in " + regions[p.residence] + ". " : ""}
              {entryNotice}
            </p>
            <div className="progress">
              <span>Sample visa checklist</span>
              <output>
                {p.checks.length} of {tasks.length}
              </output>
            </div>
            <progress
              aria-label="Checklist progress"
              value={p.checks.length}
              max={tasks.length}
            />
            {tasks.map((task, i) => (
              <label className="task" key={i + task}>
                <input
                  type="checkbox"
                  checked={p.checks.includes(i)}
                  onChange={() =>
                    editTraveler({
                      checks: p.checks.includes(i)
                        ? p.checks.filter((c) => c !== i)
                        : [...p.checks, i],
                    })
                  }
                />
                <span>{task}</span>
              </label>
            ))}
            <button
              className="link remind"
              aria-expanded={expanded}
              onClick={() => toggle(!expanded)}
            >
              <CalendarDays size={17} />
              {p.reminder ? "Review reminder" : "Set a preparation reminder"}
            </button>
            {expanded && (
              <div className="reminder">
                <label>
                  Local appointment time
                  <input
                    type="datetime-local"
                    value={p.reminder}
                    onChange={(e) => editTraveler({ reminder: e.target.value })}
                  />
                </label>
                {p.reminder && (
                  <a
                    download="Poros-reminder.ics"
                    href={calendarFile(p.reminder, t.to?.code ?? "trip")}
                  >
                    Add to calendar
                  </a>
                )}
              </div>
            )}
            <p className="fine">
              Illustrative tasks only. Your checks and reminder reset when you
              edit the route or reload.
            </p>
            {d && (
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href={d.authority}
              >
                Official entry guidance for {d.name} <ArrowUpRight size={16} />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
export function PricingCalculator() {
  const {
    trip: { people },
  } = useTrip();
  const { original, saved, total } = pricing(people);
  return (
    <section className="scene stage golden" tabIndex={-1} id="pricing">
      <div className="spread">
        <div className="chapter">
          <h2>
            Who’s coming
            <br />
            with you?
          </h2>
          <p>
            Preview the trip pass for planning and document preparation. Bring
            someone and you’ll save 15% on the whole service fee.
          </p>
        </div>
        <div className="ticket sheet">
          <h3>Poros trip pass</h3>
          <p className="rate">$69 per traveler, per trip</p>
          <div className="ticket-count">
            Travelers <Counter />
          </div>
          <div className="lines" aria-live="polite">
            <p>
              Service fee <strong>{money(original, true)}</strong>
            </p>
            <p>
              Group savings {people > 1 ? "(15%)" : ""}
              <strong>
                {saved > 0 ? "−" : ""}
                {money(saved, true)}
              </strong>
            </p>
            <p className="sum">
              Total <strong>{money(total, true)}</strong>
            </p>
          </div>
          <PlanButton />
          <p className="fine">
            Flights, accommodation, government fees and other third-party travel
            costs are separate. Prices in USD.
          </p>
        </div>
      </div>
    </section>
  );
}
