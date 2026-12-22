import { assess, sandboxRules, type Facts, type Journey, type Coverage, type Rule } from "../coverage.ts";

// These independent, fictional form approvals do not expand the public coverage registry.
export const editions = ["2026-A", "2026-B"] as const;
type Edition = (typeof editions)[number];
const approvedRoutes = [
  ["CA-IN", "visitor"],
  ["CA-BR", "evisa"],
  ["CA-CA", "personal"],
  ["GB-IN", "visitor"],
  ["GB-BR", "evisa"],
  ["GB-CA", "personal"],
  ["RW-IN", "visitor"],
  ["RW-BR", "evisa"],
  ["RW-CA", "personal"],
] as const;
const maps = approvedRoutes.flatMap(([prefix, category]) =>
  ["tour", "visit"].flatMap((purpose) =>
    editions.map((edition) => ({
      route: prefix + "-" + purpose,
      category,
      language: "en",
      edition,
      owner: "Poros forms desk (simulation)",
      reviewed: "2026-12-18",
      reviewBy: "2027-12-18",
      source: "Fictional register / " + prefix + "-" + purpose + " / " + edition,
      ruleVersion: 1,
      dateFormat: edition === "2026-A" ? "DD/MM/YYYY" : "YYYY-MM-DD",
      host: purpose === "visit",
      mandatory: category === "personal",
      allowPackage: category !== "personal" && !prefix.startsWith("RW-"),
      codes:
        edition === "2026-A"
          ? ["A1", "A2", "A3", "B1", "B2", "B3", "B4", "B5", "B6", "C1", "C2", "D1"]
          : ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"],
    })),
  ),
);
export type FieldMap = (typeof maps)[number];
export function fieldMap(
  coverage: Pick<Coverage, "kind" | "evidence" | "permissions">,
  edition: string,
  language = "en",
  today = new Date().toISOString().slice(0, 10),
) {
  const eligible = maps.filter(
    (m) =>
      m.route === coverage.evidence?.id &&
      m.ruleVersion === coverage.evidence.version &&
      m.category === coverage.kind &&
      m.language === language &&
      m.edition === edition &&
      m.reviewed <= today &&
      today < m.reviewBy,
  );
  if (eligible.length !== 1 || !coverage.permissions.preparation || !coverage.permissions.review) return null;
  return eligible[0];
}

// Separate test destination, available only by explicit choice on the paid Nairobi
// exercise. Never treat a transit stop as an application or mutate the group route.
export const sideRules: Rule[] = sandboxRules
  .filter((r) => r.id.startsWith("CA-") && r.permissions.preparation)
  .map((r) => ({
    ...r,
    id: "RW-" + r.id.slice(3),
    route: ["KE:g184745", "RW:g202061"],
    transit: [],
    minDays: 2,
    maxDays: 2,
    source: "Fictional exercise / P4-RW",
    permissions: { ...r.permissions, filing: false, tracking: false },
    channels: [],
    actions: ["Check the private practice form."],
  }));
export function sideVisit(j: Journey, facts: Facts) {
  if (j.to?.code !== "KE" || j.to.id !== "g184745" || Date.parse(j.end) - Date.parse(j.start) < 2 * 86400000)
    return null;
  const journey: Journey = {
    from: j.to,
    to: { id: "g202061", kind: "city", name: "Kigali", code: "RW" },
    stops: [],
    start: new Date(Date.parse(j.end) - 86400000).toISOString().slice(0, 10),
    end: j.end,
  };
  const sideFacts: Facts = { ...facts, transit: [], existingPermission: "no" };
  return { journey, facts: sideFacts, coverage: assess(journey, sideFacts, sideRules) };
}

