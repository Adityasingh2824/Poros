import { locationLabel, shortPlace, type Location } from "./geo.ts";
import { days, estimate, locations, money, pricing, sampleFor, travelDates, type Theme, type Trip } from "./travel.ts";
import {
  catalog,
  currencies,
  findPlace,
  recordNote,
  showMoney,
  testRate,
  toUsd,
  type Money,
  type Place,
  type Point,
  type Rate,
} from "./places.ts";
import { addDays, clock, dayName, daysBetween, duration, instant, minutesOf, validZone, weekday } from "./clock.ts";

// The shared day plan. The free planner and the signed-in trip both run this
// code, so a change gives the same times, costs and download in each place.
// Nothing private belongs in here: stays, needs, notes and spending live apart.
export type Frame = Pick<Trip, "from" | "to" | "stops" | "start" | "end" | "pace" | "themes" | "people">;
export type Item = {
  id: string;
  day: number;
  kind: "place" | "food" | "open" | "travel";
  name: string;
  place?: string;
  start: string;
  minutes: number;
  cost: Money | null; // per person
  point: Point | null;
  pinned: boolean; // the traveler asked to keep it in place
  locked: boolean; // a fixed booking or flight
  source: "sample" | "simulated" | "you" | "open";
};
export type Flight = { depart: string; arrive: string };
export type Settings = {
  zones: string[]; // one per place on the route, "" until known
  stopDays: number[]; // days spent at each stop, 0 for a connection
  out: Flight | null;
  back: Flight | null;
  rate: Rate | null;
};
export type Change = {
  id: string;
  at: string;
  text: string;
  before: Item[];
  after: Item[];
  settings?: { before: Settings; after: Settings };
  undone?: boolean;
};
export type Itinerary = {
  rev: number;
  basis: string;
  settings: Settings;
  items: Item[];
  changes: Change[];
  ops: string[];
};
export type Stay = { kind: "host" | "hotel"; label: string; address: string; near: string };
export type Personal = { stay: Stay | null; stepFree: boolean; shortWalks: boolean; vegetarian: boolean };
export const noNeeds: Personal = { stay: null, stepFree: false, shortWalks: false, vegetarian: false };
export type Ctx = { trip: Frame; sandbox: boolean; personal: Personal; zones?: string[]; now?: string };

export type Edit =
  | { type: "add"; day: number; place: string; start?: string }
  | { type: "own"; day: number; name: string; start: string; minutes: number; cost: Money | null; near?: string; fixed: boolean }
  | { type: "swap"; item: string; place: string }
  | { type: "time"; item: string; day: number; start: string; approve?: boolean }
  | { type: "remove"; item: string; approve?: boolean }
  | { type: "pin"; item: string; on: boolean }
  | { type: "undo"; change: string }
  | { type: "setup"; settings: Settings }
  | { type: "rebuild" };
export type Op = Edit & { id: string };
export type Outcome = { plan: Itinerary; text: string; repeat?: boolean } | { error: string; approve?: boolean };

export const maxDays = 31;
const dayEnd = 22 * 60;
const buffer = 10;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const endOf = (i: Item) => minutesOf(i.start) + i.minutes;

// ---------------------------------------------------------------- Calendar
export type Day = { n: number; date: string | null; at: Location; zone: string; phase: "here" | "transit" | "home" };
export function emptySettings(trip: Frame): Settings {
  return {
    zones: locations(trip as Trip).map(() => ""),
    stopDays: trip.stops.map(() => 0),
    out: null,
    back: null,
    rate: null,
  };
}
export function calendar(trip: Frame, settings: Settings, zones?: string[]): Day[] {
  if (!trip.to) return [];
  const total = Math.min(days(trip as Trip), maxDays);
  const arrive = trip.start && settings.out ? daysBetween(trip.start, settings.out.arrive.slice(0, 10)) : 0;
  const leave = trip.start && settings.back ? daysBetween(trip.start, settings.back.depart.slice(0, 10)) : total - 1;
  const order: number[] = [];
  settings.stopDays.forEach((n, i) => order.push(...Array<number>(n).fill(i + 1)));
  const last = trip.stops.length + 1;
  const places = [trip.from, ...trip.stops, trip.to];
  return Array.from({ length: total }, (_, n) => {
    const index = order[Math.max(0, n - arrive)] ?? last;
    return {
      n,
      date: trip.start && trip.end ? addDays(trip.start, n) : null,
      at: places[index]!,
      zone: settings.zones[index] || zones?.[index] || "",
      phase: n < arrive ? "transit" : n > leave ? "home" : "here",
    };
  });
}
export function flightNote(f: Flight, from: string, to: string) {
  const a = instant(f.depart, from);
  const b = instant(f.arrive, to);
  const offset = (t: number, local: string) => (Date.parse(local + ":00Z") - t) / 3600000;
  const shift = daysBetween(f.depart.slice(0, 10), f.arrive.slice(0, 10));
  const line = Math.abs(offset(a, f.depart) - offset(b, f.arrive)) > 12;
  const landing =
    f.arrive < f.depart
      ? "You land at an earlier local time than you left."
      : shift === 0
        ? "You land on the same date."
        : "You land " + shift + (shift === 1 ? " day" : " days") + " later on the calendar.";
  return (
    duration((b - a) / 60000) +
    " of travel. " +
    landing +
    (line ? " This route crosses the international date line." : "")
  );
}
function checkSettings(s: Settings, trip: Frame): string {
  const last = trip.stops.length + 1;
  if (s.zones.length !== last + 1 || s.stopDays.length !== trip.stops.length)
    return "The route changed. Reopen trip details.";
  if (s.zones.some((z) => z && !validZone(z))) return "Choose a time zone from the list.";
  if (s.stopDays.reduce((a, b) => a + b, 0) >= days(trip as Trip) && s.stopDays.some(Boolean))
    return "Leave at least one day for " + shortPlace(trip.to!) + ".";
  if (!s.out && !s.back) return "";
  if (!(trip.start && trip.end)) return "Choose trip dates before adding flight times.";
  if (!s.zones[0] || !s.zones[last]) return "Choose a time zone for both ends of the flight.";
  const first = s.stopDays.findIndex((d) => d > 0);
  const arriveZone = s.zones[first < 0 ? last : first + 1];
  if (s.out && !arriveZone) return "Choose a time zone for your first stop.";
  for (const [f, a, b] of [
    [s.out, s.zones[0], arriveZone],
    [s.back, s.zones[last], s.zones[0]],
  ] as const) {
    if (!f) continue;
    const hours = (instant(f.arrive, b) - instant(f.depart, a)) / 3600000;
    if (!(hours > 0 && hours <= 72))
      return "Check the flight times. Arrival must be after departure, using the local time in each place.";
  }
  if (s.out && (s.out.depart.slice(0, 10) < trip.start || s.out.arrive.slice(0, 10) > trip.end))
    return "The outbound flight must fall within your trip dates.";
  if (
    s.back &&
    (s.back.depart.slice(0, 10) > trip.end || s.back.depart.slice(0, 10) < (s.out?.arrive.slice(0, 10) ?? trip.start))
  )
    return "The return flight must leave after you arrive and within your trip dates.";
  return "";
}

