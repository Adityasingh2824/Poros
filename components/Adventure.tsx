"use client";
import { useState } from "react";
import { BedDouble, Check, Plane } from "lucide-react";
import { shortPlace } from "@/lib/geo";
import { estimate, money, sampleFor, type Destination } from "@/lib/travel";
import { calendar, tripCosts } from "@/lib/itinerary";
import { canPlay, stories } from "@/lib/local";
import { placeId } from "@/lib/places";
import { useTrip } from "./TripContext";
import { usePlan } from "./PlanStore";
import { DayBook, DayMap } from "./DayBook";
import { openPlan, usePlanTab } from "./planTab";
import { AudioGuide, Companion } from "./Companion";
import { DownloadPlan } from "./TravelerPreview";

function TransportChoices({ d }: { d: Destination }) {
  const { trip: t, update } = useTrip();
  const { trip } = usePlan();
  const costs = tripCosts(trip) ?? estimate(d, trip);
  return (
    <div className="transport">
      <h4>
        <Plane size={18} />
        {t.from ? shortPlace(t.from) : "Departure"} to {d.city}
      </h4>
      {costs.flight === null ? (
        <p className="fine">Flight estimate unavailable</p>
      ) : (
        [false, true].map((direct) => (
          <button
            key={String(direct)}
            aria-pressed={direct === t.direct}
            onClick={() => update({ direct })}
          >
            <span>
              {direct ? "Nonstop" : "One connection"}
              <small>{direct ? "Checked bag" : "Cabin bag"} per traveler</small>
            </span>
            <span>
              {money(costs.flight! - (t.direct ? 85 : 0) + (direct ? 85 : 0))}{" "}
              return {direct === t.direct && <Check size={16} />}
            </span>
          </button>
        ))
      )}
      <h4>
        <BedDouble size={18} />
        {costs.rooms ? "Room for two" : "Staying with a host"}
      </h4>
      {costs.rooms > 0 &&
        [false, true].map((hotel) => (
          <button
            key={String(hotel)}
            aria-pressed={hotel === t.hotel}
            onClick={() => update({ hotel })}
          >
            <span>
              {hotel ? "Central hotel" : "Guesthouse"}
              <small>{hotel ? "Flexible cancellation" : "Nonrefundable"}</small>
            </span>
            <span>
              {money(costs.room - (t.hotel ? 32 : 0) + (hotel ? 32 : 0))} a
              night {hotel === t.hotel && <Check size={16} />}
            </span>
          </button>
        ))}
      <p className="fine">
        Illustrative options only. Sample{" "}
        {costs.partial ? "subtotal without flights" : "total"} with your choices
        and trip pass is {money(costs.total, true)}.
      </p>
    </div>
  );
}

export function InteractiveItinerary() {
  const { trip: t, show } = useTrip();
  const { trip } = usePlan();
  const [active, focus] = useState("");
  const [tab, setTab] = usePlanTab();
  const city = sampleFor(trip.to)?.city ?? shortPlace(trip.to!);
  return (
    <section className="scene stage itinerary" id="itinerary" tabIndex={-1}>
      <div className="spread adventure">
        <div className="chapter">
          <h2>Every day, planned around you.</h2>
          <p>
            {sampleFor(trip.to)
              ? "Try a day in " + city + ". Pick a stop, then swap, pin or move it to see how your day changes."
              : "Add the places you know in " + city + ". Poros keeps the times, costs and bookings in order."}
          </p>
          <DayMap active={active} focus={focus} />
        </div>
        <DayBook
          active={active}
          focus={focus}
          tab={tab}
          setTab={setTab}
          travel={t.to && sampleFor(t.to) ? <TransportChoices d={sampleFor(t.to)!} /> : undefined}
          footer={
            t.to ? (
              <DownloadPlan />
            ) : (
              <button className="link" onClick={() => show("planner")}>
                Choose a route for my trip
              </button>
            )
          }
        />
      </div>
    </section>
  );
}

export function TravelCompanion() {
  const { plan, trip, day, sandbox } = usePlan();
  const at = calendar(trip, plan.settings)[day].at;
  const d = sampleFor(at);
  const story = d && stories[placeId(d.id, d.sights[0])];
  return (
    <section className="scene stage companion" id="companion" tabIndex={-1}>
      <div className="spread">
        <div className="chapter">
          <h2>{story ? "Explore like someone who lives here." : "What will you discover?"}</h2>
          <p>
            {story
              ? (canPlay(story, sandbox) ? "Hear" : "Read") +
                " a story on your walk, find a lunch spot or make a new plan when the weather turns."
              : "We don’t have a local guide or recording for " +
                shortPlace(at) +
                " yet. Ask about your own plan, and collect stories from people you meet in your journal."}
          </p>
          {story ? (
            <AudioGuide story={story} key={story.title} />
          ) : (
            <button className="btn dark" onClick={() => openPlan("journal")}>
              Open travel journal
            </button>
          )}
        </div>
        <Companion open={openPlan} />
      </div>
    </section>
  );
}
