import type { Location } from "./geo.ts";
import type { Traveler, Trip } from "./travel.ts";

// No place, postcard, nationality or passport grants a service on its own.
export type Journey = Pick<Trip, "from" | "to" | "stops" | "start" | "end">;
export type Facts = Pick<
  Traveler,
  "passport" | "docType" | "nationality" | "residence" | "purpose" | "existingPermission" | "transit"
>;
export type Permissions = {
  guidance: boolean;
  preparation: boolean;
  review: boolean;
  filing: boolean;
  tracking: boolean;
};
export type Evidence = {
  id: string;
  version: number;
  source: string;
  owner: string;
  reviewed: string;
  reviewBy: string;
  effective: string;
  through: string;
};
export type Channel = Evidence & {
  recipient: string;
  steps: string;
  timing: string;
  extraMinor: number;
  currency: "USD";
};
export const outcomes = {
  visitor: "Visitor visa",
  evisa: "eVisa",
  authorization: "Travel authorization",
  exempt: "Visa-free visit",
  personal: "Mandatory personal step",
  missing: "More details needed",
  unverified: "Coverage unverified",
  assessment: "Assessment needed",
};
export type Rule = Evidence & {
  route: string[];
  passport: string;
  document: string;
  nationality: string;
  residence: string;
  purpose: string;
  minDays: number;
  maxDays: number;
  transit: string[];
  existingPermission: "no" | "yes";
  kind: Exclude<keyof typeof outcomes, "missing" | "unverified" | "assessment">;
  actions: string[];
  permissions: Permissions;
  permissionsEvidence: Partial<Record<keyof Permissions, Evidence>>;
  channels: Channel[];
};
export const planningOnly: Permissions = {
  guidance: false,
  preparation: false,
  review: false,
  filing: false,
  tracking: false,
};

// Fictional test records only. Nothing here describes a country's actual rules.
// Revisions are explicit, including for individual filing channels.
const evidence = {
  version: 1,
  source: "Poros fictional exercise / P3-01",
  owner: "Sandbox operations",
  reviewed: "2026-12-18",
  reviewBy: "2027-12-18",
  effective: "2026-12-18",
  through: "2028-12-31",
};
const channels: Channel[] = [
  {
    ...evidence,
    id: "harbor",
    recipient: "Harbor Desk (fictional)",
    steps: "Review the draft and sign in person.",
    timing: "3 test days",
    extraMinor: 0,
    currency: "USD",
  },
  {
    ...evidence,
    id: "orchard",
    recipient: "Orchard Desk (fictional)",
    steps: "Attend a video identity check, then review the new draft.",
    timing: "5 test days",
    extraMinor: 0,
    currency: "USD",
  },
];
const prepared = { ...planningOnly, guidance: true, preparation: true, review: true };
const full = { ...prepared, filing: true, tracking: true };
const serviceNames = Object.keys(planningOnly) as (keyof Permissions)[];
function sandboxEvidence(scope: Permissions) {
  return Object.fromEntries(
    serviceNames
      .filter((name) => scope[name])
      .map((name) => [name, { ...evidence, id: "P3-01-" + name, source: "Fictional service register / " + name }]),
  );
}
const samplePaths: Pick<Rule, "passport" | "kind" | "actions" | "permissions" | "channels">[] = [
  {
    passport: "IN",
    kind: "visitor",
    actions: ["Check the visitor form and attend an appointment in person."],
    permissions: full,
    channels,
  },
  {
    passport: "PT",
    kind: "authorization",
    actions: ["Apply for the authorization yourself before departure."],
    permissions: { ...prepared, preparation: false },
    channels: [],
  },
  {
    passport: "BR",
    kind: "evisa",
    actions: ["Check the electronic application and sign it yourself."],
    permissions: full,
    channels: channels.slice(0, 1),
  },
  {
    passport: "NZ",
    kind: "exempt",
    actions: ["Complete the arrival card before landing. No visa application in this exercise."],
    permissions: { ...planningOnly, guidance: true },
    channels: [],
  },
  {
    passport: "CA",
    kind: "personal",
    actions: ["Visit the fictional service desk in person. Only you can submit the request."],
    permissions: { ...prepared, tracking: true },
    channels: [],
  },
];
export const sandboxRules: Rule[] = [
  { route: ["GB:g2643743", "FR:g2988507"], residence: "GB", transit: [] },
  { route: ["CA:g6167865", "QA:g290030", "KE:g184745"], residence: "CA", transit: ["airside"] },
].flatMap((path) =>
  ["Tourism", "Visiting family or friends"].flatMap((purpose) =>
    samplePaths.map((p): Rule => ({
      ...evidence,
      ...path,
      ...p,
      purpose,
      permissionsEvidence: sandboxEvidence(p.permissions),
      id: [path.residence, p.passport, purpose === "Tourism" ? "tour" : "visit"].join("-"),
      nationality: p.passport,
      document: "Ordinary passport",
      minDays: 1,
      maxDays: 30,
      existingPermission: "no",
      actions: [...p.actions, ...(purpose === "Tourism" ? [] : ["Confirm where you will stay with your host."])],
    })),
  ),
);
export const registry = (sandbox: boolean) => (sandbox ? sandboxRules : []);

