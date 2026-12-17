"use client";
import { ChevronDown, Download } from "lucide-react";
import {
  estimate,
  days,
  pricing,
  money,
  itineraryText,
  locations,
  routeIssue,
  travelDates,
  missingDetails,
  entryNotice,
  schedule,
} from "@/lib/travel";
import { locationLabel, regions, shortPlace } from "@/lib/geo";
import { useTrip } from "./TripContext";
import { BackToRoute, CountryOptions } from "./PlacePicker";

export function PersonSwitch() {
  const { trip, person, setPerson } = useTrip();
  return trip.people > 1 ? (
    <div className="choose-person">
      <select
        aria-label="Active traveler"
        value={person}
        onChange={(e) => setPerson(Number(e.target.value))}
      >
        {trip.travelers.map((_, i) => (
          <option key={i} value={i}>
            Traveler {i + 1} of {trip.people}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </div>
  ) : null;
}
export function TravelerDetails() {
  const { trip: t, editTraveler: edit, person, setPerson, show } = useTrip();
  const p = t.travelers[person];
  return (
    <div className="global-flow">
      <div className="route-actions route-top">
        <BackToRoute />
        <PersonSwitch />
      </div>
      <div>
        <h2 id="dialog-title">Which passport will you use?</h2>
        <p className="route-copy">
          Your entry steps depend on your own details.
        </p>
      </div>
      <p className="trip-line">
        {locations(t).map(shortPlace).join(" → ")}
        <br />
        {travelDates(t)}
      </p>
      <label>
        Passport issuing country or territory
        <select
          value={p.passport}
          onChange={(e) => edit({ passport: e.target.value })}
        >
          <CountryOptions />
        </select>
      </label>
      <label>
        Passport type
        <select
          value={p.docType}
          onChange={(e) => edit({ docType: e.target.value })}
        >
          <option value="">Choose document type</option>
          <option>Ordinary passport</option>
          <option>Diplomatic passport</option>
          <option>Official or service passport</option>
          <option>Other travel document</option>
        </select>
      </label>
      {p.docType && p.docType !== "Ordinary passport" && (
        <label>
          Nationality
          <select
            value={p.nationality}
            onChange={(e) => edit({ nationality: e.target.value })}
          >
            <CountryOptions />
            <option value="unknown">Stateless or unspecified</option>
          </select>
        </label>
      )}
      <label>
        Country of residence
        <select
          value={p.residence}
          onChange={(e) => edit({ residence: e.target.value })}
        >
          <CountryOptions />
        </select>
      </label>
      <label>
        Reason for travel
        <select
          value={p.purpose}
          onChange={(e) => edit({ purpose: e.target.value })}
        >
          <option value="">Choose a reason</option>
          <option>Tourism</option>
          <option>Visiting family or friends</option>
        </select>
      </label>
      {p.purpose === "Visiting family or friends" && (
        <label>
          Host address (optional, fictional only)
          <input
            type="text"
            maxLength={180}
            autoComplete="off"
            value={p.hostAddress}
            placeholder="Leave blank to include a hotel"
            onChange={(e) => edit({ hostAddress: e.target.value })}
          />
        </label>
      )}
      <p className="fine">
        Free preview. Use fictional details only. You can leave fields blank.
        These answers stay in this tab until you reload.
      </p>
      {person < t.people - 1 && (
        <button
          className="btn dark"
          onClick={() => {
            setPerson(person + 1);
            document.getElementById("dialog-title")?.focus();
            document.querySelector("dialog")?.scrollTo(0, 0);
          }}
        >
          Next traveler
        </button>
      )}
      <button
        className={person < t.people - 1 ? "route-link" : "btn coral"}
        onClick={() => show("trip")}
      >
        Preview my trip
      </button>
    </div>
  );
}
export function Summary() {
  const { trip: t, sample: d, show, go, setPerson } = useTrip();
  const costs = d && estimate(d, t);
  return (
    <div className="global-flow trip-preview">
      <BackToRoute />
      <div>
        <h2 id="dialog-title">Your trip preview</h2>
        <p className="trip-line">{locations(t).map(shortPlace).join(" → ")}</p>
        <p className="route-copy">
          {travelDates(t)} / {t.people}{" "}
          {t.people === 1 ? "traveler" : "travelers"}
        </p>
      </div>
      <div className="trip-cost">
        <p>
          Group budget <strong>{money(t.budget)} USD</strong>
        </p>
        <p>
          Poros pass {t.people > 1 && "(15% off)"}{" "}
          <strong>{money(pricing(t.people).total, true)}</strong>
        </p>
        {costs && d ? (
          <>
            <p>
              Sample {costs.partial ? "subtotal" : "total"} with pass
              <strong>{money(costs.total, true)}</strong>
            </p>
            <span className="fine">
              {days(t)} days in {d.city},{" "}
              {costs.rooms
                ? costs.rooms + (costs.rooms === 1 ? " room" : " rooms")
                : "staying with a host"}
              , meals and activities.{" "}
              {costs.partial
                ? "Excludes flights."
                : "Includes sample return flights."}
            </span>
          </>
        ) : (
          <span className="fine">
            Local cost estimates aren’t available for this destination.
          </span>
        )}
        {(!costs || costs.partial) && (
          <strong>Flight estimate unavailable</strong>
        )}
        <span className="fine">
          Demo prices in USD. No payment or reservation.
        </span>
      </div>
      <div>
        <h4>Entry checks</h4>
        <p className="route-copy">{entryNotice}</p>
        {t.travelers.map((p, i) => (
          <div className="entry-person" key={i}>
            <div className="route-actions">
              <strong>Traveler {i + 1}</strong>
              <button
                className="route-link"
                onClick={() => {
                  setPerson(i);
                  show("travelers");
                }}
              >
                Edit traveler {i + 1}
              </button>
            </div>
            <p className="fine">
              {p.passport ? regions[p.passport] + " passport issuer. " : ""}
              {p.residence ? "Resident in " + regions[p.residence] + ". " : ""}
              {p.purpose && p.purpose + "."}
            </p>
            {missingDetails(p) && (
              <p className="fine">Still needed — {missingDetails(p)}.</p>
            )}
            {t.stops.map((s, i) => (
              <p className="fine" key={i}>
                Check transit conditions for {locationLabel(s)}.
              </p>
            ))}
            <p className="fine">
              Check entry for {locationLabel(t.to!)} with the issuing authority
              {!t.start ? " once dates are set" : ""}.
            </p>
          </div>
        ))}
        <button className="route-link" onClick={() => go("prepare")}>
          Open preparation checklist
        </button>
        <a className="route-link" href="/visa-draft">
          See a sample visa draft (test environment)
        </a>
        <p className="fine">
          Uses two fictional travelers and a fictional form, not this trip.
        </p>
      </div>
      <div>
        <h4>{d ? "A sample day in " + d.city : "Your travel journal"}</h4>
        {d ? (
          schedule(d, t, 0).map((item) => (
            <p className="route-copy" key={item.time}>
              {item.time} / {item.name}
            </p>
          ))
        ) : (
          <p className="route-copy">
            There’s no sample day for this destination yet. Add your own stops,
            notes and expenses.
          </p>
        )}
      </div>
      <button className="btn dark" onClick={() => go("itinerary")}>
        {d ? "Explore my itinerary" : "Open travel journal"}
      </button>
      <DownloadPlan />
      <p className="fine">
        The group download leaves out traveler details, checklists and journal
        entries.
      </p>
    </div>
  );
}
export function DownloadPlan() {
  const { trip, show } = useTrip();
  if (routeIssue(trip))
    return (
      <button className="link" onClick={() => show("planner")}>
        Choose a route to download
      </button>
    );
  return (
    <a
      className="download"
      download={"Poros-" + trip.to!.code + ".txt"}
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