// --------------------------------------------------------- Travel and hours
export type Leg = { minutes: number; km: number; mode: "Walk" | "Local transport"; fare: Money | null };
// Straight-line distance with a detour allowance. There is no live routing.
export function leg(a: Point | null, b: Point | null, shortWalks = false): Leg | null {
  if (!a || !b) return null;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3;
  if (km > 80) return null;
  const walk = km <= (shortWalks ? 0.6 : 1.6);
  const raw = walk ? (km / 4.5) * 60 : 10 + (km / 20) * 60;
  return {
    minutes: Math.max(5, Math.ceil(raw / 5) * 5),
    km: Math.round(km * 10) / 10,
    mode: walk ? "Walk" : "Local transport",
    fare: walk ? null : { amount: 300, currency: "USD" },
  };
}
const gap = (a: Item, b: Item, short: boolean) => {
  const l = leg(a.point, b.point, short);
  return l ? l.minutes + buffer : a.kind === "open" || b.kind === "open" ? 15 : 30;
};
// "" when open or unknown, otherwise why the place can't be visited then.
export function closedReason(p: Place | undefined, date: string | null, start: number, minutes: number) {
  if (!p?.hours || !date) return "";
  const h = p.hours[weekday(date)];
  if (!h || p.closed.includes(date)) return "Closed on " + dayName(date);
  if (start < minutesOf(h[0]) || start + minutes > minutesOf(h[1]))
    return "Open " + h[0] + "–" + h[1] + " on " + dayName(date);
  return "";
}
function fits(item: Item, start: number, others: Item[], day: Day, ctx: Ctx) {
  const short = ctx.personal.shortWalks;
  return (
    start + item.minutes <= dayEnd &&
    !closedReason(findPlace(day.at, ctx.sandbox, item.place), day.date, start, item.minutes) &&
    others.every(
      (o) => start + item.minutes + gap(item, o, short) <= minutesOf(o.start) || endOf(o) + gap(o, item, short) <= start,
    )
  );
}
function firstFit(item: Item, from: number, others: Item[], day: Day, ctx: Ctx) {
  for (let s = from; s + item.minutes <= dayEnd; s = s % 15 ? Math.ceil(s / 15) * 15 : s + 15)
    if (fits(item, s, others, day, ctx)) return s;
  return null;
}
// Fixed and pinned stops never move. Flexible ones keep their time when they
// can, or take the next time that fits after it.
function settle(items: Item[], day: Day, ctx: Ctx, first?: string) {
  const anchored = (i: Item) => i.locked || i.pinned;
  const placed = items.filter(anchored);
  const dropped: Item[] = [];
  const flexible = items
    .filter((i) => !anchored(i))
    .sort((a, b) => Number(b.id === first) - Number(a.id === first) || a.start.localeCompare(b.start));
  for (const f of flexible) {
    const s = firstFit(f, minutesOf(f.start), placed, day, ctx);
    if (s === null) dropped.push(f);
    else placed.push(s === minutesOf(f.start) ? f : { ...f, start: clock(s) });
  }
  return { items: placed, dropped };
}