export type Coverage = {
  kind: keyof typeof outcomes;
  actions: string[];
  permissions: Permissions;
  evidence?: Evidence;
  permissionsEvidence?: Rule["permissionsEvidence"];
  channels: Channel[];
};
const hold = (kind: "missing" | "unverified" | "assessment", ...actions: string[]): Coverage => ({
  kind,
  actions,
  permissions: planningOnly,
  channels: [],
});
const dateValid = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const current = (e: Evidence, today: string, j: Journey) =>
  !!e.id &&
  !!e.source?.trim() &&
  !!e.owner?.trim() &&
  Number.isInteger(e.version) &&
  e.version > 0 &&
  [e.effective, e.through, e.reviewed, e.reviewBy, today].every(dateValid) &&
  e.reviewed <= today &&
  today < e.reviewBy &&
  e.effective <= j.start &&
  j.end <= e.through;
const key = (p: Location | null) =>
  p && p.kind !== "custom" && p.id.startsWith({ city: "g", country: "c", airport: "a" }[p.kind])
    ? p.code + ":" + p.id
    : null;
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
function routeRules(j: Journey, rules: Rule[]) {
  const route = [j.from, ...j.stops, j.to].map(key);
  return rules.filter((r) => same(r.route, route));
}
export const askPermission = (j: Journey, rules: Rule[]) => routeRules(j, rules).length > 0;

export function assess(
  j: Journey,
  f: Facts,
  rules: Rule[],
  today = new Date().toISOString().slice(0, 10),
): Coverage {
  const missing = [
    !j.from && "departure",
    !j.to && "destination",
    (!j.start || !j.end) && "travel dates",
    !f.passport && "passport issuer",
    !f.docType && "document type",
    !f.nationality && "nationality",
    !f.residence && "residence",
    !f.purpose && "purpose",
    ...j.stops.map((s, i) => !f.transit[i] && "transit arrangements in " + s.name),
    askPermission(j, rules) && !f.existingPermission && "existing entry permission",
  ].filter(Boolean);
  if (missing.length) return hold("missing", "Still needed — " + missing.join(", ") + ".");
  if (!dateValid(j.start) || !dateValid(j.end) || j.start < today || j.end < j.start)
    return hold("assessment", "Check the travel dates before relying on entry advice.");
  if (f.nationality === "unknown" || f.transit.includes("unsure") || f.existingPermission === "unsure")
    return hold("assessment", "Confirm any uncertain answers with the issuing authority.");
  const duration = 1 + (Date.parse(j.end) - Date.parse(j.start)) / 86400000;
  const candidates = routeRules(j, rules).filter(
    (r) =>
      r.passport === f.passport &&
      r.document === f.docType &&
      r.nationality === f.nationality &&
      r.residence === f.residence &&
      r.purpose === f.purpose &&
      same(r.transit, f.transit) &&
      duration >= r.minDays &&
      duration <= r.maxDays &&
      r.existingPermission === f.existingPermission,
  );
  if (!candidates.length) {
    if (f.existingPermission === "yes")
      return hold("assessment", "Check whether your existing permission covers these dates, stops and activities.");
    return hold(
      "unverified",
      "We haven't verified this journey. Check entry and transit with the relevant authorities.",
    );
  }
  const matches = candidates.filter((r) => current(r, today, j));
  if (matches.length !== 1)
    return hold(
      "assessment",
      "A rule is out of date, incomplete or conflicting. Confirm the requirements before applying.",
    );
  const { id, version, source, owner, reviewed, reviewBy, effective, through, kind, actions, channels } =
    matches[0];
  const permissions = { ...planningOnly };
  const permissionsEvidence: Rule["permissionsEvidence"] = {};
  for (const name of serviceNames) {
    const proof = matches[0].permissionsEvidence?.[name];
    if (matches[0].permissions?.[name] === true && proof && current(proof, today, j)) {
      permissions[name] = true;
      permissionsEvidence[name] = proof;
    }
  }
  if (!permissions.guidance) return hold("assessment", "Entry guidance requires a current review.");
  const available = permissions.filing
    ? channels.filter((c) => current(c, today, j) && c.recipient && c.steps && c.timing)
    : [];
  return {
    kind,
    actions,
    evidence: { id, version, source, owner, reviewed, reviewBy, effective, through },
    permissions: { ...permissions, filing: available.length > 0 },
    permissionsEvidence,
    channels: available,
  };
}

export function serviceText(p: Permissions) {
  if (!p.guidance)
    return "Planning only. Entry guidance, preparation, review, filing and tracking are unavailable for this route.";
  const choices: [keyof Permissions, string][] = [
    ["guidance", "entry guidance"],
    ["preparation", "draft preparation"],
    ["review", "specialist review"],
    ["filing", "filing assistance"],
    ["tracking", "status tracking"],
  ];
  const list = (available: boolean) =>
    choices
      .filter(([k]) => p[k] === available)
      .map(([, label]) => label)
      .join(", ");
  return "Poros can provide " + list(true) + "." + (list(false) ? " Unavailable here — " + list(false) + "." : "");
}
