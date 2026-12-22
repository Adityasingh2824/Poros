"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AmbientSoundEngine } from "@/lib/audio";
import { countryPlace, place, type Trip } from "@/lib/travel";
import { findZone, localNow } from "@/lib/clock";
import {
  apply,
  calendar,
  planOf,
  type Ctx,
  type Edit,
  type Itinerary,
  type Op,
  type Personal,
} from "@/lib/itinerary";
import type { Money } from "@/lib/places";
import type { Start } from "@/lib/companion";
import { useTrip } from "./TripContext";

export type Entry = { note: string; spent: Money | null };
type Result = { ok: boolean; approve?: boolean };
type Store = {
  trip: Trip;
  plan: Itinerary;
  ctx: Ctx;
  sandbox: boolean;
  saved: boolean; // kept in the account rather than this browser
  keeping: boolean; // false when this browser can't store changes
  busy: boolean;
  status: { text: string; bad?: boolean } | null;
  retry: (() => void) | null;
  act: (edit: Edit) => Promise<Result>;
  setPersonal: (p: Personal) => Promise<boolean>;
  journal: Record<number, Entry>;
  setEntry: (day: number, e: Entry) => void;
  day: number;
  setDay: (n: number) => void;
  today: number; // -1 outside the trip dates
  now: string | null; // local time at today's place
  start: Start;
  setStart: (s: Start) => void;
  audio?: React.RefObject<AmbientSoundEngine | null>;
};
const Context = createContext<Store | null>(null);
export const usePlan = () => useContext(Context)!;

export const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? "op-" + Date.now() + "-" + Math.random().toString(36).slice(2, 12);

// Local time and zone details that only exist after the page opens.
function useClock(trip: Trip, plan: Itinerary) {
  const [zones, setZones] = useState<string[]>([]);
  const [now, setNow] = useState<number | null>(null);
  // One zone per place, in route order. A departure that isn’t chosen keeps its slot.
  const places = [trip.from, ...trip.stops, trip.to];
  const route = places.map((p) => p?.id ?? "").join("|");
  useEffect(() => {
    let live = true;
    Promise.all(places.map((p) => (p ? findZone(p) : ""))).then(
      (z) => live && setZones(z),
      () => live && setZones([]),
    );
    return () => {
      live = false;
    };
    // Only the places matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 60000);
    return () => window.clearInterval(timer);
  }, []);
  const device = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const days = now === null ? [] : calendar(trip, plan.settings, zones);
  const current = days.findLast((d) => d.date && localNow(d.zone || device(), now!).startsWith(d.date));
  return {
    zones,
    today: current?.n ?? -1,
    now: current ? localNow(current.zone || device(), now!) : null,
  };
}

// The free planner. Plans stay in this browser; stays and needs stay in this tab.
export function LocalPlan({ children }: { children: ReactNode }) {
  const t = useTrip();
  const { card, account, update } = t;
  const sandbox = !!account?.sandbox;
  // Before a destination is chosen, the section shows an example to try.
  const example = !t.trip.to;
  const [tried, setTried] = useState<{ id: string; plan: Itinerary } | null>(null);
  const trip: Trip = example
    ? {
        ...t.trip,
        to: countryPlace(place(card.id) ?? place("japan")!),
        stops: [],
        itinerary: tried?.id === card.id ? tried.plan : null,
      }
    : t.trip;
  const plan = planOf(trip, sandbox);
  const { zones, today, now } = useClock(trip, plan);
  const [status, setStatus] = useState<Store["status"]>(null);
  const [start, setStart] = useState<Start>(null);
  const host = trip.travelers.find((p) => p.hostAddress.trim())?.hostAddress.trim();
  const personal: Personal = {
    ...t.personal,
    stay: t.personal.stay ?? (host ? { kind: "host", label: "", address: host, near: "" } : null),
  };
  const ctx: Ctx = { trip, sandbox, personal, zones };
  const route = trip.to!.id + trip.start;
  useEffect(() => {
    setStatus(null);
    setStart(null);
  }, [route]);
  const journal = Object.fromEntries(
    Array.from({ length: 31 }, (_, i) => [
      i,
      {
        note: trip.notes[i] ?? "",
        spent: trip.spent[i] ? { amount: Math.round(trip.spent[i] * 100), currency: "USD" } : null,
      },
    ]),
  );
  return (
    <Context.Provider
      value={{
        trip,
        plan,
        ctx,
        sandbox,
        saved: false,
        keeping: t.saving,
        busy: false,
        status,
        retry: null,
        act: async (edit) => {
          const r = apply(plan, { ...edit, id: newId() }, { ...ctx, now: new Date().toISOString() });
          if ("error" in r) {
            setStatus({ text: r.error, bad: true });
            return { ok: false, approve: r.approve };
          }
          if (example) setTried({ id: card.id, plan: r.plan });
          else update({ itinerary: r.plan });
          setStatus({ text: r.text });
          return { ok: true };
        },
        setPersonal: async (p) => {
          t.setPersonal(p);
          setStatus({ text: "Saved for this visit. These details clear when you close or reload the page." });
          return true;
        },
        journal,
        setEntry: (n, e) => {
          const notes = Array.from(trip.notes, (s) => s ?? "");
          const spent = Array.from(trip.spent, (s) => s || 0);
          while (notes.length <= n) notes.push("");
          while (spent.length <= n) spent.push(0);
          notes[n] = e.note;
          spent[n] = (e.spent?.amount ?? 0) / 100;
          update({ notes, spent });
        },
        day: trip.day,
        setDay: (day) => {
          update({ day });
          setStatus(null);
        },
        today,
        now,
        start,
        setStart,
        audio: t.audio,
      }}
    >
      {children}
    </Context.Provider>
  );
}

