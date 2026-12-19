import type { Location } from "./geo.ts";

// Dates and clock times in named zones. Local values are written as
// "2027-05-12T05:30" and never depend on the zone of the server or browser.
export const validZone = (zone: unknown): zone is string => {
  if (typeof zone !== "string" || !zone || zone.length > 60) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
function wall(t: number, zone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(t).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const localNow = (zone: string, t = Date.now()) => wall(t, zone);
export function instant(local: string, zone: string) {
  const want = Date.parse(local + ":00Z");
  let t = want;
  for (let i = 0; i < 2; i++) t += want - Date.parse(wall(t, zone) + ":00Z");
  return t;
}
export const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const weekday = (date: string) => new Date(date).getUTCDay();
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(Math.round(m % 60)).padStart(2, "0");
export const duration = (m: number) =>
  (m >= 60 ? Math.floor(m / 60) + " hr" : "") + (m >= 60 && m % 60 ? " " : "") + (m % 60 || m < 60 ? (m % 60) + " min" : "");
export const dayName = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date));
export const zoneName = (zone: string, date: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(instant(date + "T12:00", zone))
    .find((p) => p.type === "timeZoneName")!.value;

type Zones = { countries: Record<string, string>; places: Record<string, string> };
let loading: Promise<Zones> | undefined;
// Prefills the zone from the local place list. Returns "" when a country has
// several zones and the place isn't listed, so the traveler chooses.
export async function findZone(p: Location) {
  loading ??= fetch("/place-zones.json", { cache: "force-cache" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Zones unavailable"))))
    .catch((e) => {
      loading = undefined;
      throw e;
    });
  const z = await loading;
  return z.countries[p.code] ?? Object.keys(z.places).find((k) => (" " + z.places[k] + " ").includes(" " + p.id + " ")) ?? "";
}