// ------------------------------------------------------------ Building days
const ideas: Record<Theme, string> = {
  Food: "Time to explore a local market",
  Nature: "Time for a walk or a park",
  Culture: "Time for the old town or a museum",
  Beaches: "Time by the water",
};
const lunch = "Time for lunch";
const rhythm: Record<Trip["pace"], ["stop" | "meal", number][]> = {
  Easy: [["stop", 630], ["meal", 780], ["stop", 930]],
  Balanced: [["stop", 570], ["meal", 750], ["stop", 870]],
  Full: [["stop", 510], ["meal", 720], ["stop", 840], ["stop", 1020]],
};
const fromPlace = (p: Place, id: string, day: number, start: number): Item => ({
  id,
  day,
  kind: p.kind === "food" ? "food" : "place",
  name: p.name,
  place: p.id,
  start: clock(start),
  minutes: p.minutes,
  cost: p.cost,
  point: p.point,
  pinned: false,
  locked: false,
  source: p.state,
});
function flights(s: Settings, trip: Frame): Item[] {
  const fixed = (id: string, name: string, at: string, from: number, minutes: number): Item => {
    const start = Math.max(0, from);
    return {
      id,
      day: daysBetween(trip.start, at.slice(0, 10)),
      kind: "travel",
      name,
      start: clock(start),
      minutes: Math.min(minutes, 1439 - start),
      cost: null,
      point: null,
      pinned: false,
      locked: true,
      source: "you",
    };
  };
  const first = s.stopDays.findIndex((d) => d > 0);
  const landing = first < 0 ? trip.to! : trip.stops[first];
  const t = (v: string) => minutesOf(v.slice(11));
  const items: Item[] = [];
  if (s.out)
    items.push(
      fixed("out", `Be at departures. You leave ${shortPlace(trip.from!)} at ${s.out.depart.slice(11)}`, s.out.depart, t(s.out.depart) - 120, 120),
      fixed("in", "Arrive in " + shortPlace(landing), s.out.arrive, t(s.out.arrive), 60),
    );
  if (s.back)
    items.push(fixed("home", "Be at departures. You leave at " + s.back.depart.slice(11), s.back.depart, t(s.back.depart) - 180, 180));
  return items;
}
function compose(ctx: Ctx, settings: Settings, keep: Item[], tag: string): Item[] {
  const { trip, sandbox, personal } = ctx;
  const items = [...keep];
  const used = new Set(keep.map((i) => i.place));
  let lastMeal = "";
  for (const day of calendar(trip, settings)) {
    if (day.phase !== "here") continue;
    const pool = catalog(day.at, sandbox);
    const today = items.filter((i) => i.day === day.n);
    const landed = today.find((i) => i.id === "in");
    const ready = landed ? minutesOf(landed.start) + 150 : 0;
    rhythm[trip.pace].forEach(([slot, at], k) => {
      const meal = slot === "meal";
      if (meal && today.some((i) => i.kind === "food")) return;
      const id = tag + "d" + day.n + "s" + k;
      const start = Math.max(at, Math.ceil(ready / 15) * 15);
      if (start > at + 180) return;
      const near = today.filter((i) => i.point && endOf(i) <= start).sort((a, b) => endOf(b) - endOf(a))[0];
      const pick = pool
        .filter(
          (p) =>
            (p.kind === "food") === meal &&
            (meal ? p.id !== lastMeal : !used.has(p.id)) &&
            !(personal.stepFree && p.access === "steps") &&
            !(meal && personal.vegetarian && !p.vegetarian),
        )
        .map((p) => {
          const s = firstFit(fromPlace(p, id, day.n, start), start, today, day, ctx);
          const matches = p.themes.filter((t) => trip.themes.includes(t)).length;
          return { p, s, score: matches * 3 - (leg(near?.point ?? null, p.point)?.km ?? 0) * 0.5 };
        })
        .filter((o) => o.s !== null && o.s <= start + 75)
        .sort((a, b) => b.score - a.score)[0];
      let item: Item;
      if (pick) {
        item = fromPlace(pick.p, id, day.n, pick.s!);
        used.add(pick.p.id);
        if (meal) lastMeal = pick.p.id;
      } else {
        item = {
          id,
          day: day.n,
          kind: "open",
          name: meal ? lunch : ideas[trip.themes[(day.n + k) % (trip.themes.length || 1)] ?? "Culture"],
          start: clock(start),
          minutes: meal ? 60 : 90,
          cost: null,
          point: null,
          pinned: false,
          locked: false,
          source: "open",
        };
        if (!fits(item, start, today, day, ctx)) return;
      }
      items.push(item);
      today.push(item);
    });
  }
  return inOrder(items);
}
const inOrder = (items: Item[]) =>
  items.slice().sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
export const basisOf = (trip: Frame) =>
  JSON.stringify([trip.start, trip.end, trip.pace, trip.themes, locations(trip as Trip).map((p) => p.id)]);
// The plan a traveler sees before any edit. Personal needs never shape it,
// because it's the same for everyone on the trip.
export function starter(trip: Frame, sandbox: boolean): Itinerary {
  const settings = emptySettings(trip);
  return {
    rev: 0,
    basis: basisOf(trip),
    settings,
    items: compose({ trip, sandbox, personal: noNeeds }, settings, [], ""),
    changes: [],
    ops: [],
  };
}

