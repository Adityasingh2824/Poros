"use client";
import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { AmbientSoundEngine } from "@/lib/audio";
import {
  type Card,
  type Destination,
  type Trip,
  type Traveler,
  sampleFor,
  place,
  destinations,
  routeIssue,
} from "@/lib/travel";
import {
  initial,
  changeDraft,
  editPerson,
  readDraft,
  saveDraft,
  confirmLegacy,
  type Draft,
} from "@/lib/draft";
import { noNeeds, type Personal } from "@/lib/itinerary";
import { shortPlace } from "@/lib/geo";

type DialogName =
  | "search"
  | "account"
  | "planner"
  | "travelers"
  | "trip"
  | "ideas"
  | "preferences"
  | "dates"
  | null;
export type Field = "from" | "to" | number;
type TravelState = {
  trip: Trip;
  sample?: Destination;
  card: Card;
  deck: Card[];
  update: (data: Partial<Trip>) => void;
  select: (id: string) => void;
  dialog: DialogName;
  show: (name: DialogName) => void;
  field: Field;
  pick: (field: Field) => void;
  person: number;
  setPerson: (n: number) => void;
  editTraveler: (data: Partial<Traveler>) => void;
  confirm: Draft["confirm"];
  accept: (use: boolean) => void;
  account: AccountState;
  audio: React.RefObject<AmbientSoundEngine | null>;
  go: (id: string) => void;
  reset: () => void;
  saving: boolean;
  // Where the traveler stays and what they need. Kept in this tab, never stored.
  personal: Personal;
  setPersonal: (p: Personal) => void;
};
// Who is signed in, read from the server. Null until known.
export type AccountState = { available: boolean; sandbox: boolean; name: string; staff: boolean; signedIn: boolean } | null;
const Context = createContext<TravelState | null>(null);
export function useTrip() {
  return useContext(Context)!;
}

export function TripProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(initial);
  const { trip, confirm } = draft;
  const [account, setAccount] = useState<AccountState>(null);
  const [preview, setPreview] = useState("");
  const [personal, setPersonal] = useState(noNeeds);
  const [active, setPerson] = useState(0);
  const person = Math.min(active, trip.people - 1);
  const [field, setField] = useState<Field>("to");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(true);
  const [dialog, setDialog] = useState<DialogName>(null);
  const audio = useRef<AmbientSoundEngine | null>(null);
  const sample = sampleFor(trip.to);
  const selected: Card | undefined = trip.to
    ? sample
      ? { ...sample, name: trip.to.name }
      : { id: "world", name: shortPlace(trip.to), code: trip.to.code }
    : undefined;
  const deck =
    selected?.id === "world"
      ? [...destinations.slice(0, 5), selected, ...destinations.slice(5)]
      : destinations.map((d) => (d.id === selected?.id ? selected : d));
  const card =
    deck.find((d) => d.id === (preview || selected?.id)) ??
    selected ??
    place("japan")!;
  useEffect(() => {
    audio.current = new AmbientSoundEngine();
    const handleVisibility = () => audio.current?.visibility();
    document.addEventListener("visibilitychange", handleVisibility);
    try {
      const current = localStorage.getItem("poros-trip-v2");
      const raw = current ?? localStorage.getItem("poros-trip-v1");
      if (raw) setDraft(readDraft(raw, !current));
    } catch {
      setSaving(false);
    }
    setReady(true);
    fetch("/api/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => a && setAccount(a))
      .catch(() => setAccount({ available: false, sandbox: false, name: "", staff: false, signedIn: false }));
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      audio.current?.destroy();
    };
  }, []);
  useEffect(() => {
    if (!ready || !saving) return;
    try {
      localStorage.setItem("poros-trip-v2", saveDraft(draft));
      localStorage.removeItem("poros-trip-v1");
    } catch {
      setSaving(false);
    }
  }, [draft, ready, saving]);

  function update(data: Partial<Trip>) {
    if ("to" in data) {
      setPreview("");
      setPersonal((p) => ({ ...p, stay: null }));
    }
    if (data.people) setPerson((i) => Math.min(i, data.people! - 1));
    setDraft((prev) => changeDraft(prev, data));
  }
  function show(name: DialogName) {
    if (name === "search") setField("to");
    if (name === "planner" || name === "trip" || name === "travelers") {
      if (trip.to) setPreview("");
      if (routeIssue(trip)) name = "planner";
    }
    setDialog(name);
  }
  function pick(f: Field) {
    setField(f);
    setDialog("search");
  }
  function editTraveler(data: Partial<Traveler>) {
    setDraft((prev) => editPerson(prev, person, data));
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
    setPerson(0);
    setPreview("");
    setPersonal(noNeeds);
    setDraft(initial);
    go("home");
  };
  return (
    <Context.Provider
      value={{
        trip,
        card,
        deck,
        sample,
        update,
        select: setPreview,
        dialog,
        show,
        field,
        pick,
        person,
        setPerson,
        editTraveler,
        confirm,
        accept: (use) => {
          setPreview("");
          setDraft((prev) => confirmLegacy(prev, use));
        },
        go,
        audio,
        account,
        reset,
        saving,
        personal,
        setPersonal,
      }}
    >
      {children}
    </Context.Provider>
  );
}
