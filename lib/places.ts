import { sampleFor, type Destination, type Theme } from "./travel.ts";
import type { Location } from "./geo.ts";

// Places the planner may suggest. Two kinds of record exist today.
//   sample     Real places in the ten illustrated cities, with approximate map
//              positions and planning allowances. Hours, prices and access have
//              not been checked, so they are always shown as unknown.
//   simulated  Fictional venues for test mode, with hours, closures and prices.
// Any other city has no records. The planner leaves open time there and never
// borrows places from somewhere else.
export type Money = { amount: number; currency: string };
export type Point = [number, number];
export type Place = {
  id: string;
  name: string;
  kind: "sight" | "indoor" | "outdoor" | "food";
  themes: Theme[];
  point: Point;
  minutes: number;
  cost: Money;
  // Opening and closing time by weekday from Sunday. Null when not checked.
  hours: ([string, string] | null)[] | null;
  closed: string[];
  vegetarian: boolean;
  access: "step-free" | "steps" | "unknown";
  state: "sample" | "simulated";
};
export const recordNote = {
  sample: "Sample place. Hours, prices and access aren’t checked.",
  simulated: "Fictional place for testing.",
} as const;

// Planning allowances in US cents per person. These are not ticket prices.
const allowance = { sight: 800, indoor: 2000, outdoor: 500, food: 1200 };
type SampleRow = [string, Place["kind"], Theme, number, number, number];
const samples: Record<string, SampleRow[]> = {
  japan: [
    ["Sensō-ji temple", "sight", "Culture", 35.7148, 139.7967, 75],
    ["Ueno Park", "outdoor", "Nature", 35.7156, 139.7745, 90],
    ["Meiji Shrine", "sight", "Culture", 35.6764, 139.6993, 75],
    ["Tokyo National Museum", "indoor", "Culture", 35.7188, 139.7765, 120],
    ["Shinjuku Gyoen", "outdoor", "Nature", 35.6852, 139.71, 90],
    ["Imperial Palace East Gardens", "outdoor", "Nature", 35.6859, 139.757, 75],
    ["Tsukiji Outer Market", "sight", "Food", 35.6655, 139.7707, 75],
    ["Yanaka", "outdoor", "Culture", 35.725, 139.768, 90],
    ["Vegetable tempura and soba", "food", "Food", 35.7118, 139.7945, 60],
    ["Vegetarian café near Ueno", "food", "Food", 35.709, 139.774, 60],
  ],
  italy: [
    ["The Colosseum", "sight", "Culture", 41.8902, 12.4922, 120],
    ["Villa Borghese", "outdoor", "Nature", 41.9142, 12.4923, 90],
    ["Piazza Navona", "sight", "Culture", 41.8992, 12.4731, 60],
    ["Capitoline Museums", "indoor", "Culture", 41.893, 12.4826, 120],
    ["Pantheon", "sight", "Culture", 41.8986, 12.4769, 60],
    ["Trastevere", "outdoor", "Food", 41.8897, 12.4692, 90],
    ["Trevi Fountain", "sight", "Culture", 41.9009, 12.4833, 45],
    ["Campo de’ Fiori", "sight", "Food", 41.8956, 12.4722, 60],
    ["Cacio e pepe in Monti", "food", "Food", 41.895, 12.4935, 75],
    ["Vegetarian lunch in Trastevere", "food", "Food", 41.889, 12.47, 75],
  ],
  indonesia: [
    ["Ubud Palace", "sight", "Culture", -8.5066, 115.2625, 60],
    ["Campuhan Ridge", "outdoor", "Nature", -8.503, 115.2545, 90],
    ["Tegallalang terraces", "outdoor", "Nature", -8.4312, 115.2793, 90],
    ["Neka Art Museum", "indoor", "Culture", -8.4937, 115.251, 90],
    ["Ubud Market", "sight", "Food", -8.507, 115.2628, 60],
    ["Sacred Monkey Forest", "outdoor", "Nature", -8.5188, 115.2585, 90],
    ["Goa Gajah", "sight", "Culture", -8.5234, 115.2872, 75],
    ["Agung Rai Museum of Art", "indoor", "Culture", -8.5223, 115.2664, 90],
    ["Gado-gado at a local warung", "food", "Food", -8.508, 115.264, 60],
    ["Vegetarian café near Ubud Palace", "food", "Food", -8.5058, 115.2608, 60],
  ],
  france: [
    ["The Eiffel Tower", "sight", "Culture", 48.8584, 2.2945, 120],
    ["Luxembourg Gardens", "outdoor", "Nature", 48.8462, 2.3372, 75],
    ["Montmartre", "outdoor", "Culture", 48.8867, 2.3431, 90],
    ["Musée d’Orsay", "indoor", "Culture", 48.86, 2.3266, 120],
    ["The Louvre", "indoor", "Culture", 48.8606, 2.3376, 150],
    ["Île de la Cité", "sight", "Culture", 48.855, 2.347, 75],
    ["Le Marais", "outdoor", "Food", 48.857, 2.359, 90],
    ["Canal Saint-Martin", "outdoor", "Nature", 48.871, 2.365, 75],
    ["A buckwheat galette", "food", "Food", 48.842, 2.3235, 60],
    ["Vegetarian lunch in Le Marais", "food", "Food", 48.8575, 2.3575, 60],
  ],
  switzerland: [
    ["Chapel Bridge", "sight", "Culture", 47.0517, 8.3076, 45],
    ["Lake Lucerne", "outdoor", "Nature", 47.053, 8.316, 90],
    ["The old town", "outdoor", "Culture", 47.0525, 8.305, 75],
    ["Swiss Museum of Transport", "indoor", "Culture", 47.053, 8.3359, 150],
    ["Lion Monument", "sight", "Culture", 47.0584, 8.3107, 45],
    ["Musegg Wall", "outdoor", "Culture", 47.055, 8.303, 75],
    ["Golden potato rösti", "food", "Food", 47.052, 8.306, 60],
    ["Vegetarian lunch in the old town", "food", "Food", 47.0522, 8.3045, 60],
  ],
  thailand: [
    ["Wat Arun", "sight", "Culture", 13.7437, 100.4889, 75],
    ["Lumphini Park", "outdoor", "Nature", 13.7314, 100.5414, 75],
    ["The flower market", "sight", "Culture", 13.7415, 100.4965, 60],
    ["Bangkok National Museum", "indoor", "Culture", 13.7576, 100.4922, 120],
    ["Wat Pho", "sight", "Culture", 13.7465, 100.493, 75],
    ["The Grand Palace", "sight", "Culture", 13.75, 100.4913, 120],
    ["Yaowarat Road", "outdoor", "Food", 13.7403, 100.51, 90],
    ["Jim Thompson House", "indoor", "Culture", 13.7493, 100.5283, 75],
    ["Basil tofu and rice", "food", "Food", 13.7445, 100.4945, 60],
    ["Vegetarian lunch near Yaowarat", "food", "Food", 13.741, 100.508, 60],
  ],
  australia: [
    ["Sydney Opera House", "sight", "Culture", -33.8568, 151.2153, 90],
    ["Bondi Beach", "outdoor", "Beaches", -33.8908, 151.2743, 120],
    ["The Rocks", "outdoor", "Culture", -33.8599, 151.209, 75],
    ["Art Gallery of New South Wales", "indoor", "Culture", -33.8688, 151.2173, 120],
    ["Royal Botanic Garden", "outdoor", "Nature", -33.8642, 151.2166, 90],
    ["Barangaroo Reserve", "outdoor", "Nature", -33.857, 151.201, 60],
    ["Darling Harbour", "outdoor", "Food", -33.8748, 151.199, 75],
    ["A garden picnic by the harbor", "food", "Food", -33.8625, 151.2165, 60],
    ["Vegetarian lunch near The Rocks", "food", "Food", -33.8612, 151.208, 60],
  ],
  singapore: [
    ["Gardens by the Bay", "outdoor", "Nature", 1.2816, 103.8636, 120],
    ["Kampong Glam", "outdoor", "Culture", 1.302, 103.859, 75],
    ["Singapore Botanic Gardens", "outdoor", "Nature", 1.3138, 103.8159, 90],
    ["National Gallery Singapore", "indoor", "Culture", 1.2902, 103.8515, 120],
    ["Chinatown", "outdoor", "Food", 1.2835, 103.844, 75],
    ["Little India", "outdoor", "Food", 1.3066, 103.8518, 75],
    ["Fort Canning Park", "outdoor", "Nature", 1.295, 103.846, 60],
    ["East Coast Park", "outdoor", "Beaches", 1.301, 103.912, 90],
    ["Vegetarian laksa at a hawker centre", "food", "Food", 1.2837, 103.8455, 60],
    ["Vegetarian lunch in Little India", "food", "Food", 1.3062, 103.8525, 60],
  ],
  uae: [
    ["Dubai Creek", "outdoor", "Culture", 25.265, 55.3, 75],
    ["Kite Beach", "outdoor", "Beaches", 25.1646, 55.2068, 120],
    ["Al Fahidi", "sight", "Culture", 25.2637, 55.2995, 75],
    ["Etihad Museum", "indoor", "Culture", 25.2414, 55.268, 90],
    ["Gold Souk", "sight", "Culture", 25.2697, 55.2963, 60],
    ["Jumeirah Mosque", "sight", "Culture", 25.2338, 55.2653, 60],
    ["Al Seef", "outdoor", "Food", 25.259, 55.305, 75],
    ["Falafel and fresh flatbread", "food", "Food", 25.262, 55.298, 45],
    ["Vegetarian lunch in Al Seef", "food", "Food", 25.2595, 55.3045, 60],
  ],
  greece: [
    ["The Acropolis", "sight", "Culture", 37.9715, 23.7267, 120],
    ["Plaka", "outdoor", "Culture", 37.9725, 23.73, 75],
    ["The ancient Agora", "sight", "Culture", 37.975, 23.7225, 75],
    ["Acropolis Museum", "indoor", "Culture", 37.9684, 23.7285, 120],
    ["National Garden", "outdoor", "Nature", 37.973, 23.738, 60],
    ["Mount Lycabettus", "outdoor", "Nature", 37.9819, 23.7431, 90],
    ["Monastiraki", "outdoor", "Food", 37.9763, 23.7258, 75],
    ["Stuffed vine leaves in Plaka", "food", "Food", 37.9728, 23.7305, 60],
    ["Vegetarian lunch near Monastiraki", "food", "Food", 37.977, 23.7265, 60],
  ],
};
export const placeId = (city: string, name: string) =>
  city + ":" + name.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase();