// ------------------------------------------------------------------ Changes
const who = (i: Item) => "“" + i.name + "”";
export function apply(plan: Itinerary, op: Op, ctx: Ctx): Outcome {
  // A repeated request, for example after a lost reply, changes nothing.
  if (plan.ops.includes(op.id)) return { plan, text: "Already saved.", repeat: true };
  const cal = calendar(ctx.trip, plan.settings);
  let items = plan.items;
  let settings = plan.settings;
  let text = "";
  let undone: string | undefined;
  const find = (id: string) => items.find((i) => i.id === id);
  const open = (n: number) => (cal[n]?.phase === "here" ? cal[n] : undefined);
  const fail = (error: string, approve?: boolean): Outcome => ({ error, ...(approve ? { approve } : {}) });
  // Puts one stop on a day and lets flexible neighbors move around it.
  const put = (item: Item, exact: boolean): string => {
    const day = cal[item.day];
    const start = minutesOf(item.start);
    const rest = items.filter((i) => i.id !== item.id);
    const overlaps = (o: Item) => minutesOf(o.start) < endOf(item) && endOf(o) > start;
    const others = rest.filter((i) => i.day === item.day && !(i.kind === "open" && overlaps(i)));
    const closed = closedReason(findPlace(day.at, ctx.sandbox, item.place), day.date, start, item.minutes);
    if (exact) {
      if (closed) return item.name + " can’t be visited then. " + closed + ".";
      const anchor = others.find((o) => (o.locked || o.pinned) && !fits(item, start, [o], day, ctx));
      if (anchor)
        return "That leaves too little time around " + who(anchor) + " at " + anchor.start + ". Choose another time.";
    }
    const r = settle([...others, item], day, ctx, item.id);
    const placed = r.items.find((i) => i.id === item.id);
    if (!placed)
      return closed
        ? item.name + " doesn’t fit this day. " + closed + "."
        : item.name + " doesn’t fit around your fixed stops this day.";
    if (exact && placed.start !== item.start) return "That time doesn’t fit. Choose another time.";
    const lost = r.dropped.filter((i) => i.kind !== "open");
    if (lost.length && !item.locked)
      return "That would leave no room for " + lost.map(who).join(" and ") + ". Remove it first or choose another day.";
    if (lost.length) text += " Removed " + lost.map(who).join(" and ") + " because the time no longer fits.";
    items = [...rest.filter((i) => i.day !== item.day), ...r.items];
    return "";
  };

  if (op.type === "add" || op.type === "own") {
    const day = open(op.day);
    if (!day) return fail("Choose a day when you’re at your destination.");
    if (items.length >= 240) return fail("This plan is full. Remove a stop first.");
    let item: Item;
    if (op.type === "add") {
      const p = findPlace(day.at, ctx.sandbox, op.place);
      if (!p) return fail("That place isn’t in " + shortPlace(day.at) + ".");
      item = fromPlace(p, op.id, op.day, 0);
      const today = items.filter((i) => i.day === op.day && i.kind !== "open");
      const from = op.start
        ? minutesOf(op.start)
        : firstFit(item, p.kind === "food" ? 690 : 540, today, day, ctx);
      if (from === null) {
        const shut = p.hours && day.date && (!p.hours[weekday(day.date)] || p.closed.includes(day.date));
        return fail(
          p.name + (shut ? " is closed on " + dayName(day.date!) + ". Try another day." : " doesn’t fit on this day. Try another day or remove a stop."),
        );
      }
      item.start = clock(from);
    } else
      item = {
        id: op.id,
        day: op.day,
        kind: "place",
        name: op.name,
        start: op.start,
        minutes: op.minutes,
        cost: op.cost,
        point: findPlace(day.at, ctx.sandbox, op.near)?.point ?? null,
        pinned: false,
        locked: op.fixed,
        source: "you",
      };
    text = "Added " + who(item) + " at " + item.start + ".";
    const problem = put(item, true);
    if (problem) return fail(problem);
  } else if (op.type === "swap" || op.type === "time" || op.type === "remove" || op.type === "pin") {
    const item = find(op.item);
    if (!item || !cal[item.day]) return fail("That stop is no longer in the plan.");
    if (item.kind === "travel") return fail("Change flight times in trip details.");
    if (op.type === "pin") {
      if (item.locked) return fail("Fixed bookings already stay in place.");
      items = items.map((i) => (i === item ? { ...i, pinned: op.on } : i));
      text = (op.on ? "Pinned " : "Unpinned ") + who(item) + ".";
    } else if (item.locked && op.type === "swap") {
      return fail(who(item) + " is a fixed booking. It can’t be swapped.");
    } else if (item.locked && !("approve" in op && op.approve)) {
      return fail(who(item) + " is a fixed booking. Approve this change first. It won’t change the booking itself.", true);
    } else if (op.type === "remove") {
      items = items.filter((i) => i !== item);
      text = "Removed " + who(item) + ".";
    } else if (op.type === "swap") {
      if (item.pinned) return fail("Unpin " + who(item) + " before you swap it.");
      const p = findPlace(cal[item.day].at, ctx.sandbox, op.place);
      if (!p) return fail("That place isn’t in " + shortPlace(cal[item.day].at) + ".");
      const next = fromPlace(p, item.id, item.day, minutesOf(item.start));
      // A place already planned for another time trades with this one.
      const twin = p.kind === "food" ? undefined : items.find((i) => i.place === p.id && i !== item);
      const own = findPlace(cal[item.day].at, ctx.sandbox, item.place);
      if (twin && (twin.pinned || twin.locked || !own)) return fail(who(twin) + " is already in your plan on day " + (twin.day + 1) + ".");
      text = twin
        ? "Traded " + who(item) + " with " + who(twin) + " on day " + (twin.day + 1) + "."
        : "Swapped " + who(item) + " for " + who(next) + ".";
      const problem = put(next, false) || (twin ? put(fromPlace(own!, twin.id, twin.day, minutesOf(twin.start)), false) : "");
      if (problem) return fail(problem);
    } else {
      if (!open(op.day)) return fail("Choose a day when you’re at your destination.");
      if (cal[op.day].at.id !== cal[item.day].at.id) return fail("That day is in another city.");
      text = "Moved " + who(item) + " to " + (op.day !== item.day ? "day " + (op.day + 1) + ", " : "") + op.start + ".";
      const problem = put({ ...item, day: op.day, start: op.start }, true);
      if (problem) return fail(problem);
    }
  } else if (op.type === "undo") {
    const c = plan.changes.find((x) => x.id === op.change && !x.undone);
    if (!c) return fail("That change can’t be undone any more.");
    // Later edits to the same stops win. Everything else goes back.
    if (c.after.some((a) => !same(find(a.id), a)) || (c.settings && !same(settings, c.settings.after)))
      return fail("You changed some of these stops afterwards. Undo the later change first.");
    const gone = new Set(c.after.map((i) => i.id));
    items = [...items.filter((i) => !gone.has(i.id)), ...c.before];
    if (c.settings) settings = c.settings.before;
    const now = calendar(ctx.trip, settings);
    for (const n of new Set([...c.before, ...c.after].map((i) => i.day))) {
      if (!now[n]) continue;
      const r = settle(items.filter((i) => i.day === n), now[n], ctx);
      // Undo must never reflow a later edit or silently choose a different time.
      if (r.dropped.length || r.items.some((i) => i.start !== items.find((x) => x.id === i.id)?.start))
        return fail("The earlier plan no longer fits around your later changes.");
      items = [...items.filter((i) => i.day !== n), ...r.items];
    }
    text = "Undid: " + c.text;
    undone = c.id;
  } else {
    if (op.type === "setup") {
      const problem = checkSettings(op.settings, ctx.trip);
      if (problem) return fail(problem);
      settings = op.settings;
    }
    const now = calendar(ctx.trip, settings);
    const shape = (s: Settings) => [s.out, s.back, s.stopDays];
    // A new rate or time zone alone leaves every stop where it is.
    if (op.type === "rebuild" || !same(shape(settings), shape(plan.settings))) {
      const keep = items.filter(
        (i) => i.kind !== "travel" && (i.locked || i.pinned || i.source === "you") && cal[i.day],
      );
      const lost = keep.filter((i) => now[i.day]?.phase !== "here" || now[i.day].at.id !== cal[i.day].at.id);
      if (lost.length)
        return fail("Your trip details don’t leave room for " + lost.map(who).join(" and ") + ". Move it first.");
      const travel = flights(settings, ctx.trip);
      const clash = keep.find((k) => !fits(k, minutesOf(k.start), travel.filter((t) => t.day === k.day), now[k.day], ctx));
      if (clash && travel.some((t) => t.day === clash.day))
        return fail(who(clash) + " at " + clash.start + " clashes with a flight that day. Move it first.");
      items = compose(ctx, settings, [...travel, ...keep], "r" + (plan.rev + 1));
    }
    text = op.type === "setup" ? "Updated trip details." : "Rebuilt the flexible stops.";
  }

  items = inOrder(items);
  const key = (i: Item) => JSON.stringify(i);
  const old = new Set(plan.items.map(key));
  const fresh = new Set(items.map(key));
  const before = plan.items.filter((i) => !fresh.has(key(i)));
  const after = items.filter((i) => !old.has(key(i)));
  const settled = same(settings, plan.settings);
  if (!before.length && !after.length && settled) return { plan, text: "Nothing to change.", repeat: true };
  const target = "item" in op ? op.item : op.id;
  const moved = after.filter(
    (a) => a.id !== target && before.some((b) => b.id === a.id && b.name === a.name && b.start !== a.start),
  );
  if (moved.length && moved.length < 6 && op.type !== "undo")
    text += " " + moved.map((m) => who(m) + " now starts at " + m.start).join(". ") + ".";
  const change: Change = {
    id: op.id,
    at: ctx.now ?? "",
    text,
    before,
    after,
    ...(settled ? {} : { settings: { before: plan.settings, after: settings } }),
    ...(op.type === "undo" ? { undone: true } : {}),
  };
  // Keep a live rain adjustment reachable from the inbox even after twelve
  // unrelated edits. Retain at most one such adjustment per trip day.
  const history = [change, ...plan.changes.map((c) => (c.id === undone ? { ...c, undone: true } : c))];
  const rainDays = new Set<number>();
  const changes = history.filter((c, index) => {
    const stop = c.after[0];
    if (c.id.startsWith("rain-") && !c.undone && stop && !rainDays.has(stop.day)
      && items.some((i) => same(i, stop))) {
      rainDays.add(stop.day);
      return true;
    }
    return index < 12;
  });
  return {
    text,
    plan: {
      rev: plan.rev + 1,
      basis: op.type === "rebuild" || !plan.rev ? basisOf(ctx.trip) : plan.basis,
      settings,
      items,
      changes,
      ops: [op.id, ...plan.ops].slice(0, 60),
    },
  };
}

