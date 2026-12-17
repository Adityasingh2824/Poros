import regionData from "./countries.json" with { type: "json" };

export const regions: Record<string, string> = regionData;
export type Location = {
  id: string;
  name: string;
  code: string;
  kind: "country" | "city" | "airport" | "custom";
  detail?: string;
  disambiguate?: boolean;
};
export type GeoRow = [string, string, string, string, string];

export function normalize(s: string) {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const aliases: Record<string, string> = {
  US: "USA United States of America",
  GB: "UK Britain England Wales Scotland Northern Ireland",
  AE: "UAE Emirates",
  KR: "Korea Republic of Korea",
  TR: "Turkey",
  CI: "Ivory Coast",
  CZ: "Czech Republic",
  NL: "Holland",
  VN: "Viet Nam",
  HK: "Hong Kong",
  TW: "Taiwan",
  MM: "Burma",
  CV: "Cape Verde",
  CD: "DRC DR Congo",
  PS: "Palestine",
  CH: "Switzerland Suisse Schweiz Svizzera",
  DE: "Deutschland",
  JP: "Nippon 日本",
  CN: "中国",
  IN: "भारत",
  BR: "Brasil",
  ES: "España",
  IT: "Italia",
};
const knownNames: Record<string, string> = {
  g1261481: "Delhi",
  g1275339: "Bombay",
  g1277333: "Bangalore",
  g5128581: "NYC New York",
  g2659811: "Lucerne",
  g1622846: "Bali",
  g1850147: "東京",
  g2988507: "Paris",
  g2643743: "London",
  g3169070: "Roma",
  g1609350: "กรุงเทพมหานคร",
};
export const countries: Location[] = Object.entries(regions)
  .map(([code, name]) => ({
    id: "c" + code,
    name,
    code,
    kind: "country" as const,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));
export function countryByCode(code: string) {
  return countries.find((p) => p.code === code);
}
export function customPlace(name: string, code: string): Location {
  return {
    id: "u" + code + "-" + normalize(name),
    name: name.trim(),
    code,
    kind: "custom",
  };
}
export function locationLabel(p: Location) {
  if (p.kind === "country") return p.name;
  if (p.kind === "airport")
    return p.detail + " / " + p.name + ", " + regions[p.code];
  return shortPlace(p) + ", " + regions[p.code];
}
export function shortPlace(p: Location) {
  if (p.kind === "airport") return p.detail || p.name;
  return p.disambiguate && p.detail ? p.name + ", " + p.detail : p.name;
}
type RecordEntry = {
  place: Location;
  title: string;
  alt: string;
  code: string;
  region: string;
};
function entry(place: Location, other: string): RecordEntry {
  return {
    place,
    title: normalize(place.name),
    alt: normalize(other),
    code:
      place.kind === "country"
        ? place.code.toLowerCase()
        : place.kind === "airport"
          ? place.detail!.toLowerCase()
          : "",
    region: normalize(regions[place.code] + " " + (place.detail ?? "")),
  };
}
const countryIndex = countries.map((p) => entry(p, aliases[p.code] || ""));
export function indexLocations(rows: GeoRow[]) {
  const entries: RecordEntry[] = [];
  const cities = new Map<string, Location>();
  for (const [id, name, code, detail, alt] of rows) {
    if (!Object.hasOwn(regions, code)) continue;
    const airport = id.startsWith("a");
    const item = entry(
      { id, name, code, kind: airport ? "airport" : "city", detail },
      [alt, knownNames[id]].filter(Boolean).join(" "),
    );
    if (!airport) {
      const key = code + ":" + item.title;
      const first = cities.get(key);
      if (first) first.disambiguate = item.place.disambiguate = true;
      else cities.set(key, item.place);
    }
    entries.push(item);
  }
  return entries;
}
export type LocationIndex = ReturnType<typeof indexLocations>;
export function findLocations(
  query: string,
  index: LocationIndex = [],
  limit = 12,
) {
  const q = normalize(query);
  if (!q) return countries.slice(0, limit);
  const words = q.split(" ");
  const buckets: Location[][] = Array.from({ length: 7 }, () => []);
  const consider = ({ place, title, code, alt, region }: RecordEntry) => {
    let rank = 6;
    if (
      q === code ||
      (place.kind === "country" &&
        (q === "usa" || q === "uae" || q === "uk") &&
        alt.split(" ").includes(q))
    )
      rank = 0;
    else if (q === title) rank = 1;
    else if (alt && (alt === q || (" " + alt + " ").includes(" " + q + " ")))
      rank = 2;
    else if (title.startsWith(q)) rank = 3;
    else if (alt.startsWith(q) || title.includes(" " + q)) rank = 4;
    else if (
      words.length > 1 &&
      words.every(
        (w) => title.includes(w) || region.includes(w) || alt.includes(w),
      )
    )
      rank = 5;
    else if (q.length < 3 || (!title.includes(q) && !alt.includes(q))) return;
    if (buckets[rank].length < limit) buckets[rank].push(place);
  };
  countryIndex.forEach(consider);
  index.forEach(consider);
  return buckets.flat().slice(0, limit);
}

// Share a single deferred request across all pickers. Retry after a failure.
let loading: Promise<LocationIndex> | undefined;
export function loadLocations() {
  return (loading ??= fetch("/places-index.json", { cache: "force-cache" })
    .then(async (r) => {
      if (!r.ok) throw Error("Place list unavailable");
      return indexLocations(await r.json());
    })
    .catch((error) => {
      loading = undefined;
      throw error;
    }));
}
