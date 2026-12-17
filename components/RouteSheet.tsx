"use client";
import { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  CalendarDays,
  Compass,
  Flag,
  MapPin,
  Minus,
  Plane,
  Plus,
  X,
} from "lucide-react";
import {
  type Trip,
  countryPlace,
  ranked,
  days,
  money,
  themes,
  routeIssue,
  travelDates,
  photo,
} from "@/lib/travel";
import { locationLabel, regions } from "@/lib/geo";
import { useTrip, type Field } from "./TripContext";
import { BackToRoute } from "./PlacePicker";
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

function PlaceField({ field }: { field: Field }) {
  const { trip, pick, update } = useTrip();
  const stop = typeof field === "number";
  const p = stop ? trip.stops[field] : trip[field];
  const Icon = stop ? Plane : field === "from" ? MapPin : Flag;
  const title = stop
    ? "Stop on the way" + (trip.stops.length > 1 ? " " + (field + 1) : "")
    : field === "from"
      ? "Leaving from"
      : "Going to";
  const label = p
    ? locationLabel(p) + (p.kind === "custom" ? " (unverified)" : "")
    : "City, airport or country";
  return (
    <div className="field">
      {title}
      <div className="place-field">
        <button
          type="button"
          aria-label={title + ", " + label}
          onClick={() => pick(field)}
        >
          <Icon size={20} />
          <span className={!p ? "empty-place" : undefined}>{label}</span>
        </button>
        {stop && (
          <button
            type="button"
            aria-label={"Remove stop " + (field + 1)}
            onClick={() =>
              update({ stops: trip.stops.filter((_, i) => i !== field) })
            }
          >
            <X size={19} />
          </button>
        )}
      </div>
    </div>
  );
}
function LegacyChoices() {
  const { confirm, accept } = useTrip();
  const old = [
    confirm.from && "leaving from " + confirm.from.name,
    confirm.to && "going to " + confirm.to.name,
    confirm.passport && "passport issued by " + regions[confirm.passport],
  ].filter(Boolean);
  return old.length ? (
    <div className="old-choices">
      <strong>Check your previous draft</strong>
      <p>These could be old defaults. Do you want to keep {old.join(", ")}?</p>
      <div className="route-actions">
        <button className="route-link" onClick={() => accept(true)}>
          Use these details
        </button>
        <button className="route-link" onClick={() => accept(false)}>
          Choose again
        </button>
      </div>
    </div>
  ) : null;
}
export function RouteSheet({ embedded = false }: { embedded?: boolean }) {
  const { trip: t, update, show, pick, card, setPerson } = useTrip();
  const [attempted, attempt] = useState(false);
  const issue = routeIssue(t);
  const dateLabel = travelDates(t);
  return (
    <div className="global-flow">
      <div className="route-actions route-top">
        <span>Your route</span>
        <button className="route-link" onClick={() => show("ideas")}>
          <Compass size={17} />
          I’m flexible
        </button>
      </div>
      <div>
        {embedded ? (
          <h3>Where are you heading?</h3>
        ) : (
          <h2 id="dialog-title">Where are you heading?</h2>
        )}
        <p className="route-copy">Search by city, airport or country.</p>
      </div>
      <LegacyChoices />
      <PlaceField field="from" />
      {t.stops.map((p, i) => (
        <PlaceField key={p.id + i} field={i} />
      ))}
      <PlaceField field="to" />
      {!t.to && card.id !== "world" && (
        <button
          className="suggestion route-link"
          onClick={() => update({ to: countryPlace(card) })}
        >
          <img src={photo(card)} alt="" />
          Use {card.name}
        </button>
      )}
      <div className="route-actions">
        <button className="route-link" onClick={() => pick(t.stops.length)}>
          <Plus size={18} />
          Add a stop
        </button>
        <button
          className="route-link"
          disabled={!t.from && !t.to}
          onClick={() =>
            update({ to: t.from, from: t.to, stops: [...t.stops].reverse() })
          }
        >
          <ArrowRightLeft size={19} />
          Swap route
        </button>
      </div>
      <div className="row dates-count">
        <div className="field">
          Travel dates
          <button
            className="date-choice"
            aria-label={"Travel dates, " + dateLabel}
            onClick={() => show("dates")}
          >
            <CalendarDays size={18} />
            {dateLabel}
          </button>
        </div>
        <div className="field">
          Travelers
          <Counter />
        </div>
      </div>
      <div className="route-actions">
        <span className="pref-summary">
          {money(t.budget)} USD budget / {t.pace} pace
        </span>
        <button
          className="route-link"
          aria-label="Edit budget, interests and pace"
          onClick={() => show("preferences")}
        >
          Edit
        </button>
      </div>
      {issue && (attempted || (t.from && t.to)) && (
        <p role="alert" className="route-error">
          {issue}
        </p>
      )}
      <button
        className="btn dark"
        onClick={() => {
          if (issue) {
            attempt(true);
            return;
          }
          setPerson(0);
          show("travelers");
        }}
      >
        Continue
      </button>
    </div>
  );
}
export function Dates() {
  const { trip, show, update: save } = useTrip();
  const [t, setDates] = useState(trip);
  const update = (change: Partial<Trip>) => setDates({ ...t, ...change });
  const [today, setToday] = useState("");
  useEffect(() => {
    const d = new Date();
    setToday(
      new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10),
    );
  }, []);
  return (
    <form
      className="global-flow"
      onSubmit={(e) => {
        e.preventDefault();
        save({ start: t.start, end: t.end });
        show("planner");
      }}
    >
      <BackToRoute />
      <h2 id="dialog-title">When will you travel?</h2>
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
      <button className="btn dark">Save dates</button>
      <button
        type="button"
        className="route-link"
        onClick={() => {
          save({ start: "", end: "" });
          show("planner");
        }}
      >
        Keep dates flexible
      </button>
    </form>
  );
}
export function Preferences() {
  const { trip, show, update: apply } = useTrip();
  const [t, edit] = useState(trip);
  const update = (data: Partial<Trip>) => edit({ ...t, ...data });
  return (
    <form
      className="global-flow preferences"
      onSubmit={(e) => {
        e.preventDefault();
        apply({ budget: t.budget, pace: t.pace, themes: t.themes });
        show("planner");
      }}
    >
      <BackToRoute />
      <h2 id="dialog-title">How do you like to travel?</h2>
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
      <button className="btn dark">Save preferences</button>
    </form>
  );
}
export function Ideas() {
  const { trip, update, show } = useTrip();
  const choices = ranked(trip);
  return (
    <div className="global-flow">
      <BackToRoute />
      <h2 id="dialog-title">Where could you go?</h2>
      <p className="route-copy">
        Sample costs for {days(trip)} days and {trip.people}{" "}
        {trip.people === 1 ? "traveler" : "travelers"}, with a room and the trip
        pass. Budget {money(trip.budget)} USD.
      </p>
      <button className="route-link" onClick={() => show("preferences")}>
        Edit budget and interests
      </button>
      <div className="place-results">
        {choices.map(({ d, total, partial, matches }) => (
          <button
            key={d.id}
            onClick={() => {
              update({ to: countryPlace(d) });
              show("planner");
            }}
          >
            <img src={photo(d)} alt="" />
            <span>
              {d.name}
              <small>
                {d.city}
                {matches.length ? " / " + matches.join(", ") : ""}
              </small>
            </span>
            <span className="idea-total">
              {money(total, true)}
              <small>
                {partial
                  ? "Flight estimate unavailable"
                  : total > trip.budget
                    ? "Over budget"
                    : "Within budget"}
              </small>
            </span>
          </button>
        ))}
        {!choices.length && (
          <p>Try a different route or search all destinations.</p>
        )}
      </div>
      <button className="btn dark" onClick={() => show("search")}>
        Search all destinations
      </button>
    </div>
  );
}