// -------------------------------------------------------------- What to show
export const rateFor = (plan: Itinerary, trip: Frame, sandbox: boolean): Rate | null =>
  plan.settings.rate ?? (catalog(trip.to, sandbox).some((p) => p.state === "simulated") ? testRate : null);
export type Sum = { usd: number; other: Record<string, number>; unknown: number };
function addTo(sum: Sum, m: Money | null, rate: Rate | null) {
  if (!m) {
    sum.unknown++;
    return;
  }
  const usd = toUsd(m, rate);
  if (usd === null) sum.other[m.currency] = (sum.other[m.currency] ?? 0) + m.amount;
  else sum.usd += usd;
}
export type Stop = { item: Item; place?: Place; leg: Leg | null; notes: string[]; warnings: string[] };
export type DayView = { day: Day; stops: Stop[]; home: Leg | null; leaveBy: string | null; sum: Sum; travel: number };
export const stayPoint = (day: Day, ctx: Ctx) =>
  ctx.personal.stay && day.at.id === ctx.trip.to?.id
    ? (findPlace(day.at, ctx.sandbox, ctx.personal.stay.near)?.point ?? null)
    : null;
// Everything derived from a day: routes, leave-by time, warnings and cost per
// person. Trips to and from a private stay are shown but never added to the sum.
export function dayView(plan: Itinerary, ctx: Ctx, n: number, from?: Point | null): DayView {
  const day = calendar(ctx.trip, plan.settings, ctx.zones)[n];
  const rate = rateFor(plan, ctx.trip, ctx.sandbox);
  const short = ctx.personal.shortWalks;
  const items = inOrder(plan.items.filter((i) => i.day === n));
  const sum: Sum = { usd: 0, other: {}, unknown: 0 };
  const stay = stayPoint(day, ctx);
  let travel = 0;
  const stops = items.map((item, i): Stop => {
    const prev = items[i - 1];
    const place = findPlace(day.at, ctx.sandbox, item.place);
    const l = leg(prev ? prev.point : (from ?? stay), item.point, short);
    const closed = closedReason(place, day.date, minutesOf(item.start), item.minutes);
    const warnings: string[] = [];
    const notes: string[] = [];
    if (closed) warnings.push(closed);
    if (prev && endOf(prev) + (l?.minutes ?? 0) > minutesOf(item.start))
      warnings.push("Too little time after the stop before");
    if (ctx.personal.stepFree && place?.access === "steps") warnings.push("Has steps");
    if (item.kind === "place" || item.kind === "food") {
      addTo(sum, item.cost, rate);
      if (place) notes.push(recordNote[place.state]);
      const h = place?.hours && day.date ? place.hours[weekday(day.date)] : null;
      if (h && !closed) notes.push("Open " + h[0] + "–" + h[1] + ".");
      else if (!place) notes.push("Check opening hours.");
      if (place?.state === "simulated" && place.access !== "steps")
        notes.push(place.access === "step-free" ? "Step-free." : "Step-free access unknown.");
    }
    if (prev && l) {
      travel += l.minutes;
      if (l.fare) addTo(sum, l.fare, rate);
    }
    return { item, place, leg: l, notes, warnings };
  });
  const first = stops[0];
  return {
    day,
    stops,
    sum,
    travel,
    home: leg(items.at(-1)?.point ?? null, stay, short),
    leaveBy: first?.leg ? clock(Math.max(0, minutesOf(first.item.start) - first.leg.minutes - buffer)) : null,
  };
}
export function totals(plan: Itinerary, ctx: Ctx): Sum {
  const out: Sum = { usd: 0, other: {}, unknown: 0 };
  // Shared numbers ignore personal walking limits so they match for everyone.
  const shared = { ...ctx, personal: noNeeds };
  for (const { n } of calendar(ctx.trip, plan.settings)) {
    const { sum } = dayView(plan, shared, n);
    out.usd += sum.usd;
    out.unknown += sum.unknown;
    for (const [c, a] of Object.entries(sum.other)) out.other[c] = (out.other[c] ?? 0) + a;
  }
  return out;
}
const dollars = (cents: number) => money(cents / 100, cents % 100 !== 0);
export const sumText = (s: Sum, people = 1) =>
  [
    dollars(s.usd * people),
    ...Object.entries(s.other).map(([currency, amount]) => showMoney({ amount: amount * people, currency })),
  ].join(" + ");

