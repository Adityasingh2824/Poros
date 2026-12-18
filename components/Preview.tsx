import { CalendarDays, Compass, Wallet } from "lucide-react";
import { days, estimate, money, ranked, sampleFor, schedule, type Traveler, type Trip } from "@/lib/travel";
import { shortPlace } from "@/lib/geo";
import { askPermission, outcomes, registry, serviceText, type Coverage, type Journey } from "@/lib/coverage";

export const usd = (minor: number) => money(minor / 100, true);

type Answers = Pick<Traveler, "transit" | "existingPermission">;
export function EntryQuestions({
  trip,
  answers,
  sandbox,
  edit,
}: {
  trip: Journey;
  answers: Answers;
  sandbox: boolean;
  edit?: (data: Partial<Answers>) => void;
}) {
  const permission = answers.existingPermission;
  return (
    <>
      {trip.stops.map((stop, i) => {
        const value = answers.transit[i] ?? "";
        return (
          <label key={i}>
            How will you connect in {shortPlace(stop)}?
            <select
              name="transit"
              {...(edit
                ? {
                    value,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                      const transit = [...answers.transit];
                      transit[i] = e.target.value;
                      edit({ transit });
                    },
                  }
                : { defaultValue: value })}
            >
              <option value="">Choose a connection</option>
              <option value="airside">Stay in the international transit area</option>
              <option value="enter">Cross the border or collect bags</option>
              <option value="unsure">I’m unsure</option>
            </select>
          </label>
        );
      })}
      {askPermission(trip, registry(sandbox)) && (
        <label>
          Do you already have permission to enter {trip.to?.name}?
          <select
            name="existingPermission"
            {...(edit
              ? {
                  value: permission,
                  onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                    edit({ existingPermission: e.target.value }),
                }
              : { defaultValue: permission })}
          >
            <option value="">Choose an answer</option>
            <option value="no">No existing visa or permission</option>
            <option value="yes">Yes, I have a visa, permit or exemption</option>
            <option value="unsure">I’m unsure</option>
          </select>
        </label>
      )}
    </>
  );
}

export function EntryResult({
  result,
  hideServices = false,
}: {
  result: Omit<Coverage, "channels">;
  hideServices?: boolean;
}) {
  const e = result.evidence;
  return (
    <div className="entry-result">
      <strong>
        {e && "Simulation · "}
        {outcomes[result.kind]}
      </strong>
      {result.actions.map((a) => (
        <p key={a}>{a}</p>
      ))}
      {!hideServices && <p>{serviceText(result.permissions)}</p>}
      {e && (
        <details>
          <summary>Fictional rule and review dates</summary>
          <p>
            {e.source} · {e.id} v{e.version} · {e.owner}
          </p>
          <p>
            Reviewed {e.reviewed} · Recheck by {e.reviewBy}
            <br />
            Applies {e.effective} to {e.through}.
          </p>
          {Object.values(result.permissionsEvidence ?? {}).map((record) => (
            <p key={record.id}>
              {record.source} v{record.version} · {record.owner} · reviewed {record.reviewed}, due {record.reviewBy}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

const ideas = {
  Food: "Browse a local market",
  Nature: "Find a walking trail",
  Culture: "Explore the old town or a museum",
  Beaches: "Plan a waterfront break",
};
function activities(t: Trip, day: number) {
  const d = sampleFor(t.to);
  if (d && day < d.sights.length) return schedule(d, t, day);
  const theme = t.themes[day % t.themes.length] ?? "Culture";
  return [
    { time: t.pace === "Easy" ? "10:30" : "09:00", name: ideas[theme] },
    { time: "13:00", name: "Try a local lunch near your stay" },
    {
      time: "15:30",
      name: t.pace === "Full" ? "Explore a second neighborhood" : "Take a break and plan your evening",
    },
  ];
}
export function DayPlan({ trip, active = false }: { trip: Trip; active?: boolean }) {
  const city = sampleFor(trip.to)?.city ?? shortPlace(trip.to!);
  const day = (i: number) => (
    <ol className="plan-clock">
      {activities(trip, i).map((a) => (
        <li key={a.time}>
          <time>{a.time}</time>
          <span>{a.name}</span>
        </li>
      ))}
    </ol>
  );
  const n = days(trip);
  return (
    <section className="preview-block">
      <h3>
        <CalendarDays aria-hidden size={19} />
        {active ? "Your daily plan" : "A sample day"} in {city}
      </h3>
      {active && <p>Day 1 · {trip.pace} pace</p>}
      {day(0)}
      {active &&
        Array.from({ length: Math.min(n, 31) - 1 }, (_, i) => (
          <details key={i}>
            <summary>Day {i + 2}</summary>
            {day(i + 1)}
          </details>
        ))}
      {active && n > 31 && <p>Showing the first 31 days.</p>}
      <small>Suggested activities only. Check availability and local conditions.</small>
    </section>
  );
}
export function Costs({ trip: t, netPass }: { trip: Trip; netPass?: number }) {
  const d = sampleFor(t.to);
  const cost = d && estimate(d, t);
  const lodging = cost && cost.rooms * cost.room * (days(t) - 1);
  const fare = cost?.flight ? cost.flight * t.people : null;
  return (
    <section className="preview-block">
      <h3>
        <Wallet aria-hidden size={19} />
        Estimated travel costs
      </h3>
      <p>
        {days(t)} {t.start ? "" : "sample "}days · {money(t.budget)} group budget
      </p>
      {netPass !== undefined && (
        <div className="pass-line">
          Budget after passes <strong>{usd(Math.round(t.budget * 100) - netPass)}</strong>
        </div>
      )}
      <div className="pass-line">
        Flights <strong>{fare ? money(fare) : "Flight estimate unavailable"}</strong>
      </div>
      <div className="pass-line">
        Lodging <strong>{lodging == null ? "Unknown" : cost?.rooms ? money(lodging) : "With a host"}</strong>
      </div>
      <div className="pass-line">
        Meals & activities <strong>{cost ? money(cost.travel - (fare ?? 0) - (lodging ?? 0)) : "Unknown"}</strong>
      </div>
      <div className="pass-line">
        Official fees <strong>Unknown</strong>
      </div>
      <div className="pass-line">
        Other providers <strong>Unknown</strong>
      </div>
      {cost && (
        <div className="pass-line subtotal">
          {cost.partial ? "Known subtotal" : "Travel estimate"}
          <strong>{money(cost.travel)}</strong>
        </div>
      )}
      <small>
        Sample USD prices. Flights and lodging are paid separately. Travel estimates exclude the pass and unknown
        fees.
      </small>
    </section>
  );
}
export function Suggestions({ trip }: { trip: Trip }) {
  const choices = ranked(trip)
    .filter(({ d }) => d.code !== trip.to?.code)
    .slice(0, 2);
  return (
    <section className="preview-block">
      <h3>
        <Compass aria-hidden size={19} />
        Other ideas for your trip
      </h3>
      {choices.map(({ d, total, partial, matches }) => (
        <div className="pass-line" key={d.id}>
          <strong>
            {d.city}
            {matches.length > 0 && " · " + matches.join(", ")}
          </strong>
          <span>
            {money(total, true)}
            {partial && " + flights"}
            {total > trip.budget && " · over budget"}
          </span>
        </div>
      ))}
      <small>
        Ranked by budget and interests. Samples include lodging and the optional pass. Check entry for each new
        route.
      </small>
    </section>
  );
}
