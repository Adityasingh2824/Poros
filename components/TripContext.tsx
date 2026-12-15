"use client";
import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  ReactNode,
} from "react";
import { AmbientSoundEngine } from "@/lib/audio";
import {
  type Destination,
  type Trip,
  place,
  defaults,
  days,
  departures,
} from "@/lib/travel";

type DialogName = "search" | "account" | "planner" | "trip" | null;
type TravelState = {
  trip: Trip;
  country: Destination;
  update: (data: Partial<Trip>) => void;
  select: (id: string) => void;
  dialog: DialogName;
  show: (name: DialogName) => void;
  name: string;
  setName: (name: string) => void;
  audio: React.RefObject<AmbientSoundEngine | null>;
  go: (id: string) => void;
  reset: () => void;
  saving: boolean;
};
const Context = createContext<TravelState | null>(null);
export function useTrip() {
  return useContext(Context)!;
}

export function TripProvider({ children }: { children: ReactNode }) {
  const [trip, setTrip] = useState<Trip>(defaults);
  type LocalPlan = Pick<
    Trip,
    | "day"
    | "checks"
    | "indoor"
    | "spent"
    | "notes"
    | "reminder"
    | "hotel"
    | "direct"
    | "passport"
  >;
  const plans = useRef<Record<string, LocalPlan>>({});
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(true);
  const [dialog, show] = useState<DialogName>(null);
  const audio = useRef<AmbientSoundEngine | null>(null);
  const country = place(trip.country);
  useEffect(() => {
    audio.current = new AmbientSoundEngine();
    const handleVisibility = () => audio.current?.visibility();
    document.addEventListener("visibilitychange", handleVisibility);
    try {
      const stored = JSON.parse(
        localStorage.getItem("poros-trip-v1") || "null",
      );
      if (
        stored?.trip &&
        stored.trip.from in departures &&
        Array.isArray(stored.trip.themes)
      ) {
        setTrip({ ...defaults, ...stored.trip });
        setName(stored.name || "");
        plans.current = stored.plans || {};
      }
    } catch {
      setSaving(false);
    }
    setReady(true);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      audio.current?.destroy();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(
        "poros-trip-v1",
        JSON.stringify({ name, trip, plans: plans.current }),
      );
    } catch {
      setSaving(false);
    }
  }, [trip, name, ready]);

  function update(data: Partial<Trip>) {
    setTrip((prev) => {
      const next = { ...prev, ...data };
      next.day = Math.min(next.day, days(next) - 1, 2);
      return next;
    });
  }
  function select(id: string) {
    if (country.id === id) return;
    const {
      day,
      checks,
      indoor,
      spent,
      notes,
      reminder,
      hotel,
      direct,
      passport,
    } = trip;
    plans.current[country.id] = {
      day,
      checks,
      indoor,
      spent,
      notes,
      reminder,
      hotel,
      direct,
      passport,
    };
    const next = plans.current[id] ?? {
      day: 0,
      checks: [],
      reminder: "",
      indoor: [],
      spent: [],
      notes: [],
      direct: false,
      hotel: false,
    };
    update({ ...next, country: id });
  }
  function go(id: string) {
    show(null);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(id);
        el?.scrollIntoView({ block: "start" });
        el?.focus({ preventScroll: true });
      }),
    );
  }
  const reset = () => {
    plans.current = {};
    setTrip(defaults);
    setName("");
    go("home");
  };
  return (
    <Context.Provider
      value={{
        trip,
        country,
        select,
        update,
        dialog,
        show,
        go,
        audio,
        name,
        setName,
        reset,
        saving,
      }}
    >
      {children}
    </Context.Provider>
  );
}