// What one edit would do, worked out with the same code that saves it.
export function impact(plan: Itinerary, edit: Edit, ctx: Ctx) {
  const r = apply(plan, { ...edit, id: "preview" }, ctx);
  if ("error" in r) return { error: r.error };
  const a = totals(plan, ctx);
  const b = totals(r.plan, ctx);
  const n = "day" in edit ? edit.day : "item" in edit ? (plan.items.find((i) => i.id === edit.item)?.day ?? 0) : 0;
  return {
    text: r.text,
    cost: b.usd - a.usd,
    other: !same(a.other, b.other),
    travel: dayView(r.plan, ctx, n).travel - dayView(plan, ctx, n).travel,
  };
}
export const impactText = (i: { cost: number; travel: number; other: boolean }) =>
  [
    i.cost === 0
      ? i.other
        ? "Cost changes in local currency"
        : "Same cost"
      : dollars(Math.abs(i.cost)) + (i.cost > 0 ? " more" : " less") + " per person",
    i.travel === 0
      ? "same travel time"
      : Math.abs(i.travel) + " min " + (i.travel > 0 ? "more" : "less") + " travel",
  ].join(" · ");
// Up to three replacements that fit the day, with the least extra travel first.
export function options(plan: Itinerary, item: Item, ctx: Ctx) {
  const day = calendar(ctx.trip, plan.settings)[item.day];
  const planned = new Set(plan.items.map((i) => i.place));
  const food = item.kind === "food" || (item.kind === "open" && item.name === lunch);
  return catalog(day.at, ctx.sandbox)
    .filter(
      (p) =>
        (p.kind === "food") === food &&
        p.id !== item.place &&
        !(ctx.personal.stepFree && p.access === "steps") &&
        !(ctx.personal.vegetarian && food && !p.vegetarian),
    )
    .flatMap((place) => {
      const change = impact(plan, { type: "swap", item: item.id, place: place.id }, ctx);
      return "error" in change ? [] : [{ place, change }];
    })
    .sort((a, b) => Number(planned.has(a.place.id)) - Number(planned.has(b.place.id)) || a.change.travel - b.change.travel)
    .slice(0, 3);
}