type Initial = { plan: Itinerary; trip: Trip; personal: Personal; journal: Record<number, Entry>; sandbox: boolean };
// The signed-in trip. Every change goes to the server, which applies it again
// with its own rules and keeps the result.
export function SavedPlan({ id, initial, initialDay, children }: { id: string; initial: Initial; initialDay?: number; children: ReactNode }) {
  const [plan, setPlan] = useState(initial.plan);
  const [personal, setNeeds] = useState(initial.personal);
  const [journal, setJournal] = useState(initial.journal);
  const [status, setStatus] = useState<Store["status"]>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ op: Op; rev: number } | null>(null);
  const [chosen, setDay] = useState<number | null>(initialDay ?? null);
  const [start, setStart] = useState<Start>(null);
  const timers = useRef(new Map<number, number>());
  const sending = useRef(false);
  const trip: Trip = { ...initial.trip, itinerary: plan.rev ? plan : null };
  const { zones, today, now } = useClock(trip, plan);
  const ctx: Ctx = { trip, sandbox: initial.sandbox, personal, zones };

  const post = async (body: object) => {
    const r = await fetch("/api/trips/" + id + "/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    if (r.status >= 500) throw new Error("Server unavailable");
    return r.json();
  };
  async function send(op: Op, rev: number): Promise<Result> {
    if (sending.current) return { ok: false };
    sending.current = true;
    setBusy(true);
    setFailed(null);
    setStatus({ text: "Saving…" });
    try {
      const r = await post({ op, rev });
      if (r.stale) setPlan(r.stale);
      if (r.error) {
        setStatus({ text: r.error, bad: true });
        return { ok: false, approve: r.approve };
      }
      setPlan(r.plan);
      setStatus({ text: r.text });
      return { ok: true };
    } catch {
      // The change may or may not have arrived. Sending the same id again is safe.
      setFailed({ op, rev });
      setStatus({ text: "We couldn’t confirm that change. Your connection may be slow.", bad: true });
      return { ok: false };
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const saveEntry = (day: number, entry: Entry) =>
    post({ day, entry }).then(
      (r) => setStatus(r.error ? { text: r.error, bad: true } : { text: "Journal saved. Only you can see it." }),
      () => setStatus({ text: "Your journal entry isn’t saved yet. Edit it again when you’re back online.", bad: true }),
    );
  return (
    <Context.Provider
      value={{
        trip,
        plan,
        ctx,
        sandbox: initial.sandbox,
        saved: true,
        keeping: true,
        busy: busy || !!failed,
        status,
        retry: failed ? () => void send(failed.op, failed.rev) : null,
        act: (edit) => send({ ...edit, id: newId() }, plan.rev),
        setPersonal: async (p) => {
          setStatus({ text: "Saving…" });
          try {
            const r = await post({ personal: p });
            if (r.error) throw new Error(r.error);
            setNeeds(r.personal);
            setStatus({ text: "Saved. Only you can see where you’re staying and what you need." });
            return true;
          } catch {
            setStatus({ text: "We couldn’t save that. Check your connection and try again.", bad: true });
            return false;
          }
        },
        journal,
        setEntry: (n, e) => {
          setJournal((j) => ({ ...j, [n]: e }));
          window.clearTimeout(timers.current.get(n));
          timers.current.set(n, window.setTimeout(() => void saveEntry(n, e), 700));
        },
        day: chosen ?? Math.max(0, today),
        setDay: (n) => {
          setDay(n);
          if (!failed) setStatus(null);
        },
        today,
        now,
        start,
        setStart,
      }}
    >
      {children}
    </Context.Provider>
  );
}
