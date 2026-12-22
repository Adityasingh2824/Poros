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
import { inboxAction } from "@/app/inbox/actions";

// The signed-in day view. It opens on today during the trip and on day 1 before it.
export function TripDays({id}:{id:string}) {
  const { plan, trip, day, sandbox, busy } = usePlan();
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
        {sandbox && <form action={inboxAction} className="acct-card">
          <h2>Test a rain alert</h2>
          <p>Simulate morning rain on day {day+1}. The worker checks for a flexible outdoor stop and a free afternoon slot. Fixed stops stay in place.</p>
          {!plan.rev && <p className="acct-fine">Save a day plan edit first.</p>}
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={plan.rev} />
          <input type="hidden" name="day" value={day} />
          <button className="btn small secondary" name="action" value="rain" disabled={!plan.rev || busy}>Simulate rain</button>
        </form>}
      </div>
    </div>
  );
}
