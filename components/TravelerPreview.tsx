"use client";
import { ChevronDown, Download } from "lucide-react";
import {
  pricing,
  money,
  locations,
  routeIssue,
  travelDates,
} from "@/lib/travel";
import { locationLabel, regions, shortPlace } from "@/lib/geo";
import { useTrip } from "./TripContext";
import { openPlan } from "./planTab";
import { itineraryText } from "@/lib/itinerary";
import { assess, registry } from "@/lib/coverage";
import {
  EntryQuestions,
  EntryResult,
  Costs,
  DayPlan,
  Suggestions,
} from "./Preview";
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
  const {
    trip: t,
    editTraveler: edit,
    person,
    setPerson,
    show,
    account,
  } = useTrip();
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
      {p.docType && (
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
      <EntryQuestions
        trip={t}
        answers={p}
        edit={edit}
        sandbox={!!account?.sandbox}
      />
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
  const { trip: t, sample: d, show, go, setPerson, account } = useTrip();
  const rules = registry(!!account?.sandbox);
  return (
    <div className="global-flow trip-preview">
      <BackToRoute />
      <div>
        <h2 id="dialog-title">Your free trip preview</h2>
        <p className="trip-line">{locations(t).map(shortPlace).join(" → ")}</p>
        <p className="route-copy">
          {travelDates(t)} / {t.people}{" "}
          {t.people === 1 ? "traveler" : "travelers"}
        </p>
      </div>
      <div className="preview-pair">
        <Costs trip={t} sandbox={!!account?.sandbox} />
        <DayPlan trip={t} sandbox={!!account?.sandbox} />
      </div>
      <div>
        <h3>Preliminary entry checks</h3>
        <p className="route-copy">
          We haven't verified real visa services. Any matches below are
          fictional exercises. Only the authority decides entry. Approval is
          never guaranteed.
        </p>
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
            <EntryResult result={assess(t, p, rules)} />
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
      <Suggestions trip={t} />
      <div className="preview-block preview-optional">
        <div className="pass-line">
          <strong>Optional trip pass {t.people > 1 && "· 15% off"}</strong>
          <strong>{money(pricing(t.people).total, true)} USD</strong>
        </div>
        <p>
          $69 per traveler per trip. Includes daily plans and one specialist
          review each, with corrections to the original issue. Review can only
          be used on a supported route.
        </p>
        <p>
          Keep planning for free. No upload or card required. Paying never
          authorizes sharing, filing or booking.
        </p>
        {account?.sandbox && !account.staff ? (
          <>
            <a
              className="btn dark"
              href={
                account.signedIn
                  ? "/trips?import=1"
                  : "/sign-in?next=%2Ftrips%3Fimport%3D1"
              }
            >
              {account.signedIn
                ? "Save route & review passes"
                : "Sign in to explore test checkout"}
            </a>
            <small>
              Save your route and invite your group first. Each traveler adds
              their own private answers. The final price uses joined travelers.
            </small>
          </>
        ) : (
          <small>Purchases are disabled outside the test environment.</small>
        )}
      </div>
      <button className="btn dark" onClick={() => {
          go("itinerary");
          if (!d) openPlan("journal");
        }}>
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
  const { trip, show, account } = useTrip();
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
        encodeURIComponent(itineraryText(trip, !!account?.sandbox))
      }
    >
      <Download size={16} />
      Download group itinerary
    </a>
  );
}