function samplePlaces(d: Destination): Place[] {
  return (samples[d.id] ?? []).map(([name, kind, theme, lat, lng, minutes]) => ({
    id: placeId(d.id, name),
    name,
    kind,
    themes: [theme],
    point: [lat, lng],
    minutes,
    cost: { amount: allowance[kind], currency: "USD" },
    hours: null,
    closed: [],
    vegetarian: kind === "food" && name.includes("Vegetarian"),
    access: "unknown",
    state: "sample",
  }));
}

// Fictional Auckland venues for the rehearsal. Every name carries "(test)".
const week = (open: string, close: string, shut: number[] = []) =>
  Array.from({ length: 7 }, (_, i): [string, string] | null => (shut.includes(i) ? null : [open, close]));
type TestRow = [string, Place["kind"], Theme[], number, number, number, number, Place["hours"], Place["access"], string[]?];
const testRows: TestRow[] = [
  ["Harbour Museum", "indoor", ["Culture"], -36.8415, 174.764, 105, 2400, week("10:00", "17:00", [1]), "step-free"],
  ["Waterfront Walk", "outdoor", ["Nature", "Beaches"], -36.8398, 174.756, 75, 0, week("00:00", "23:59"), "step-free"],
  ["Volcano Garden", "outdoor", ["Nature"], -36.8772, 174.7645, 90, 800, week("09:00", "18:00"), "steps"],
  ["Family Aquarium", "indoor", ["Nature"], -36.846, 174.8175, 120, 3900, week("09:30", "17:00"), "step-free", ["2027-05-15"]],
  ["Printmakers’ Gallery", "indoor", ["Culture"], -36.8512, 174.7663, 75, 1500, week("10:00", "16:00", [0, 1]), "step-free"],
  ["Sunday Craft Market", "sight", ["Food", "Culture"], -36.8555, 174.748, 75, 0, week("08:00", "14:00", [1, 2, 3, 4, 5, 6]), "step-free"],
  ["Black Sand Lookout", "outdoor", ["Beaches", "Nature"], -36.852, 174.772, 60, 0, week("07:00", "20:00"), "unknown"],
  ["Old Tram Depot", "sight", ["Culture"], -36.8668, 174.728, 90, 1900, week("10:00", "16:30"), "step-free"],
  ["Fern House", "indoor", ["Nature"], -36.859, 174.7745, 60, 600, week("09:00", "17:00"), "step-free"],
  ["Ferry Pier Stories", "sight", ["Culture"], -36.843, 174.7672, 60, 1200, week("09:00", "19:00"), "step-free"],
  ["Pine Hill Playground", "outdoor", ["Nature"], -36.862, 174.7585, 75, 0, week("07:00", "20:00"), "step-free"],
  ["Children’s Story Room", "indoor", ["Culture"], -36.8532, 174.7628, 60, 1000, week("10:00", "17:00"), "step-free"],
  ["Little Beach", "outdoor", ["Beaches"], -36.8465, 174.748, 90, 0, week("07:00", "20:00"), "unknown"],
  ["Night Observatory", "indoor", ["Nature", "Culture"], -36.9062, 174.777, 90, 2200, week("12:00", "22:00", [1, 2]), "steps"],
  ["Garden Table", "food", ["Food"], -36.8452, 174.7652, 60, 2600, week("11:00", "21:00"), "step-free"],
  ["Green Bowl", "food", ["Food"], -36.8498, 174.7641, 45, 2400, week("11:00", "16:00", [0]), "step-free"],
  ["Pier Chowder", "food", ["Food"], -36.8425, 174.767, 60, 3200, week("11:30", "21:00"), "step-free"],
  ["Hillside Dumplings", "food", ["Food"], -36.8622, 174.761, 60, 2100, week("11:00", "20:00"), "unknown"],
];
const auckland: Place[] = testRows.map(([name, kind, themes, lat, lng, minutes, amount, hours, access, closed = []]) => ({
  id: placeId("test-akl", name),
  name: name + " (test)",
  kind,
  themes,
  point: [lat, lng],
  minutes,
  cost: { amount, currency: "NZD" },
  hours,
  closed,
  vegetarian: ["Garden Table", "Green Bowl", "Hillside Dumplings"].includes(name),
  access,
  state: "simulated",
}));

