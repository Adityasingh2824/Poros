"use client";
import { useState } from "react";
import { sampleFor } from "@/lib/travel";
import { calendar } from "@/lib/itinerary";
import { stories } from "@/lib/local";
import { placeId } from "@/lib/places";
import { AudioGuide, Companion } from "../Companion";
import { DayBook, DayMap } from "../DayBook";
import { openPlan, usePlanTab } from "../planTab";
import { usePlan } from "../PlanStore";

// The signed-in day view. It opens on today during the trip and on day 1 before it.
export function TripDays() {
  const { plan, trip, day } = usePlan();
  const [active, focus] = useState("");
  const [tab, setTab] = usePlanTab("day-plan");
  const d = sampleFor(calendar(trip, plan.settings)[day].at);
  const story = d && stories[placeId(d.id, d.sights[0])];
  return (
    <div className="days-layout">
      <section id="day-plan" tabIndex={-1} aria-label="Day plan">
        <DayBook active={active} focus={focus} tab={tab} setTab={setTab} />
      </section>
      <div className="days-side">
        <DayMap active={active} focus={focus} />
        <section aria-label="Travel companion">
          <Companion open={openPlan} />
        </section>
        {story && <AudioGuide story={story} key={story.title} />}
      </div>
    </div>
  );
}
