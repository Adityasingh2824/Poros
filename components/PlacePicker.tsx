"use client";
import { useEffect, useId, useMemo, useState, useRef } from "react";
import { ArrowLeft, MapPin, Search, Plane, Globe2, Plus } from "lucide-react";
import {
  countries,
  customPlace,
  findLocations,
  regions,
  loadLocations,
  normalize,
  type Location,
  type LocationIndex,
} from "@/lib/geo";
import { destinations, countryPlace, photo, sampleFor } from "@/lib/travel";
import { useTrip } from "./TripContext";

export function BackToRoute() {
  const { show } = useTrip();
  return (
    <button
      type="button"
      className="route-link"
      onClick={() => show("planner")}
    >
      <ArrowLeft size={18} />
      Edit route
    </button>
  );
}

export function CountryOptions() {
  return (
    <>
      <option value="">Choose a country or territory</option>
      {countries.map((c) => (
        <option value={c.code} key={c.id}>
          {c.name}
        </option>
      ))}
    </>
  );
}

export function PlacePicker() {
  const { trip, field, update, show } = useTrip();
  const id = useId();
  const [index, setIndex] = useState<LocationIndex>();
  const [failed, setFailed] = useState(false);
  const [query, write] = useState("");
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const title =
    field === "from"
      ? "Leaving from"
      : field === "to"
        ? "Going to"
        : "Stop on the way";
  const browsing = !query.trim();
  useEffect(() => {
    let live = true;
    loadLocations()
      .then((data) => {
        if (live) setIndex(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  const results = useMemo(() => {
    if (browsing)
      return field === "to" ? destinations.map(countryPlace) : countries;
    return findLocations(query, index, 30);
  }, [field, index, query, browsing]);
  function choose(p: Location) {
    if (typeof field === "number") {
      const stops = trip.stops.slice();
      stops[field] = p;
      update({ stops });
    } else update({ [field]: p });
    show("planner");
  }
  function highlight(i: number) {
    setActive(i);
    document.getElementById(id + i)?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className="global-flow">
      <BackToRoute />
      <h2 id="dialog-title">{title}</h2>
      <label className="search-field">
        <Search size={19} />
        <input
          role="combobox"
          aria-autocomplete="list"
          aria-controls={id}
          aria-expanded={!adding}
          aria-activedescendant={active >= 0 ? id + active : undefined}
          aria-label="Search city, airport or country"
          type="search"
          value={query}
          data-focus
          placeholder="City, airport or country"
          maxLength={100}
          ref={input}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            write(e.target.value);
            setActive(-1);
            setAdding(false);
            setCode("");
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (adding || e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && results.length) {
              e.preventDefault();
              choose(results[Math.max(0, active)]);
            }
            if (
              (e.key === "ArrowDown" || e.key === "ArrowUp") &&
              results.length
            ) {
              e.preventDefault();
              highlight(
                e.key === "ArrowDown"
                  ? (active + 1) % results.length
                  : active <= 0
                    ? results.length - 1
                    : active - 1,
              );
            }
          }}
        />
      </label>
      <div className="fine" role="status">
        {failed
          ? "City and airport search is offline. Choose a country or add a place by name."
          : !index
            ? "Loading cities and airports…"
            : browsing
              ? field === "to"
                ? "Featured trips. Search above for any destination"
                : "Countries and territories"
              : results.length
                ? results.length + " matches shown"
                : "No matches. Check the spelling or add a place."}
      </div>
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label={title}
        className="place-results"
        hidden={adding}
      >
        {results.map((p, i) => {
          const d = sampleFor(p);
          const Icon =
            p.kind === "country"
              ? Globe2
              : p.kind === "airport"
                ? Plane
                : MapPin;
          return (
            <button
              key={p.id}
              type="button"
              role="option"
              id={id + i}
              aria-selected={active === i}
              tabIndex={-1}
              onClick={() => choose(p)}
            >
              {d && p.kind === "country" ? (
                <img src={photo(d)} alt="" loading="lazy" />
              ) : (
                <Icon size={21} />
              )}
              <span>
                {p.kind === "airport" && <strong>{p.detail} / </strong>}
                {p.name}
                <small>
                  {p.kind === "country"
                    ? "Country or territory"
                    : (p.kind === "airport" ? "Airport" : p.detail || "City") +
                      ", " +
                      regions[p.code]}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {normalize(query) &&
        (!adding ? (
          <button
            className="route-link custom-link"
            onClick={() => setAdding(true)}
          >
            <Plus size={17} />
            Add “{query.trim()}” as an unverified place
          </button>
        ) : (
          <form
            className="custom-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (code) choose(customPlace(query, code));
            }}
          >
            <label>
              Country or territory
              <select
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              >
                <CountryOptions />
              </select>
            </label>
            <p className="fine">
              Your spelling stays on the route. Custom places have no verified
              entry guidance or fare.
            </p>
            <button className="btn dark">Use this place</button>
            <button
              type="button"
              className="route-link"
              onClick={() => {
                setAdding(false);
                input.current?.focus();
              }}
            >
              Back to results
            </button>
          </form>
        ))}
      <p className="fine sources">
        Place data from{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>{" "}
        (
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 4.0
        </a>
        , adapted) and{" "}
        <a
          href="https://ourairports.com/data/"
          target="_blank"
          rel="noreferrer"
        >
          OurAirports
        </a>
        .
      </p>
    </div>
  );
}
