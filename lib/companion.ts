import { shortPlace } from "./geo.ts";
import {
  apply,
  calendar,
  dayView,
  impact,
  impactText,
  leg,
  options,
  rateFor,
  stayPoint,
  type Ctx,
  type Edit,
  type Itinerary,
  type Leg,
} from "./itinerary.ts";
import { ambiguousDollar, catalog, recordNote, showMoney, toMinor, toUsd, type Place, type Point } from "./places.ts";
import { duration, minutesOf } from "./clock.ts";
import { english, languageFor, stories, usesEnglish, type PhraseKey, type Story } from "./local.ts";

// The companion works through a fixed set of tools. Each one reads the trip it
// was opened on, and any change is proposed as a typed edit that the traveler
// approves. A language model could choose these same tools later. It couldn't
// add new powers, because the server only accepts the typed edits.
export type Ask =
  | { tool: "food"; vegetarian: boolean; max?: number; currency?: string }
  | { tool: "activity"; max?: number; currency?: string }
  | { tool: "indoors" }
  | { tool: "stay" }
  | { tool: "next" }
  | { tool: "say"; phrase: PhraseKey }
  | { tool: "story" }
  | { tool: "unknown" };
export type Reply = {
  text: string;
  lines?: string[];
  action?: { label: string; edit: Edit };
  choices?: { label: string; ask: Ask }[];
  open?: "stay" | "add" | "start";
  phrase?: { text: string; sound?: string; lang: string; name: string; english: string };
  show?: string; // the traveler's own address, shown only on their screen
  story?: Story;
};
export type Start = { label: string; point: Point | null } | null;

