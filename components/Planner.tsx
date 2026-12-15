"use client";
import { useEffect, useRef, useState, FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  MapPin,
  Minus,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import {
  type Trip,
  departures,
  destinations,
  photo,
  ranked,
  estimate,
  days,
  pricing,
  money,
  themes,
  itineraryText,
} from "@/lib/travel";
import { useTrip } from "./TripContext";
import { Postmark } from "./Hero";
import { PlanButton } from "./Navigation";

export function Counter() {
  const {
    trip: { people },
    update,
  } = useTrip();
  return (
    <div className="counter" role="group" aria-label="Travelers">
      <button
        type="button"
        aria-label="Remove traveler"
        disabled={people <= 1}
        onClick={() => update({ people: people - 1 })}
      >
        <Minus size={18} />
      </button>
      <output>{people}</output>
      <button
        type="button"
        aria-label="Add traveler"
        disabled={people >= 20}
        onClick={() => update({ people: people + 1 })}
      >
        <Plus size={18} />
      </button>
    </div>
  );
}

function Preferences({ submit }: { submit: () => void }) {
  const { trip: t, update } = useTrip();
  const [today, setToday] = useState("");
  useEffect(() => {
    const d = new Date();
    setToday(
      new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10),
    );
  }, []);
  const valid = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };
  return (
    <form className="preferences" onSubmit={valid}>
      <div className="row">
        <label>
          Leaving from
          <div className="select-wrap">
            <MapPin size={17} />
            <select
              value={t.from}
              onChange={(e) => update({ from: e.target.value as Trip["from"] })}
            >
              {Object.keys(departures).map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
            <ChevronDown size={16} />
          </div>
        </label>
        <div className="field">
          <span>Travelers</span>
          <Counter />
        </div>
      </div>
      <div className="row">
        <label>
          Departure
          <input
            type="date"
            value={t.start}
            min={today}
            required={!!t.end}
            onChange={(e) =>
              update({
                start: e.target.value,
                end: e.target.value > t.end ? "" : t.end,
              })
            }
          />
        </label>
        <label>
          Return
          <input
            type="date"
            value={t.end}
            min={t.start || today}
            required={!!t.start}
            onChange={(e) => update({ end: e.target.value })}
          />
        </label>
      </div>
      <div className="budget-field">
        <label>
          Total budget <span>(USD)</span>
          <strong>
            <span>$</span>
            <input
              aria-label="Total budget in dollars"
              value={t.budget || ""}
              type="number"
              min="1"
              max="999999"
              required
              onChange={(e) =>
                update({
                  budget: Math.min(999999, Math.max(0, +e.target.value)),
                })
              }
            />
          </strong>
        </label>
        <input
          aria-label="Budget slider"
          type="range"
          min="100"
          max={Math.max(10000, Math.ceil(t.budget / 10000) * 10000)}
          step="50"
          value={t.budget}
          onChange={(e) => update({ budget: +e.target.value })}
        />
      </div>
      <fieldset className="choices">
        <legend>What do you love?</legend>
        {themes.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={t.themes.includes(key)}
            onClick={() =>
              update({
                themes: t.themes.includes(key)
                  ? t.themes.filter((k) => k !== key)
                  : [...t.themes, key],
              })
            }
          >
            {key}
          </button>
        ))}
      </fieldset>
      <div className="pace">
        <label>
          Travel pace
          <select
            value={t.pace}
            onChange={(e) => update({ pace: e.target.value as Trip["pace"] })}
          >
            <option>Easy</option>
            <option>Balanced</option>
            <option>Full</option>
          </select>
        </label>
      </div>
      <button type="submit" className="btn dark">
        Find my destinations
      </button>
      <p className="fine">
        Demo estimates for {t.start && t.end ? days(t) : 5} days.{" "}
        {(!t.start || !t.end) && "Leave dates blank to stay flexible."}
      </p>
    </form>
  );
}

