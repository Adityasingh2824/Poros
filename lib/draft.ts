import { countryByCode, countries, type Location } from "./geo.ts";
import {
  type Trip,
  type Traveler,
  days,
  emptyTraveler,
  emptyPlan,
  defaults,
  themes,
  place,
  countryPlace,
  routeIssue,
} from "./travel.ts";
import { fromIndoor, maxDays, readItinerary } from "./itinerary.ts";

type Plan = typeof emptyPlan;
type Alternatives = { from?: Location; to?: Location; passport?: string };
export type Draft = {
  trip: Trip;
  plans: Record<string, Plan>;
  confirm: Alternatives;
};
export const initial: Draft = {
  trip: defaults,
  plans: {},
  confirm: {},
};
function key(t: Trip) {
  return JSON.stringify([
    t.from?.id,
    ...t.stops.map((p) => p.id),
    t.to?.id,
    t.start,
    t.end,
  ]);
}
function plan(t: Partial<Plan>): Plan {
  return {
    day: Number.isInteger(t.day) ? Math.max(0, Math.min(maxDays - 1, t.day!)) : 0,
    direct: t.direct === true,
    hotel: t.hotel === true,
    notes: Array.isArray(t.notes)
      ? t.notes.slice(0, maxDays).map((s) => (typeof s === "string" ? s : ""))
      : [],
    spent: Array.isArray(t.spent)
      ? t.spent.slice(0, maxDays).map((a) => (Number.isFinite(a) ? a : 0))
      : [],
    // Checked against its own route when that route is opened.
    itinerary: t.itinerary ?? null,
  };
}
export function changeDraft(prev: Draft, delta: Partial<Trip>): Draft {
  const old = prev.trip;
  const trip = { ...old, ...delta };
  let plans = prev.plans;
  const confirm = { ...prev.confirm };
  if ("from" in delta) delete confirm.from;
  if ("to" in delta) delete confirm.to;
  if (key(old) !== key(trip)) {
    plans = { ...plans, [key(old)]: plan(old) };
    Object.assign(trip, plans[key(trip)] ?? emptyPlan);
    trip.itinerary = readItinerary(trip.itinerary, trip);
    trip.travelers = trip.travelers.map((p) => ({
      ...p,
      checks: [],
      reminder: "",
      existingPermission: "",
      transit: [],
      hostAddress: old.to?.id !== trip.to?.id ? "" : p.hostAddress,
    }));
  }
  if (trip.people !== old.people)
    trip.travelers = Array.from(
      { length: trip.people },
      (_, i) => trip.travelers[i] ?? emptyTraveler(),
    );
  trip.day = Math.min(trip.day, days(trip) - 1, maxDays - 1);
  return { ...prev, trip, plans, confirm };
}
export function editPerson(
  draft: Draft,
  index: number,
  data: Partial<Traveler>,
) {
  const travelers = draft.trip.travelers.map((p, i) => {
    if (i !== index) return p;
    const changed = [
      "passport",
      "residence",
      "docType",
      "nationality",
      "purpose",
      "hostAddress",
      "existingPermission",
      "transit",
    ].some((field) => field in data);
    return {
      ...p,
      ...data,
      ...(changed ? { checks: [], reminder: "" } : {}),
      ...(data.purpose !== undefined ? { hostAddress: "" } : {}),
      ...(data.passport !== undefined || data.docType !== undefined
        ? { nationality: data.nationality ?? "", existingPermission: "", transit: [] }
        : {}),
    };
  });
  const next = changeDraft(draft, { travelers });
  if (!index && data.passport !== undefined) delete next.confirm.passport;
  return next;
}
export function confirmLegacy(draft: Draft, accept: boolean) {
  const { from, to, passport } = draft.confirm;
  let updated = accept
    ? changeDraft(draft, {
        from: from ?? draft.trip.from,
        to: to ?? draft.trip.to,
      })
    : draft;
  if (accept && passport) updated = editPerson(updated, 0, { passport });
  return { ...updated, confirm: {} };
}
// Private traveler answers, reminders and review state only exist in the open tab.
// A first name entered in the earlier demo profile is no longer kept.
export function saveDraft({ trip: t, plans, confirm }: Draft) {
  const { from, to, stops, start, end, people, budget, themes, pace } = t;
  return JSON.stringify({
    trip: {
      from,
      to,
      stops,
      start,
      end,
      people,
      budget,
      themes,
      pace,
      ...plan(t),
    },
    plans,
    confirm: { from: confirm.from, to: confirm.to },
  });
}
function location(p?: Location): Location | null {
  if (
    !p ||
    typeof p.id !== "string" ||
    typeof p.name !== "string" ||
    !countryByCode(p.code)
  )
    return null;
  if (p.kind === "country") return countryByCode(p.code)!;
  if (!["city", "airport", "custom"].includes(p.kind)) return null;
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    kind: p.kind,
    disambiguate: p.disambiguate === true,
    detail: typeof p.detail === "string" ? p.detail : undefined,
  };
}
const oldCities: Record<string, [string, string]> = {
  "New Delhi": ["g1261481", "IN"],
  Mumbai: ["g1275339", "IN"],
  Bengaluru: ["g1277333", "IN"],
  Singapore: ["g1880252", "SG"],
  London: ["g2643743", "GB"],
  "New York": ["g5128581", "US"],
  Sydney: ["g2147714", "AU"],
  Dubai: ["g292223", "AE"],
};
export function readDraft(raw: string, legacy = false): Draft {
  const stored = JSON.parse(raw);
  if (!stored?.trip) return initial;
  const t = stored.trip;
  const people =
    Number.isInteger(t.people) && t.people >= 1 && t.people <= 20
      ? t.people
      : 1;
  const date = (v: unknown) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v))
      ? v
      : "";
  const trip: Trip = {
    ...defaults,
    ...plan(t),
    start: date(t.start),
    end: date(t.end),
    people,
    travelers: Array.from({ length: people }, emptyTraveler),
    budget:
      Number.isFinite(t.budget) && t.budget > 0 ? t.budget : defaults.budget,
    pace: ["Easy", "Full", "Balanced"].includes(t.pace)
      ? t.pace
      : defaults.pace,
    themes: Array.isArray(t.themes)
      ? themes.filter((i) => t.themes.includes(i))
      : defaults.themes,
    from: location(t.from),
    to: location(t.to),
    stops: Array.isArray(t.stops) ? t.stops.map(location).filter(Boolean) : [],
  };
  trip.day = Math.min(trip.day, days(trip) - 1);
  trip.itinerary = routeIssue(trip) ? null : (readItinerary(t.itinerary, trip) ?? fromIndoor(trip, t.indoor));
  const plans: Draft["plans"] = {};
  const confirm: Alternatives = {};
  if (legacy) {
    const old = oldCities[t.from];
    const from: Location | null = Array.isArray(old)
      ? { id: old[0], name: t.from, code: old[1], kind: "city" }
      : null;
    const selected = place(t.country);
    const to = selected ? countryPlace(selected) : null;
    for (const [id, fields] of Object.entries(stored.plans ?? {})) {
      const d = place(id);
      if (d && fields)
        plans[key({ ...trip, from, to: countryPlace(d) })] = plan(fields);
    }
    const issuer = countries.find((c) => c.name === t.passport)?.code;
    if (issuer === "IN") confirm.passport = issuer;
    else if (issuer) trip.travelers[0].passport = issuer;
    if (from?.id === "g1261481") confirm.from = from;
    else trip.from = from;
    if (to?.code === "JP") confirm.to = to;
    else trip.to = to;
    if (confirm.from || confirm.to) {
      plans[key({ ...trip, from, to })] = plan(trip);
      Object.assign(trip, emptyPlan);
    }
  } else {
    for (const [id, fields] of Object.entries(stored.plans ?? {})) {
      if (id.startsWith("[") && fields) plans[id] = plan(fields);
    }
    if (stored.confirm?.from)
      confirm.from = location(stored.confirm.from) ?? undefined;
    if (stored.confirm?.to)
      confirm.to = location(stored.confirm.to) ?? undefined;
  }
  return {
    trip,
    plans,
    confirm,
  };
}