export function understand(text: string): Ask {
  const t = " " + text.toLowerCase().replace(/[’']/g, "'") + " ";
  const has = (...words: string[]) => words.some((w) => t.includes(w));
  const money = t.match(/(nz|au|a|us|s|ca|c|hk)?\$\s?(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s?(us dollars|usd|nzd|aud|sgd|cad|eur|euros|jpy|yen|gbp|pounds)/);
  const named: Record<string, string> = {
    us: "USD", nz: "NZD", au: "AUD", a: "AUD", s: "SGD", ca: "CAD", c: "CAD", hk: "HKD", "us dollars": "USD", euros: "EUR", yen: "JPY", pounds: "GBP",
  };
  const limit = money
    ? {
        max: Number(money[2] ?? money[3]),
        ...(money[1] || money[4] ? { currency: named[money[1] ?? money[4]] ?? money[4].toUpperCase() } : {}),
      }
    : {};
  const vegetarian = has("vegetarian", "vegan", "veggie", "no meat");
  if (has("say", "translate", "in japanese", "in french", "phrase"))
    return { tool: "say", phrase: has("thank") ? "thanks" : has("step", "wheelchair", "stairs") ? "steps" : has("address", "take me") ? "address" : vegetarian || has("meat", "fish") ? "food" : "thanks" };
  if (has("lunch", "dinner", "eat", "food", "restaurant", "meal", "hungry") || vegetarian) return { tool: "food", vegetarian, ...limit };
  if (has("hotel", "back to", "my host", "where i'm staying", "guesthouse", "get home")) return { tool: "stay" };
  if (has("rain", "indoor", "inside", "wet")) return { tool: "indoors" };
  if (has("story", "history", "tell me about", "audio", "guide")) return { tool: "story" };
  if (has("next", "when do i leave", "what now")) return { tool: "next" };
  if (money || has("things to do", "what can i do", "activity", "cheap", "free")) return { tool: "activity", ...(has(" free ") && !money ? { max: 0, currency: "USD" } : limit) };
  return { tool: "unknown" };
}

const trip = (l: Leg | null, from: string) =>
  l
    ? `${l.mode}, about ${l.minutes} min (${l.km} km) from ${from}. Estimated from distance${l.fare ? ", with a " + showMoney(l.fare) + " fare allowance" : ""}.`
    : "Travel time unavailable. There’s no map position for one end of this trip.";
function priceLine(p: Place, plan: Itinerary, ctx: Ctx) {
  const rate = rateFor(plan, ctx.trip, ctx.sandbox);
  const usd = toUsd(p.cost, rate);
  const basis = p.state === "sample" ? "Planning allowance, not a menu or ticket price." : "Simulated price.";
  return (
    showMoney(p.cost) +
    " per person" +
    (p.cost.currency !== "USD" && usd !== null && rate
      ? `, about ${showMoney({ amount: usd, currency: "USD" })} at ${rate.perUsd} ${rate.currency} per USD (${rate.by === "you" ? "your rate" : "simulated rate"}, ${rate.on})`
      : "") +
    ". " +
    basis
  );
}

export function respond(ask: Ask, plan: Itinerary, ctx: Ctx, n: number, start: Start = null, now?: string | null): Reply {
  const day = calendar(ctx.trip, plan.settings)[n];
  const city = shortPlace(day.at);
  const view = dayView(plan, ctx, n, start?.point);
  const pool = catalog(day.at, ctx.sandbox);
  const when = "day " + (n + 1);
  const noRecords = (what: string): Reply => ({
    text: `I don’t have checked places in ${city}, so I won’t guess ${what}. Add one you know and I’ll fit it into ${when} with its cost.`,
    open: "add",
  });

  if (ask.tool === "food" || ask.tool === "activity") {
    const meal = ask.tool === "food";
    // "$" means different money in different places. Ask instead of assuming.
    const other = ambiguousDollar(day.at.code);
    if (ask.max !== undefined && !ask.currency && other)
      return {
        text: `Is that ${ask.max} US dollars or ${ask.max} ${new Intl.DisplayNames("en", { type: "currency" }).of(other)!.replace(/D(?=ollar$)/, "d")}s?`,
        choices: ["USD", other].map((currency) => ({ label: ask.max + " " + currency, ask: { ...ask, currency } })),
      };
    if (day.phase !== "here") return { text: `You’re traveling on ${when}. Pick a day at your destination.` };
    if (!pool.length) return noRecords(meal ? "where to eat" : "what to do");
    const currency = ask.currency ?? "USD";
    const rate = rateFor(plan, ctx.trip, ctx.sandbox);
    const limit = ask.max === undefined ? null : toMinor(ask.max, currency);
    const affordable = (p: Place) => {
      if (limit === null) return true;
      if (p.cost.currency === currency) return p.cost.amount <= limit;
      const a = toUsd(p.cost, rate);
      const b = toUsd({ amount: limit, currency }, rate);
      return a !== null && b !== null && a <= b;
    };
    const vegetarian = ask.tool === "food" && (ask.vegetarian || ctx.personal.vegetarian);
    const suits = (p: Place) =>
      (p.kind === "food") === meal && affordable(p) && (!vegetarian || p.vegetarian) && !(ctx.personal.stepFree && p.access === "steps");
    const current = view.stops.find((s) => s.item.kind === (meal ? "food" : "place") && !s.item.locked);
    const from = (point: Point | null) => {
      const prior = start ?? null;
      return prior ? trip(leg(prior.point, point, ctx.personal.shortWalks), prior.label) : null;
    };
    const target = meal ? view.stops.find((s) => s.item.kind === "food" || s.item.name === "Time for lunch") : undefined;
    if (meal && current?.place && suits(current.place))
      return {
        text: `Your plan already has ${current.item.name} at ${current.item.start} on ${when}. It fits what you asked for.`,
        lines: [priceLine(current.place, plan, ctx), recordNote[current.place.state]],
      };
    const planned = new Set(plan.items.map((i) => i.place));
    const found = pool
      .filter((p) => suits(p) && (meal || !planned.has(p.id)))
      .flatMap((p) => {
        const edit: Edit =
          target && !target.item.pinned && !target.item.locked
            ? { type: "swap", item: target.item.id, place: p.id }
            : { type: "add", day: n, place: p.id };
        const change = impact(plan, edit, ctx);
        return "error" in change ? [] : [{ p, edit, change }];
      })
      .sort((a, b) => a.change.travel - b.change.travel)[0];
    if (!found)
      return {
        text: `Nothing in my ${city} list fits ${when}${limit !== null ? " within " + showMoney({ amount: limit, currency }) : ""}${vegetarian ? " and is marked vegetarian" : ""}. Try another day, or add a place you know.`,
        open: "add",
      };
    const after = dayPreview(plan, found.edit, ctx, n, found.p.id);
    return {
      text: `${found.p.name} fits ${when}${after ? " at " + after.start : ""}.`,
      lines: [
        priceLine(found.p, plan, ctx),
        from(found.p.point) ?? (after?.leg ? trip(after.leg, "the stop before") : "First stop of the day."),
        impactText(found.change) + ".",
        recordNote[found.p.state] + (meal && vegetarian ? " Ask about broth and sauces." : ""),
      ],
      action: { label: target ? "Use this for lunch" : "Add to " + when, edit: found.edit },
    };
  }

  if (ask.tool === "indoors") {
    if (!pool.length) return noRecords("an indoor stop");
    const outside = view.stops.find((s) => s.item.kind === "place" && s.place?.kind !== "indoor" && s.place && !s.item.pinned && !s.item.locked);
    if (!outside) return { text: `Nothing flexible on ${when} needs to move indoors. Pinned stops and bookings stay put.` };
    const pick = options(plan, outside.item, ctx).find((o) => o.place.kind === "indoor") ?? indoorOption(plan, outside.item.id, pool, ctx);
    if (!pick) return { text: `I couldn’t find an indoor place that’s open and fits ${when}.`, open: "add" };
    return {
      text: `I can’t see live weather. If it’s wet, swap ${outside.item.name} for ${pick.place.name}.`,
      lines: [priceLine(pick.place, plan, ctx), impactText(pick.change) + ".", recordNote[pick.place.state]],
      action: { label: "Update my day", edit: { type: "swap", item: outside.item.id, place: pick.place.id } },
    };
  }

  if (ask.tool === "stay") {
    const stay = ctx.personal.stay;
    if (!stay)
      return { text: "Add where you’re staying first. It can be a hotel or your host’s home, and only you will see it.", open: "stay" };
    const name = stay.label || (stay.kind === "host" ? "your host’s home" : "your hotel");
    if (day.at.id !== ctx.trip.to?.id) return { text: `${name} is in ${shortPlace(ctx.trip.to!)}. On ${when} you’re in ${city}.` };
    const last = view.stops.filter((s) => s.item.point).at(-1);
    const origin = start ?? (last ? { label: last.item.name, point: last.item.point } : null);
    if (!origin) return { text: `Choose where you’re starting from and I’ll work out the way to ${name}.`, open: "start", show: stay.address || undefined };
    return {
      text: `To get back to ${name} from ${origin.label}:`,
      lines: [
        trip(leg(origin.point, stayPoint(day, ctx), ctx.personal.shortWalks), origin.label),
        "There are no live directions or timetables here. Check the last departure before you set out.",
      ],
      show: stay.address || undefined,
      open: "start",
    };
  }

  if (ask.tool === "next") {
    const next = nextStop(view, now);
    if (!next) return { text: `Nothing else is planned on ${when}.`, open: "add" };
    return {
      text: `${next.item.name} at ${next.item.start}, for ${duration(next.item.minutes)}.`,
      lines: [trip(next.leg, start?.label ?? "the stop before"), ...next.warnings],
    };
  }

  if (ask.tool === "say") {
    const l = languageFor(day.at.code, day.at.id);
    const phrase = english[ask.phrase];
    if (!l)
      return {
        text: usesEnglish(day.at.code)
          ? `English is widely used in ${city}. Say “${phrase}”`
          : `I don’t have a phrase list for ${city} yet. Show this in English, or use a translation app: “${phrase}”`,
      };
    const [text, sound] = l.phrases[ask.phrase];
    return {
      text: `In ${l.name}:`,
      phrase: { text, sound, lang: l.lang, name: l.name, english: phrase },
      lines: ["Draft phrase. A fluent speaker hasn’t checked it yet."],
      ...(ask.phrase === "address" && ctx.personal.stay?.address ? { show: ctx.personal.stay.address } : {}),
    };
  }

  if (ask.tool === "story") {
    const stop = view.stops.find((s) => s.item.place && stories[s.item.place]) ?? null;
    const known = stop ?? pool.find((p) => stories[p.id]);
    if (!known)
      return {
        text: `There’s no reviewed story for ${city} yet. Ask a local guide or your host what they’d show a friend, and keep it in your journal.`,
      };
    const story = stories["item" in known ? known.item.place! : known.id];
    return { text: story.title, story };
  }
  return {
    text: "I can find a meal or a stop within a budget, move your day indoors, get you back to where you’re staying, share a phrase or tell a local story. Try one of those.",
  };
}

type View = ReturnType<typeof dayView>;
// The next stop by the clock at the destination, or the first one on other days.
export const nextStop = (view: View, now?: string | null) =>
  view.stops.find((s) => !now || now.slice(0, 10) !== view.day.date || minutesOf(s.item.start) + s.item.minutes > minutesOf(now.slice(11)));
function dayPreview(plan: Itinerary, edit: Edit, ctx: Ctx, n: number, place: string) {
  const r = preview(plan, edit, ctx);
  const stop = r && dayView(r, ctx, n).stops.find((s) => s.item.place === place);
  return stop && { start: stop.item.start, leg: stop.leg };
}
function indoorOption(plan: Itinerary, item: string, pool: Place[], ctx: Ctx) {
  const day = plan.items.find((i) => i.id === item)?.day;
  const today = new Set(plan.items.filter((i) => i.day === day).map((i) => i.place));
  for (const place of pool) {
    if (place.kind !== "indoor" || today.has(place.id) || (ctx.personal.stepFree && place.access === "steps")) continue;
    const change = impact(plan, { type: "swap", item, place: place.id }, ctx);
    if (!("error" in change)) return { place, change };
  }
}
function preview(plan: Itinerary, edit: Edit, ctx: Ctx) {
  const r = apply(plan, { ...edit, id: "preview" }, ctx);
  return "plan" in r ? r.plan : null;
}
export const placesNear = (plan: Itinerary, ctx: Ctx, n: number) => {
  const day = calendar(ctx.trip, plan.settings)[n];
  return day ? catalog(day.at, ctx.sandbox) : [];
};