// ------------------------------------------------------ Trip cost and export
// The daily allowance in the estimate already covers the starter plan. Edits
// move the total by exactly their own difference.
export function tripCosts(trip: Trip, sandbox = false) {
  const d = sampleFor(trip.to);
  if (!d) return null;
  const cost = estimate(d, trip);
  const ctx = { trip, sandbox, personal: noNeeds };
  const edits = trip.itinerary
    ? ((totals(trip.itinerary, ctx).usd - totals(starter(trip, sandbox), ctx).usd) * trip.people) / 100
    : 0;
  return { ...cost, edits, travel: cost.travel + edits, total: cost.total + edits };
}
export const planOf = (trip: Trip, sandbox = false) => trip.itinerary ?? starter(trip, sandbox);
export const phaseLabel = (day: Day) =>
  day.phase === "here" ? (sampleFor(day.at)?.city ?? shortPlace(day.at)) : day.phase === "transit" ? "In transit" : "Traveling home";

// The shared download. Built from the plan alone, so notes, spending, stays and
// personal needs can't reach it.
export function itineraryText(t: Trip, sandbox = false) {
  const d = sampleFor(t.to);
  const cost = tripCosts(t, sandbox);
  const head = [
    "Poros  /  " + locations(t).map(locationLabel).join(" → "),
    travelDates(t),
    t.people + (t.people === 1 ? " traveler" : " travelers"),
    "Group budget " + money(t.budget) + " USD",
    "Poros pass " + money(pricing(t.people).total, true) + " USD",
  ];
  if (!cost || cost.partial) head.push("Flight estimate unavailable");
  if (d && cost)
    head.push(
      `Sample ${d.city} ${cost.partial ? "subtotal" : "estimate"} including Poros ${money(cost.total, true)} USD`,
    );
  if (!t.to) return [...head, "Trip outline only. No reservations."].join("\n");
  const plan = planOf(t, sandbox);
  const ctx: Ctx = { trip: t, sandbox, personal: noNeeds };
  const total = totals(plan, ctx);
  const rate = rateFor(plan, t, sandbox);
  head.push(
    "Planned stops and travel between them " +
      sumText(total, t.people) +
      " for the group" +
      (total.unknown ? ", " + total.unknown + " without a price" : ""),
  );
  if (rate)
    head.push(`Rate ${rate.perUsd} ${rate.currency} per USD, ${rate.by === "you" ? "entered" : "simulated"} ${rate.on}`);
  head.push("Plan revision " + plan.rev + ". Times are local. Travel times are estimates. This plan isn’t proof of a reservation.");
  for (const day of calendar(t, plan.settings)) {
    head.push("", "Day " + (day.n + 1) + (day.date ? "  " + dayName(day.date) : "") + "  " + phaseLabel(day));
    for (const { item: i, leg: l, warnings } of dayView(plan, ctx, day.n).stops) {
      const stop = i.kind === "place" || i.kind === "food";
      head.push(
        i.start +
          "   " +
          i.name +
          (i.locked && stop ? " [fixed]" : "") +
          (stop ? "  " + (i.cost ? showMoney(i.cost) : "price unknown") : "") +
          (l ? "  (" + l.mode.toLowerCase() + ", about " + l.minutes + " min)" : "") +
          (warnings.length ? "  ! " + warnings.join(". ") : ""),
      );
    }
  }
  if (days(t) > maxDays) head.push("", "Only the first " + maxDays + " days are planned.");
  return head.join("\n");
}