function Recommendations({ back }: { back: () => void }) {
  const { trip, country, select, show } = useTrip();
  const results = ranked(trip);
  const best = results.slice(0, 3);
  const chosen = results.find((o) => o.d === country);
  if (chosen && !best.includes(chosen)) best.push(chosen);
  return (
    <div className="results">
      <h3>
        {best[0].total <= trip.budget
          ? "Trips within reach"
          : "The closest matches"}
      </h3>
      <p className="muted">
        From {trip.from} for {days(trip)} days. Demo totals include the Poros
        fee for {trip.people}.
      </p>
      {best.map(({ d, total, matches }) => (
        <button
          key={d.id}
          onClick={() => {
            select(d.id);
            show("trip");
          }}
        >
          <img src={photo(d)} alt="" />
          <span>
            {d.name}
            <small>{matches.length ? matches.join(" & ") : d.city}</small>
          </span>
          <span>
            {money(total, true)}
            <small>
              {total > trip.budget
                ? money(total - trip.budget, true) + " over"
                : "Within budget"}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      <button className="link" onClick={back}>
        Edit preferences
      </button>
    </div>
  );
}

function PlanningForm() {
  const [results, setResults] = useState(false);
  const { country, trip } = useTrip();
  const root = useRef<HTMLDivElement>(null);
  function turn(next: boolean) {
    setResults(next);
    requestAnimationFrame(() =>
      root.current?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <div className="planning" ref={root}>
      {results ? (
        <Recommendations back={() => turn(false)} />
      ) : (
        <Preferences submit={() => turn(true)} />
      )}
      {!results && country.city !== trip.from && <ChosenTrip />}
    </div>
  );
}
function ChosenTrip() {
  const { country, show } = useTrip();
  return (
    <button className="link chosen" type="button" onClick={() => show("trip")}>
      Continue with {country.name}
    </button>
  );
}

export function TravelPlanner() {
  return (
    <section className="scene stage island-stage" id="plan" tabIndex={-1}>
      <div className="spread">
        <div className="chapter">
          <h2>Where can your budget take you?</h2>
          <p>
            Pick a starting point and a few things you love. We’ll add up the
            costs for everyone coming along.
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
          <PlanningForm />
        </div>
      </div>
    </section>
  );
}

function SearchDestinations() {
  const { country, select, go } = useTrip();
  const [query, setQuery] = useState("");
  const matches = destinations.filter((d) =>
    [
      d.name,
      d.id,
      d.city,
      d.code,
      ...d.accents,
      ...d.sights,
      d.id === "indonesia" ? "Bali" : "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <h2 id="dialog-title">Where would you like to go?</h2>
      <div className="search-field">
        <Search size={20} />
        <input
          data-focus
          type="search"
          aria-label="Search destinations"
          placeholder="Search countries or cities"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="place-list">
        {matches.map((d) => (
          <button
            key={d.id}
            onClick={() => {
              select(d.id);
              go("home");
            }}
          >
            <img src={photo(d)} alt="" />
            <span>
              {d.name}
              <small>{d.city}</small>
            </span>
            {d === country && <Check size={19} />}
          </button>
        ))}
      </div>
      {!matches.length && (
        <p>
          That stop isn’t in the demo yet.{" "}
          <button className="link" onClick={() => setQuery("")}>
            See all destinations
          </button>
        </p>
      )}
      <button className="link search-plan" onClick={() => go("plan")}>
        <Compass size={18} />
        Find a trip within my budget
      </button>
    </>
  );
}

function Summary() {
  const { trip, country, show, go, saving } = useTrip();
  const total = estimate(country, trip);
  const group = pricing(trip.people);
  return (
    <>
      <div className="summary-title">
        <img src={photo(country)} alt="" />
        <div>
          <h2 id="dialog-title">{country.name}</h2>
          <p>
            From {trip.from}, {days(trip)} days
          </p>
        </div>
      </div>
      <p className="compact">
        <Users size={17} />
        {trip.people} {trip.people === 1 ? "traveler" : "travelers"}
        <CalendarDays size={17} />
        {trip.start && trip.end
          ? trip.start + " to " + trip.end
          : "Flexible dates"}
      </p>
      <div className="lines">
        <p>
          Return flights<strong>{money(total.flight * trip.people)}</strong>
        </p>
        <p>
          Stay for {days(trip) - 1} nights
          <strong>
            {money(total.room * (days(trip) - 1) * Math.ceil(trip.people / 2))}
          </strong>
        </p>
        <p>
          Meals, travel & activities
          <strong>
            {money(
              (total.extras * days(trip) +
                trip.indoor.slice(0, Math.min(3, days(trip))).filter(Boolean)
                  .length *
                  12) *
                trip.people,
            )}
          </strong>
        </p>
        <p>
          Poros pass {group.saved > 0 ? "(15% off)" : ""}
          <strong>{money(group.total, true)}</strong>
        </p>
        <p className="sum">
          Sample total <strong>{money(total.total, true)}</strong>
        </p>
      </div>
      <p className="summary-budget">
        {money(Math.abs(trip.budget - total.total), true)}{" "}
        {trip.budget < total.total ? "over" : "under"} your budget.
      </p>
      <p className="muted">
        Estimates in USD, excluding visa fees. No booking or payment.{" "}
        {saving
          ? "Your draft is saved in this browser."
          : "Local storage unavailable. Download your itinerary to keep it."}
      </p>
      <div className="vertical">
        <button className="btn dark" onClick={() => go("itinerary")}>
          Explore my itinerary
        </button>
        <button className="link" onClick={() => go("prepare")}>
          Prepare travel documents
        </button>
        <button className="link" onClick={() => show("planner")}>
          Change trip details
        </button>
        <DownloadPlan />
      </div>
    </>
  );
}
export function DownloadPlan() {
  const { trip } = useTrip();
  return (
    <a
      className="download"
      download={"Poros-" + trip.country + ".txt"}
      href={
        "data:text/plain;charset=utf-8," +
        encodeURIComponent(itineraryText(trip))
      }
    >
      <Download size={16} />
      Download group itinerary
    </a>
  );
}

function Account() {
  const { name, setName, show, reset, saving } = useTrip();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <img className="welcome-boat" src="/art/boat.webp" width="100" alt="" />
      <h2 id="dialog-title">
        {name ? "Welcome, " + name : "Sign in to Poros"}
      </h2>
      <p className="muted">
        {saving
          ? "This demo uses a local profile on this browser. No password or online account is needed."
          : "This demo profile will only last until you reload."}
      </p>
      {!name ? (
        <form
          className="vertical"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget)
              .get("first")
              ?.toString()
              .trim();
            if (value) {
              setName(value);
              show("trip");
            }
          }}
        >
          <label>
            First name
            <input
              data-focus
              required
              pattern=".*\S.*"
              name="first"
              maxLength={28}
              autoComplete="given-name"
            />
          </label>
          <button className="btn dark">Continue with demo profile</button>
        </form>
      ) : (
        <div className="vertical">
          <button className="btn dark" onClick={() => show("trip")}>
            View my trip
          </button>
          <button
            className="link"
            onClick={() => {
              setName("");
              show(null);
            }}
          >
            Sign out of demo profile
          </button>
        </div>
      )}
      <button
        className="link destructive"
        onClick={() => (confirm ? reset() : setConfirm(true))}
      >
        {confirm
          ? "Confirm clearing this draft and profile"
          : "Clear local trip data"}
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
  const { dialog, show, country } = useTrip();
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
      el.querySelector("button");
    target?.focus({ preventScroll: true });
  }, [dialog]);
  return (
    <dialog
      className={"modal " + dialog}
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
      <button
        className="close"
        aria-label="Close dialog"
        onClick={() => show(null)}
      >
        <X size={21} />
      </button>
      {dialog === "search" && <SearchDestinations />}
      {dialog === "account" && <Account />}
      {dialog === "planner" && (
        <>
          <h2 id="dialog-title" className="planning-title">
            <img src="/art/boat.webp" width="58" alt="" />
            Plan my trip
          </h2>
          <button className="destination-choice" onClick={() => show("search")}>
            <img src={photo(country)} alt="" />
            {country.name}
            <ChevronDown size={16} />
          </button>
          <PlanningForm />
        </>
      )}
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
  const { trip: t, update, country: d } = useTrip();
  const tasks = [
    "Check passport validity and eligibility",
    "Gather a recent photo and travel details",
    "Review the application form and fees",
    d.id === "singapore"
      ? "Check arrival card instructions"
      : "Check appointment and submission steps",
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
            <Postmark d={d} />
            <h3>Before {d.name}</h3>
            <label className="nationality">
              Passport country
              <select
                value={t.passport}
                onChange={(e) =>
                  update({ passport: e.target.value, checks: [], reminder: "" })
                }
              >
                {[
                  "India",
                  "Australia",
                  "Canada",
                  "Singapore",
                  "United Kingdom",
                  "United States",
                  "Other",
                ].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <div className="progress">
              <span>Sample visa checklist</span>
              <output>
                {t.checks.length} of {tasks.length}
              </output>
            </div>
            <progress value={t.checks.length} max={tasks.length} />
            {tasks.map((task, i) => (
              <label className="task" key={task}>
                <input
                  type="checkbox"
                  checked={t.checks.includes(i)}
                  onChange={() =>
                    update({
                      checks: t.checks.includes(i)
                        ? t.checks.filter((c) => c !== i)
                        : [...t.checks, i],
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
              {t.reminder ? "Review reminder" : "Set a preparation reminder"}
            </button>
            {expanded && (
              <div className="reminder">
                <label>
                  Local appointment time
                  <input
                    type="datetime-local"
                    value={t.reminder}
                    onChange={(e) => update({ reminder: e.target.value })}
                  />
                </label>
                {t.reminder && (
                  <a
                    download="Poros-reminder.ics"
                    href={calendarFile(t.reminder, d.id)}
                  >
                    Add to calendar
                  </a>
                )}
              </div>
            )}
            <p className="fine">
              Illustrative tasks only. Check eligibility for your passport
              {t.passport !== "Other" ? " (" + t.passport + ")" : ""}, residence
              and travel dates with the issuing authority. Approval is never
              guaranteed.
            </p>
            <a
              className="link"
              href={d.authority}
              rel="noreferrer"
              target="_blank"
            >
              Official entry guidance <ArrowUpRight size={16} />
            </a>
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
            One trip pass covers planning, document preparation and help along
            the way. Bring someone and you’ll save 15% on the whole service fee.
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
