"use client";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import {
  BookOpen,
  CalendarClock,
  Download,
  House,
  Lock,
  MapPin,
  Pin,
  Plane,
  Plus,
  Replace,
  Trash2,
  Undo2,
  Utensils,
  Wallet,
} from "lucide-react";
import { locations, money } from "@/lib/travel";
import { shortPlace } from "@/lib/geo";
import { dayName, duration, zoneName } from "@/lib/clock";
import {
  basisOf,
  calendar,
  cleanPersonal,
  dayView,
  flightNote,
  impactText,
  itineraryText,
  options,
  phaseLabel,
  rateFor,
  stayPoint,
  sumText,
  totals,
  tripCosts,
  type Item,
  type Leg,
  type Personal,
  type Settings,
  type Stop,
} from "@/lib/itinerary";
import { catalog, currencies, localCurrency, showMoney, toMinor, toUsd, type Point } from "@/lib/places";
import { nextStop } from "@/lib/companion";
import { usePlan, type Entry } from "./PlanStore";

const isStop = (i: Item) => i.kind === "place" || i.kind === "food";
const StopIcon = ({ item, size = 20 }: { item: Item; size?: number }) => {
  const Icon = item.kind === "travel" ? Plane : item.kind === "food" ? Utensils : item.locked ? Lock : MapPin;
  return <Icon size={size} aria-hidden />;
};
const legText = (l: Leg | null) => (l ? `${l.mode}, about ${l.minutes} min` : "");

// Places the day's known points on the illustrated map, keeping their relative
// positions. The artwork isn't a street map, and the page says so.
function project(points: Point[]) {
  const lat = points.map((p) => p[0]);
  const lng = points.map((p) => p[1]);
  const [top, left] = [Math.max(...lat), Math.min(...lng)];
  const squeeze = Math.cos((top * Math.PI) / 180);
  const span = Math.max(top - Math.min(...lat), (Math.max(...lng) - left) * squeeze, 0.004);
  const out: [number, number][] = [];
  for (const p of points) {
    const inset = (extent: number) => 50 - (extent / span) * 34;
    let x = inset((Math.max(...lng) - left) * squeeze) + (((p[1] - left) * squeeze) / span) * 68;
    let y = inset(top - Math.min(...lat)) + ((top - p[0]) / span) * 68;
    // Keep markers apart so each one can be pressed.
    const [x0, y0] = [x, y];
    for (let i = 0; i < 48 && out.some(([a, b]) => Math.hypot(a - x, (b - y) * 0.75) < 13); i++) {
      const r = 9 + i * 0.9;
      x = Math.min(88, Math.max(12, x0 + r * Math.cos(i * 2.4)));
      y = Math.min(86, Math.max(14, y0 + r * Math.sin(i * 2.4)));
    }
    out.push([x, y]);
  }
  return out;
}
export function DayMap({ active, focus }: { active: string; focus: (id: string) => void }) {
  const { plan, ctx, day, start } = usePlan();
  const view = dayView(plan, ctx, day, start?.point);
  const stops = view.stops.filter((s) => s.item.point);
  const stay = stayPoint(view.day, ctx);
  if (!stops.length)
    return (
      <div className="map-page map-text">
        <h3>Day {day + 1} in order</h3>
        <p className="fine">
          {view.stops.some((s) => isStop(s.item))
            ? "These stops have no map position, so here they are in order."
            : view.day.phase !== "here"
              ? "There’s nothing to map on a travel day."
              : "There’s no map for " + shortPlace(view.day.at) + " yet. Your day still works as a list."}
        </p>
        <ol>
          {view.stops.map(({ item }) => (
            <li key={item.id}>
              <time>{item.start}</time> {item.name}
            </li>
          ))}
        </ol>
      </div>
    );
  const points = project([...stops.map((s) => s.item.point!), ...(stay ? [stay] : [])]);
  const line = (stay ? [points.at(-1)!, ...points.slice(0, -1), points.at(-1)!] : points)
    .map(([x, y]) => x.toFixed(1) + " " + y.toFixed(1))
    .join("L");
  const chosen = stops.find((s) => s.item.id === active) ?? stops[0];
  return (
    <figure className="map-page">
      <div className="map">
        <img
          src="/art/map.webp"
          loading="lazy"
          alt="Illustrated map showing where today’s stops sit relative to each other"
          width="920"
          height="920"
        />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={"M" + line} stroke="white" strokeWidth="1.6" fill="none" />
          <path d={"M" + line} stroke="#0d4267" strokeWidth=".85" strokeDasharray="1.7 1" fill="none" />
        </svg>
        {stops.map((s, i) => (
          <button
            key={s.item.id}
            aria-label={"Map stop, " + s.item.name}
            aria-pressed={chosen === s}
            onClick={() => focus(s.item.id)}
            style={{ left: points[i][0] + "%", top: points[i][1] + "%" }}
          >
            <StopIcon item={s.item} />
          </button>
        ))}
        {stay && (
          <span
            className="map-stay"
            role="img"
            aria-label="Where you’re staying, approximate"
            style={{ left: points.at(-1)![0] + "%", top: points.at(-1)![1] + "%" }}
          >
            <House size={17} aria-hidden />
          </span>
        )}
      </div>
      <figcaption aria-live="polite">
        <span>{chosen.item.start}</span> {chosen.item.name}
      </figcaption>
      <p className="fine">Approximate positions on an illustrated map, not streets.</p>
    </figure>
  );
}