// --------------------------------------------------------- Untrusted input
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const time = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const local = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(v) && Number.isFinite(Date.parse(v + ":00Z"));
const int = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const opId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{8,60}$/.test(v);
export const cleanMoney = (v: unknown): Money | null => {
  const m = v as Money | null;
  return m && int(m.amount, 0, 1e9) && currencies.includes(m.currency) ? { amount: m.amount, currency: m.currency } : null;
};
export function cleanSettings(v: unknown): Settings | null {
  const s = v as Settings;
  if (!s || !Array.isArray(s.zones) || !Array.isArray(s.stopDays) || s.zones.length > 30) return null;
  const flight = (f: Flight | null | undefined): Flight | null | undefined =>
    !f ? null : local(f.depart) && local(f.arrive) ? { depart: f.depart, arrive: f.arrive } : undefined;
  const out = flight(s.out);
  const back = flight(s.back);
  if (out === undefined || back === undefined || !s.stopDays.every((n) => int(n, 0, maxDays))) return null;
  const r = s.rate;
  const rate: Rate | null =
    r &&
    currencies.includes(r.currency) &&
    Number.isFinite(r.perUsd) &&
    r.perUsd > 0 &&
    r.perUsd < 1e6 &&
    /^\d{4}-\d\d-\d\d$/.test(r.on)
      ? { currency: r.currency, perUsd: r.perUsd, on: r.on, by: "you" }
      : null;
  return { zones: s.zones.map((z) => (validZone(z) ? z : "")), stopDays: [...s.stopDays], out, back, rate };
}
export function readOp(v: unknown): Op | null {
  const o = v as Record<string, unknown>;
  if (!o || !opId(o.id)) return null;
  const id = o.id;
  const item = str(o.item, 80);
  const place = str(o.place, 120);
  const day = int(o.day, 0, maxDays - 1) ? o.day : -1;
  switch (o.type) {
    case "add":
      if (day < 0 || !place || (o.start !== undefined && !time(o.start))) return null;
      return { id, type: "add", day, place, ...(time(o.start) ? { start: o.start } : {}) };
    case "own": {
      const name = str(o.name, 100);
      if (day < 0 || !name || !time(o.start) || !int(o.minutes, 15, 720)) return null;
      if (minutesOf(o.start) + o.minutes > dayEnd) return null;
      const near = str(o.near, 120);
      return { id, type: "own", day, name, start: o.start, minutes: o.minutes, cost: cleanMoney(o.cost), near, fixed: o.fixed === true };
    }
    case "swap":
      return item && place ? { id, type: "swap", item, place } : null;
    case "time":
      return item && day >= 0 && time(o.start)
        ? { id, type: "time", item, day, start: o.start, approve: o.approve === true }
        : null;
    case "remove":
      return item ? { id, type: "remove", item, approve: o.approve === true } : null;
    case "pin":
      return item ? { id, type: "pin", item, on: o.on === true } : null;
    case "undo":
      return opId(o.change) ? { id, type: "undo", change: o.change } : null;
    case "setup": {
      const settings = cleanSettings(o.settings);
      return settings && { id, type: "setup", settings };
    }
    case "rebuild":
      return { id, type: "rebuild" };
  }
  return null;
}
export function cleanPersonal(v: unknown): Personal {
  const p = (v ?? {}) as Personal;
  const s = p.stay;
  const stay: Stay | null =
    s && (s.kind === "host" || s.kind === "hotel") && (str(s.label, 80) || str(s.address, 180))
      ? { kind: s.kind, label: str(s.label, 80), address: str(s.address, 180), near: str(s.near, 120) }
      : null;
  return {
    stay,
    stepFree: p.stepFree === true,
    shortWalks: p.shortWalks === true,
    vegetarian: p.vegetarian === true,
  };
}
// Restores a plan saved in the browser. Catalog facts are read again from the
// records, so a stored copy can't pass off its own price or place as checked.
export function readItinerary(v: unknown, trip: Frame, sandbox = true): Itinerary | null {
  const p = v as Itinerary;
  if (!p || !trip.to || !Array.isArray(p.items)) return null;
  const settings = cleanSettings(p.settings);
  if (!settings || checkSettings(settings, trip)) return null;
  const cal = calendar(trip, settings);
  const clean = (i: Item): Item | null => {
    if (!i || !str(i.id, 80) || !int(i.day, 0, maxDays - 1) || !time(i.start) || !int(i.minutes, 1, 1439)) return null;
    const known = cal[i.day] && findPlace(cal[i.day].at, sandbox, i.place);
    if (i.place && !known) return null;
    const id = str(i.id, 80);
    if (known) return { ...fromPlace(known, id, i.day, 0), start: i.start, pinned: i.pinned === true };
    const kind = i.kind === "open" || i.kind === "travel" ? i.kind : "place";
    const point = Array.isArray(i.point) && i.point.length === 2 && i.point.every(Number.isFinite) ? i.point : null;
    return {
      id,
      day: i.day,
      kind,
      name: str(i.name, 120) || "Your stop",
      start: i.start,
      minutes: i.minutes,
      cost: cleanMoney(i.cost),
      point,
      pinned: i.pinned === true,
      locked: i.locked === true || kind === "travel",
      source: kind === "open" ? "open" : "you",
    };
  };
  const list = (a: unknown) => {
    if (!Array.isArray(a) || a.length > 260) return null;
    const items = a.map(clean);
    return items.every((i) => i) ? (items as Item[]) : null;
  };
  const items = list(p.items);
  if (!items) return null;
  const changes = (Array.isArray(p.changes) ? p.changes : []).slice(0, 12).flatMap((c): Change[] => {
    const before = list(c?.before);
    const after = list(c?.after);
    if (!before || !after || !opId(c.id)) return [];
    const a = c.settings && cleanSettings(c.settings.before);
    const b = c.settings && cleanSettings(c.settings.after);
    if (c.settings && (!a || !b)) return [];
    return [
      {
        id: c.id,
        at: str(c.at, 40),
        text: str(c.text, 400),
        before,
        after,
        ...(a && b ? { settings: { before: a, after: b } } : {}),
        ...(c.undone ? { undone: true } : {}),
      },
    ];
  });
  return {
    rev: int(p.rev, 0, 1e6) ? p.rev : 0,
    basis: str(p.basis, 2000),
    settings,
    items: inOrder(items),
    changes,
    ops: (Array.isArray(p.ops) ? p.ops : []).filter(opId).slice(0, 60),
  };
}
// Earlier drafts stored one indoor swap per day. Carry those choices over.
export function fromIndoor(trip: Frame, indoor: unknown): Itinerary | null {
  if (!Array.isArray(indoor) || !indoor.some(Boolean)) return null;
  const ctx = { trip, sandbox: false, personal: noNeeds };
  let plan = starter(trip, false);
  indoor.slice(0, 3).forEach((on, day) => {
    const item = plan.items.find((i) => i.day === day && i.kind === "place");
    const place = catalog(trip.to, false).find((p) => p.kind === "indoor");
    if (!on || !item || !place || plan.items.some((i) => i.day === day && i.place === place.id)) return;
    const r = apply(plan, { id: "indoor-day-" + day, type: "swap", item: item.id, place: place.id }, ctx);
    if ("plan" in r) plan = r.plan;
  });
  return plan.rev ? plan : null;
}