export function catalog(at: Location | null, sandbox: boolean): Place[] {
  if (!at) return [];
  if (sandbox && at.id === "g2193733") return auckland;
  const d = sampleFor(at);
  return d ? samplePlaces(d) : [];
}
// Finds a saved stop again, but only within the records for its own city.
export const findPlace = (at: Location | null, sandbox: boolean, id?: string) =>
  id ? catalog(at, sandbox).find((p) => p.id === id) : undefined;

// Currencies offered in the planner. "Dollar" currencies need a follow-up
// question when a traveler writes only "$".
const local: Record<string, string> = {
  US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", SG: "SGD", HK: "HKD", TW: "TWD", FJ: "FJD", JM: "JMD",
  JP: "JPY", IT: "EUR", FR: "EUR", GR: "EUR", DE: "EUR", ES: "EUR", PT: "EUR", IE: "EUR", NL: "EUR", AT: "EUR",
  ID: "IDR", CH: "CHF", TH: "THB", AE: "AED", GB: "GBP", IN: "INR", KE: "KES", BR: "BRL", MX: "MXN",
};
const dollars = ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "TWD", "FJD", "JMD", "MXN"];
export const localCurrency = (code: string) => local[code] ?? "USD";
export const ambiguousDollar = (code: string) => {
  const c = localCurrency(code);
  return c !== "USD" && dollars.includes(c) ? c : null;
};
export const currencies = [...new Set(["USD", ...Object.values(local)])];
const digits = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
export const toMinor = (n: number, currency: string) => Math.round(n * 10 ** digits(currency));
export const showMoney = ({ amount, currency }: Money) => {
  const d = digits(currency);
  const whole = amount % 10 ** d === 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : d,
    maximumFractionDigits: whole ? 0 : d,
  }).format(amount / 10 ** d);
};
export type Rate = { currency: string; perUsd: number; on: string; by: "you" | "simulated" };
// No live exchange rates exist. Test mode has one fictional rate. Travelers can
// enter their own, and anything without a rate stays in its own currency.
export const testRate: Rate = { currency: "NZD", perUsd: 1.6, on: "2026-12-18", by: "simulated" };
export function toUsd(m: Money, rate: Rate | null) {
  if (m.currency === "USD") return m.amount;
  if (!rate || rate.currency !== m.currency) return m.amount === 0 ? 0 : null;
  return Math.round((m.amount / 10 ** digits(m.currency) / rate.perUsd) * 100);
}