function Status() {
  const { status, retry } = usePlan();
  return (
    <div role="status" className={"plan-status" + (status?.bad ? " bad" : "")}>
      {status && <p>{status.text}</p>}
      {retry && (
        <button className="link" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function DayPicker() {
  const { day, setDay, trip, plan, today } = usePlan();
  return (
    <div className="days">
      {calendar(trip, plan.settings).map((d) => (
        <button
          key={d.n}
          aria-pressed={d.n === day}
          aria-current={d.n === today ? "date" : undefined}
          onClick={() => setDay(d.n)}
        >
          Day {d.n + 1}
        </button>
      ))}
    </div>
  );
}
// The trip's day, place and clock, without inventing a zone that isn't known.
function DayHeading() {
  const { plan, ctx, day, today, now } = usePlan();
  const d = calendar(ctx.trip, plan.settings, ctx.zones)[day];
  return (
    <p className="day-heading">
      <strong>
        {d.date ? dayName(d.date) + " · " : ""}
        {phaseLabel(d)}
      </strong>
      <small>
        {day === today && now ? "Now " + now.slice(11) + " · " : ""}
        {d.zone ? d.zone.replaceAll("_", " ") + (d.date ? " (" + zoneName(d.zone, d.date) + ")" : "") : "Time zone not set"}
      </small>
    </p>
  );
}

function MoveForm({ item, done }: { item: Item; done: () => void }) {
  const { act, plan, trip, busy } = usePlan();
  const [approve, setApprove] = useState(false);
  const here = calendar(trip, plan.settings).filter((d) => d.phase === "here");
  return (
    <form
      className="plan-form inline"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const r = await act({
          type: "time",
          item: item.id,
          day: Number(f.get("day")),
          start: String(f.get("start")),
          approve: approve || undefined,
        });
        if (r.ok) done();
      }}
    >
      <label>
        Day
        <select name="day" defaultValue={item.day}>
          {here.map((d) => (
            <option key={d.n} value={d.n}>
              Day {d.n + 1}
            </option>
          ))}
        </select>
      </label>
      <label>
        Start time
        <input name="start" type="time" required defaultValue={item.start} />
      </label>
      {item.locked && <Approve on={approve} set={setApprove} />}
      <button className="btn dark small" disabled={busy || (item.locked && !approve)}>
        Save new time
      </button>
    </form>
  );
}
const Approve = ({ on, set }: { on: boolean; set: (v: boolean) => void }) => (
  <label className="check">
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
    <span>I approve changing this fixed booking in my plan. The booking itself won’t change.</span>
  </label>
);
function StopPanel({ stop }: { stop: Stop }) {
  const { act, plan, ctx, busy } = usePlan();
  const [mode, setMode] = useState<"" | "swap" | "move" | "remove">("");
  const [approve, setApprove] = useState(false);
  const { item, place, notes, warnings } = stop;
  if (item.kind === "travel") return <p className="stop-panel fine">Change flight times under Flights &amp; stay.</p>;
  const rate = rateFor(plan, ctx.trip, ctx.sandbox);
  const usd = item.cost && toUsd(item.cost, rate);
  const found = mode === "swap" ? options(plan, item, ctx) : [];
  const toggle = (m: typeof mode) => setMode(mode === m ? "" : m);
  return (
    <div className="stop-panel">
      {warnings.map((w) => (
        <p key={w} className="warning">
          {w}. {place ? "Swap it or choose another time." : "Choose another time."}
        </p>
      ))}
      {isStop(item) && (
        <p className="fine">
          {duration(item.minutes)}
          {item.cost
            ? " · " +
              showMoney(item.cost) +
              " per person" +
              (item.cost.currency === "USD"
                ? ""
                : usd !== null && rate
                  ? ` (about ${showMoney({ amount: usd, currency: "USD" })}, ${rate.by === "you" ? "your" : "simulated"} rate)`
                  : " (no exchange rate)")
            : " · price unknown"}
          . {notes.join(" ")}
          {item.locked && " Fixed booking. It stays at this time unless you approve a change."}
        </p>
      )}
      {item.kind === "open" && <p className="fine">Nothing is booked or suggested here. Choose a place or leave it open.</p>}
      <div className="stop-actions">
        {!item.locked && (
          <button className="link" aria-expanded={mode === "swap"} disabled={busy || item.pinned} onClick={() => toggle("swap")}>
            <Replace size={16} /> {item.kind === "open" ? "Find a place" : "Swap"}
          </button>
        )}
        {isStop(item) && !item.locked && (
          <button className="link" disabled={busy} onClick={() => act({ type: "pin", item: item.id, on: !item.pinned })}>
            <Pin size={16} /> {item.pinned ? "Unpin" : "Pin"}
          </button>
        )}
        <button className="link" aria-expanded={mode === "move"} disabled={busy} onClick={() => toggle("move")}>
          <CalendarClock size={16} /> Change time
        </button>
        <button
          className="link"
          disabled={busy}
          aria-expanded={item.locked ? mode === "remove" : undefined}
          onClick={() => (item.locked ? toggle("remove") : act({ type: "remove", item: item.id }))}
        >
          <Trash2 size={16} /> Remove
        </button>
      </div>
      {mode === "swap" && (
        <div className="swap-options">
          {found.map(({ place: p, change }) => (
            <button
              key={p.id}
              disabled={busy}
              onClick={async () => {
                if ((await act({ type: "swap", item: item.id, place: p.id })).ok) setMode("");
              }}
            >
              <span>
                {p.name}
                <small>{impactText(change)}</small>
              </span>
              <strong>{showMoney(p.cost)}</strong>
            </button>
          ))}
          {!found.length && (
            <p className="fine">
              {catalog(calendar(ctx.trip, plan.settings)[item.day].at, ctx.sandbox).length
                ? "Nothing else in the list is open and fits this time."
                : "There are no checked places for this city yet. Add one you know below."}
            </p>
          )}
        </div>
      )}
      {mode === "move" && <MoveForm item={item} done={() => setMode("")} />}
      {mode === "remove" && (
        <div className="plan-form inline">
          <Approve on={approve} set={setApprove} />
          <button
            className="btn dark small"
            disabled={busy || !approve}
            onClick={() => act({ type: "remove", item: item.id, approve: true })}
          >
            Remove from plan
          </button>
        </div>
      )}
    </div>
  );
}

function AddStop() {
  const { act, plan, ctx, day, busy, trip } = usePlan();
  const d = calendar(trip, plan.settings)[day];
  const pool = catalog(d.at, ctx.sandbox);
  const currency = localCurrency(d.at.code);
  const planned = new Set(plan.items.map((i) => i.place));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const price = String(f.get("price") ?? "").trim();
    const r = await act({
      type: "own",
      day,
      name: String(f.get("name")),
      start: String(f.get("start")),
      minutes: Number(f.get("minutes")),
      cost: price ? { amount: toMinor(Number(price), String(f.get("currency"))), currency: String(f.get("currency")) } : null,
      near: String(f.get("near") ?? ""),
      fixed: f.get("fixed") === "on",
    });
    if (r.ok) form.reset();
  }
  if (d.phase !== "here") return null;
  return (
    <details className="plan-add" id="add-stop">
      <summary>
        <Plus size={16} aria-hidden /> Add a stop or booking
      </summary>
      {pool.length > 0 && (
        <form
          className="plan-form inline"
          onSubmit={(e) => {
            e.preventDefault();
            act({ type: "add", day, place: String(new FormData(e.currentTarget).get("place")) });
          }}
        >
          <label>
            From our {pool[0].state === "simulated" ? "test" : "sample"} list
            <select name="place">
              {pool
                .filter((p) => !planned.has(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {showMoney(p.cost)}
                  </option>
                ))}
            </select>
          </label>
          <button className="btn secondary small" disabled={busy}>
            Add to day {day + 1}
          </button>
        </form>
      )}
      <form className="plan-form" onSubmit={submit}>
        <label className="full">
          Name of your own stop
          <input name="name" required maxLength={100} autoComplete="off" />
        </label>
        <label>
          Starts
          <input name="start" type="time" required defaultValue="10:00" />
        </label>
        <label>
          Lasts (minutes)
          <input name="minutes" type="number" required min={15} max={720} step={5} defaultValue={60} />
        </label>
        <label>
          Price per person (optional)
          <input name="price" type="number" min={0} max={100000} step="any" inputMode="decimal" />
        </label>
        <label>
          Currency
          <select name="currency" defaultValue="USD">
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
                {c === currency && c !== "USD" ? " (local)" : ""}
              </option>
            ))}
          </select>
        </label>
        {pool.length > 0 && (
          <label className="full">
            Closest listed place, for the map (optional)
            <select name="near" defaultValue="">
              <option value="">Not sure</option>
              {pool.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="check full">
          <input type="checkbox" name="fixed" />
          <span>This is a fixed ticket or booking. Keep it in place.</span>
        </label>
        <p className="fine full">Everyone on this trip can see stops, and they appear in the download. Keep booking codes in your journal.</p>
        <button className="btn dark small" disabled={busy}>
          Add my stop
        </button>
      </form>
    </details>
  );
}

export function Changes({ limit = 3 }: { limit?: number }) {
  const { plan, act, busy } = usePlan();
  const list = plan.changes.filter((c) => !c.undone).slice(0, limit);
  if (!list.length) return null;
  return (
    <section className="plan-changes" aria-label="Recent changes">
      <h4>Recent changes</h4>
      <ul>
        {list.map((c) => (
          <li key={c.id}>
            <span>{c.text}</span>
            <button className="link" disabled={busy} onClick={() => act({ type: "undo", change: c.id })}>
              <Undo2 size={15} /> {c.id.startsWith("rain-") ? "Undo changes" : "Undo"}<span className="sr-only"> {c.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DayPanel({ active, focus, full }: { active: string; focus: (id: string) => void; full: () => void }) {
  const { plan, ctx, day, act, busy, trip, today, now, start } = usePlan();
  const view = dayView(plan, ctx, day, start?.point);
  const next = day === today ? nextStop(view, now) : null;
  const first = view.stops.find((s) => isStop(s.item));
  const stale = plan.rev > 0 && plan.basis !== basisOf(trip);
  const morning = view.stops.find((s) => s.item.kind === "place" && !s.item.locked && !s.item.pinned && s.place);
  return (
    <>
      <DayHeading />
      {next && (
        <section className="next-stop" aria-label="Next activity">
          <p>Next</p>
          <h3>{next.item.name}</h3>
          <p>
            {next.item.start}
            {next.leg && " · " + legText(next.leg)}
            {view.leaveBy && next === view.stops[0] && " · Leave by " + view.leaveBy}
          </p>
        </section>
      )}
      {day === today && !next && <p className="fine">Nothing else is planned for today.</p>}
      {stale && (
        <p className="plan-note">
          Your dates, pace or interests changed since this plan was made.{" "}
          <button className="link" disabled={busy} onClick={() => act({ type: "rebuild" })}>
            Rebuild flexible stops
          </button>
        </p>
      )}
      {view.day.phase !== "here" && (
        <p className="plan-note">
          {view.day.phase === "home"
            ? "You’re on your way home. Nothing is planned."
            : "You’re on your way. Plans start when you land, using the local date there."}
        </p>
      )}
      {view.leaveBy && !next && first && (
        <p className="fine">
          Leave {start?.label ?? "where you’re staying"} by {view.leaveBy} for {view.stops[0].item.name}. {legText(view.stops[0].leg)}.
        </p>
      )}
      <div className="stops">
        {view.stops.map((s) => (
          <div key={s.item.id}>
            <button aria-pressed={active === s.item.id} aria-expanded={active === s.item.id} onClick={() => focus(active === s.item.id ? "" : s.item.id)}>
              <time>{s.item.start}</time>
              <span>
                {s.item.name}
                <small>
                  {[
                    legText(s.leg),
                    s.item.locked && isStop(s.item) ? "Fixed booking" : "",
                    s.item.pinned ? "Pinned" : "",
                    s.warnings.length ? "Needs attention" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <strong>{isStop(s.item) ? (s.item.cost ? showMoney(s.item.cost) : "Price?") : ""}</strong>
            </button>
            {active === s.item.id && <StopPanel key={plan.rev} stop={s} />}
          </div>
        ))}
        {!view.stops.length && view.day.phase === "here" && <p className="fine">This day is empty. Add a stop below.</p>}
      </div>
      {view.home && (
        <p className="fine">
          Back to {ctx.personal.stay?.label || (ctx.personal.stay?.kind === "host" ? "your host" : "your hotel")}: {legText(view.home).toLowerCase()}.
        </p>
      )}
      {morning && (
        <button
          className="link swap"
          disabled={busy}
          onClick={() => {
            const pick = options(plan, morning.item, ctx)[0];
            if (pick) act({ type: "swap", item: morning.item.id, place: pick.place.id });
            else focus(morning.item.id);
          }}
        >
          <Replace size={17} />
          Swap first activity
        </button>
      )}
      {(view.sum.usd > 0 || view.sum.unknown > 0 || Object.keys(view.sum.other).length > 0) && (
        <p className="fine">
          Planned stops and travel between them: <strong>{sumText(view.sum)}</strong> per person
          {view.sum.unknown > 0 && ", plus " + view.sum.unknown + " without a price"}. Times and routes are estimates. Travel
          to and from where you’re staying is extra.
        </p>
      )}
      <AddStop />
      <Changes />
      <button className="link" onClick={full}>
        View full trip
      </button>
    </>
  );
}

function FullTrip({ open }: { open: (n: number) => void }) {
  const { plan, ctx, trip, sandbox } = usePlan();
  const sum = totals(plan, ctx);
  const cost = tripCosts(trip, sandbox);
  const rate = rateFor(plan, trip, sandbox);
  const group = (sum.usd * trip.people) / 100;
  return (
    <div className="full-trip">
      {calendar(trip, plan.settings, ctx.zones).map((d) => {
        const view = dayView(plan, ctx, d.n);
        return (
          <section key={d.n}>
            <button onClick={() => open(d.n)}>
              <strong>Day {d.n + 1}</strong>
              <span>
                {d.date ? dayName(d.date) + " · " : ""}
                {phaseLabel(d)}
              </span>
            </button>
            <ul>
              {view.stops.map(({ item, warnings }) => (
                <li key={item.id}>
                  <time>{item.start}</time>
                  <span>
                    {item.name}
                    {warnings.length > 0 && <em> · {warnings[0]}</em>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <dl className="plan-money">
        <div>
          <dt>Planned stops and travel between them{trip.people > 1 ? ", group of " + trip.people : ""}</dt>
          <dd>{sumText(sum, trip.people)}</dd>
        </div>
        {sum.unknown > 0 && (
          <div>
            <dt>Stops without a price</dt>
            <dd>{sum.unknown}</dd>
          </div>
        )}
        {cost ? (
          <div>
            <dt>{cost.partial ? "Trip estimate without flights" : "Trip estimate"}, with pass</dt>
            <dd>{money(cost.total, true)}</dd>
          </div>
        ) : (
          <div>
            <dt>Flights, lodging and other meals</dt>
            <dd>Unavailable</dd>
          </div>
        )}
        <div>
          <dt>{(cost?.total ?? group) > trip.budget ? "Over your group budget" : "Left in your group budget"}</dt>
          <dd>{money(Math.abs(trip.budget - (cost?.total ?? group)), true)}</dd>
        </div>
      </dl>
      <p className="fine">
        {cost
          ? "The trip estimate uses sample prices and a daily allowance that covers the starter plan. Your changes move it by exactly their cost. "
          : "Only planned stops count against the budget here. "}
        {rate && `${rate.perUsd} ${rate.currency} per USD, ${rate.by === "you" ? "your rate" : "simulated rate"}, ${rate.on}.`}
      </p>
    </div>
  );
}

function ZoneSelect({ value, set, label }: { value: string; set: (v: string) => void; label: string }) {
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Choose a time zone</option>
        {value && !zones.includes(value) && <option>{value}</option>}
        {zones.map((z) => (
          <option key={z} value={z}>
            {z.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    </label>
  );
}
function StayForm() {
  const { ctx, setPersonal, saved, busy, trip } = usePlan();
  const p = ctx.personal;
  const pool = catalog(trip.to, ctx.sandbox);
  return (
    <form
      className="plan-form"
      id="your-stay"
      key={JSON.stringify(p)}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setPersonal(
          cleanPersonal({
            stay: { kind: f.get("kind"), label: f.get("label"), address: f.get("address"), near: f.get("near") ?? "" },
            stepFree: f.get("stepFree") === "on",
            shortWalks: f.get("shortWalks") === "on",
            vegetarian: f.get("vegetarian") === "on",
          } as Personal),
        );
      }}
    >
      <h4 className="full">
        <Lock size={17} aria-hidden /> Your stay and needs
      </h4>
      <p className="fine full">
        {saved ? "Only you can see this. It’s never shared with your group or in downloads." : "Kept in this tab only, until you close or reload it. Never in the download."}
      </p>
      <label>
        Staying at
        <select name="kind" defaultValue={p.stay?.kind ?? "hotel"}>
          <option value="hotel">A hotel or rental</option>
          <option value="host">With a host</option>
        </select>
      </label>
      <label>
        Name
        <input name="label" maxLength={80} autoComplete="off" defaultValue={p.stay?.label} placeholder="Aunt Mei’s home" />
      </label>
      <label className="full">
        Address
        <input name="address" maxLength={180} autoComplete="off" defaultValue={p.stay?.address} />
      </label>
      {pool.length > 0 ? (
        <label className="full">
          Closest listed place, for travel times
          <select name="near" defaultValue={p.stay?.near ?? ""}>
            <option value="">Not sure</option>
            {pool.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="fine full">We can’t place addresses in {shortPlace(trip.to!)} on a map yet, so travel times from here aren’t available.</p>
      )}
      <label className="check full">
        <input type="checkbox" name="stepFree" defaultChecked={p.stepFree} /> <span>I need step-free places</span>
      </label>
      <label className="check full">
        <input type="checkbox" name="shortWalks" defaultChecked={p.shortWalks} /> <span>Keep walks short</span>
      </label>
      <label className="check full">
        <input type="checkbox" name="vegetarian" defaultChecked={p.vegetarian} /> <span>I eat vegetarian</span>
      </label>
      <button className="btn dark small" disabled={busy}>
        Save my stay and needs
      </button>
    </form>
  );
}
function TripDetails() {
  const { trip, plan, ctx, act, busy } = usePlan();
  const s = plan.settings;
  const places = [trip.from, ...trip.stops, trip.to];
  const [zones, setZones] = useState<string[]>(s.zones);
  const [stopDays, setStopDays] = useState(s.stopDays);
  const [flights, setFlights] = useState({
    out: s.out?.depart ?? "",
    in: s.out?.arrive ?? "",
    back: s.back?.depart ?? "",
    home: s.back?.arrive ?? "",
  });
  const local = localCurrency(trip.to!.code);
  const [rate, setRate] = useState(s.rate ? String(s.rate.perUsd) : "");
  // Suggested zones fill the blanks. The traveler can change any of them.
  const zone = (i: number) => zones[i] || ctx.zones?.[i] || "";
  const complete = (a: string, b: string) => (a && b ? { depart: a.slice(0, 16), arrive: b.slice(0, 16) } : null);
  const first = stopDays.findIndex((n) => n > 0);
  const last = places.length - 1;
  const landing = first < 0 ? last : first + 1;
  const out = complete(flights.out, flights.in);
  const back = complete(flights.back, flights.home);
  const note = (f: typeof out, a: number, b: number) => {
    if (!f || !zone(a) || !zone(b)) return null;
    const text = flightNote(f, zone(a), zone(b));
    return <p className="fine full">{text.startsWith("-") ? "Check these times. The arrival is before the departure." : text}</p>;
  };
  const half = (out: string, back: string) => !!out !== !!back;
  const field = (key: keyof typeof flights, label: string) => (
    <label>
      {label}
      <input
        type="datetime-local"
        value={flights[key]}
        min={trip.start + "T00:00"}
        onChange={(e) => setFlights({ ...flights, [key]: e.target.value })}
      />
    </label>
  );
  const bad = half(flights.out, flights.in) || half(flights.back, flights.home);
  if (!trip.from) return <p className="fine">Choose where you’re leaving from to add flight times.</p>;
  return (
    <form
      className="plan-form"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(rate);
        const same = s.rate && s.rate.perUsd === n;
        const settings: Settings = {
          zones: places.map((_, i) => zone(i)),
          stopDays,
          out,
          back,
          rate: n > 0 && local !== "USD" ? { currency: local, perUsd: n, on: same ? s.rate!.on : new Date().toISOString().slice(0, 10), by: "you" } : null,
        };
        act({ type: "setup", settings });
      }}
    >
      <h4 className="full">
        <Plane size={17} aria-hidden /> Times and stops
      </h4>
      <p className="fine full">Shared with your group. Pinned stops and bookings stay in place when you change these.</p>
      {trip.stops.map((p, i) => (
        <label key={i} className="full">
          Days to spend in {shortPlace(p)}
          <input
            type="number"
            min={0}
            max={30}
            value={stopDays[i]}
            onChange={(e) => setStopDays(stopDays.map((n, k) => (k === i ? Math.max(0, Math.trunc(Number(e.target.value))) : n)))}
          />
          <small>0 means you only connect there.</small>
        </label>
      ))}
      {places.map((p, i) => (
        <ZoneSelect key={i} label={"Time zone in " + shortPlace(p!)} value={zone(i)} set={(v) => setZones(places.map((_, k) => (k === i ? v : zone(k))))} />
      ))}
      {trip.start ? (
        <>
          {field("out", "Leave " + shortPlace(trip.from) + ", local time")}
          {field("in", "Arrive in " + shortPlace(places[landing]!) + ", local time")}
          {note(out, 0, landing)}
          {field("back", "Leave " + shortPlace(trip.to!) + ", local time")}
          {field("home", "Arrive in " + shortPlace(trip.from) + ", local time")}
          {note(back, last, 0)}
          {bad && <p className="warning full">Add both the departure and the arrival time.</p>}
        </>
      ) : (
        <p className="fine full">Choose trip dates to add flight times.</p>
      )}
      {local !== "USD" && (
        <label className="full">
          Exchange rate, {local} for 1 USD (optional)
          <input type="number" min={0} step="any" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          <small>There’s no live rate. Without one, {local} prices stay separate from your USD budget.</small>
        </label>
      )}
      <button className="btn dark small" disabled={busy || bad}>
        Save times and stops
      </button>
    </form>
  );
}

function Journal() {
  const { day, journal, setEntry, trip, plan, saved, sandbox, keeping } = usePlan();
  const entry: Entry = journal[day] ?? { note: "", spent: null };
  const d = calendar(trip, plan.settings)[day];
  const local = localCurrency(d.at.code);
  const choices = saved ? [...new Set(["USD", local, ...(entry.spent ? [entry.spent.currency] : [])])] : ["USD"];
  const [currency, setCurrency] = useState(entry.spent?.currency ?? "USD");
  useEffect(() => setCurrency(journal[day]?.spent?.currency ?? "USD"), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const rate = rateFor(plan, trip, sandbox);
  let usd = 0;
  const other: Record<string, number> = {};
  for (const { spent } of Object.values(journal)) {
    if (!spent) continue;
    const a = toUsd(spent, rate);
    if (a === null) other[spent.currency] = (other[spent.currency] ?? 0) + spent.amount;
    else usd += a;
  }
  const total = usd / 100;
  const shown = entry.spent ? entry.spent.amount / (toMinor(1, entry.spent.currency) || 1) : "";
  const spend = (value: string, c: string) =>
    setEntry(day, { ...entry, spent: value === "" ? null : { amount: toMinor(Math.max(0, Number(value) || 0), c), currency: c } });
  return (
    <div className="journal">
      <label>
        <BookOpen size={18} aria-hidden />
        Notes for day {day + 1}
        <textarea
          key={day}
          value={entry.note}
          maxLength={1800}
          placeholder="A place to return to, a dish to remember…"
          onChange={(e) => setEntry(day, { ...entry, note: e.target.value })}
        />
      </label>
      <div className="spend">
        <label>
          <Wallet size={18} aria-hidden />
          {saved ? "What you spent today" : "Group spending today (USD)"}
          <input type="number" min={0} step="any" value={shown} onChange={(e) => spend(e.target.value, currency)} />
        </label>
        {choices.length > 1 && (
          <label>
            Currency
            <select
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                if (entry.spent) spend(String(shown), e.target.value);
              }}
            >
              {choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p>
        {money(total, true)} spent
        {Object.entries(other).map(([c, amount]) => " + " + showMoney({ amount, currency: c }))}, {money(Math.abs(trip.budget - total), true)}{" "}
        {total > trip.budget ? "over" : "left in"} the group budget.
      </p>
      <p className="fine">
        {saved ? "Saved to your account. Only you can see it." : keeping ? "Saved on this device." : "Changes last for this visit."} Notes and
        spending stay out of the group download.
      </p>
    </div>
  );
}

export function PlanDownload() {
  const { trip, sandbox } = usePlan();
  return (
    <a
      className="download"
      download={"Poros-" + trip.to!.code + ".txt"}
      href={"data:text/plain;charset=utf-8," + encodeURIComponent(itineraryText(trip, sandbox))}
    >
      <Download size={16} />
      Download group itinerary
    </a>
  );
}

const tabs = ["day", "full", "travel", "journal"] as const;
export type Tab = (typeof tabs)[number];
export function DayBook({
  active,
  focus,
  tab,
  setTab,
  travel,
  footer,
}: {
  active: string;
  focus: (id: string) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  travel?: ReactNode;
  footer?: ReactNode;
}) {
  const { day, today, setDay, plan } = usePlan();
  const panel = useId();
  const label = { day: day === today ? "Today" : "Day plan", full: "Full trip", travel: "Flights & stay", journal: "Journal" };
  return (
    <div className="daybook">
      <div className="views">
        {tabs.map((v) => (
          <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} aria-controls={panel}>
            {label[v]}
          </button>
        ))}
      </div>
      <div id={panel}>
        {(tab === "day" || tab === "journal") && <DayPicker />}
        <Status />
        {tab === "day" && <DayPanel active={active} focus={focus} full={() => setTab("full")} />}
        {tab === "full" && (
          <FullTrip
            open={(n) => {
              setDay(n);
              focus("");
              setTab("day");
            }}
          />
        )}
        {tab === "travel" && (
          <>
            {travel}
            <StayForm />
            <TripDetails key={JSON.stringify(plan.settings)} />
          </>
        )}
        {tab === "journal" && <Journal />}
      </div>
      {footer ?? <PlanDownload />}
    </div>
  );
}