export const examples = {
  passport: [
    "identity",
    "Passport extract",
    "Given names=Inês María",
    "Family name=de Sousa Lima",
    "Birth=1992-04-23",
  ],
  conflict: [
    "invitation",
    "Invitation · conflicting name",
    "Family name=de Sousa Lopes",
    "Host=12 Allée des Lilas, Apt 4",
  ],
  correction: [
    "invitation",
    "Correction · name still differs",
    "Family name=de Sousa",
    "Host=14 Allée des Lilas, Apt 4",
  ],
  match: [
    "invitation",
    "Invitation · matching name",
    "Family name=de Sousa Lima",
    "Host=16 Allée des Lilas, Apt 4",
  ],
  unclear: ["identity", "Unclear extract", "Given names=?", "Family name=?", "Birth=?"],
  blocked: ["identity", "Blocked scan test", "SIMULATED SCAN FAILURE"],
} as const;
export type Example = keyof typeof examples;
export type Kind = "identity" | "invitation";
export function sampleText(key: Example) {
  const [kind, , ...lines] = examples[key];
  return ["POROS FICTIONAL / " + kind, ...lines, ""].join("\n");
}
export type Claim = { value: string; source: string };
export type Claims = Partial<Record<"given" | "family" | "birth" | "guest" | "host", Claim>>;
export function extractClaims(kind: Kind, version: number, text: string): Claims {
  const lines = text.split("\n");
  function read(index: number, key: string) {
    if (!lines[index]?.startsWith(key + "=")) return;
    const value = lines[index].slice(key.length + 1);
    if (!value || value === "?") return;
    return {
      value,
      source: (kind === "identity" ? "Passport" : "Invitation") + " v" + version + " · p1, line " + (index + 1),
    };
  }
  return kind === "identity"
    ? { given: read(1, "Given names"), family: read(2, "Family name"), birth: read(3, "Birth") }
    : { guest: read(1, "Family name"), host: read(2, "Host") };
}

const validDate = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const addressChoices = ["Use the invitation", "16 Allée des Lilas, Apt 4", "16 Allée des Lilas, Apt 4B"];
export type Answers = { address?: string; declaration?: boolean };
export function populate(map: FieldMap, j: Journey, f: Facts, c: Claims, a: Answers) {
  const date = (s: string) =>
    validDate(s) ? (map.dateFormat === "DD/MM/YYYY" ? s.split("-").reverse().join("/") : s) : "";
  const rows: { id: string; label: string; value: string; source: string }[] = [];
  function add(index: number, label: string, value?: string, source = "Traveler · trip details") {
    rows.push({ id: map.codes[index], label, value: value ?? "", source: value ? source : "Needs evidence" });
  }
  add(0, "Given names", c.given?.value, c.given?.source);
  add(1, "Family name", c.family?.value, c.family?.source);
  add(2, "Date of birth", c.birth && c.birth.value < j.start ? date(c.birth.value) : "", c.birth?.source);
  add(3, "Passport issuer", f.passport);
  add(4, "Nationality", f.nationality);
  add(5, "Residence", f.residence);
  add(6, "Visit purpose", f.purpose);
  add(7, "Arrival", date(j.start), "Confirmed itinerary");
  add(8, "Departure", j.end >= j.start ? date(j.end) : "", "Confirmed itinerary");
  if (map.host) {
    add(9, "Invited family name", c.guest?.value, c.guest?.source);
    add(
      10,
      "Host address",
      c.host && (a.address || c.host.value),
      a.address ? "Traveler correction" : c.host?.source,
    );
  }
  add(11, "Personal declaration", a.declaration ? "Confirmed" : "Pending", "Traveler only");
  const missing = rows.filter((r) => !r.value).map((r) => r.label);
  const conflict = !!(map.host && c.guest && c.family && c.guest.value.normalize() !== c.family.value.normalize());
  return { rows, missing, conflict };
}
export function changedFields(
  previous: ReturnType<typeof populate>["rows"],
  next: ReturnType<typeof populate>["rows"],
) {
  return next
    .filter((row) => previous.some((p) => p.label === row.label && p.value !== row.value))
    .map((row) => row.label);
}
export type FormEdition = Edition;
