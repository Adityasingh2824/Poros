import type { Channel, Coverage, Evidence } from "./coverage.ts";

// What a filing route may do. A route is looked up from the traveler's own
// verified coverage. A place, passport or reviewer never selects one.
export type Mode = "direct" | "partner" | "personal";
export type ProviderAction = "submit" | "status" | "appointments" | "evidence";
export type Step = { id: string; label: string };
export type Fee = { label: string; payee: string; amountMinor: number; currency: "USD"; terms: string };
export type FilingRoute = {
  id: string;
  version: number;
  mode: Mode;
  recipient: string;
  authority: string;
  actions: ProviderAction[];
  steps: Step[];
  fees: Fee[];
  timing: string;
  handoff: string;
  proof: string;
  evidence: Evidence;
  appointment?: { place: string; zone: string; instructions: string };
};
export const filingStates = {
  ready_for_review: "Ready for review",
  awaiting_personal: "Awaiting personal action",
  queued: "Approved · not sent yet",
  with_partner: "With specialist",
  unconfirmed: "Submission unconfirmed",
  filed: "Filed",
  info_requested: "More information requested",
  decided: "Official decision received",
  not_sent: "Confirmed not submitted",
  cancelled: "Approval cancelled",
  unavailable: "Filing unavailable",
};
export type FilingState = Exclude<keyof typeof filingStates, "ready_for_review" | "unavailable">;
export const modes: Record<Mode, string> = {
  direct: "Poros sends your approved application over a test connection.",
  partner: "A separately authorized filing partner receives your approved application and files it.",
  personal: "You complete this step yourself with the official service. Poros cannot do it for you.",
};

// Fictional register. Separate from the review scopes: being able to review an
// application says nothing about being able to file one.
const evidence: Evidence = {
  id: "P5-01",
  version: 1,
  source: "Poros fictional exercise / P5-01",
  owner: "Sandbox operations",
  reviewed: "2026-12-18",
  reviewBy: "2027-12-18",
  effective: "2026-12-18",
  through: "2028-12-31",
};
const authority = "Fictional Visa Authority";
const fee = (amountMinor: number): Fee => ({
  label: "Official application fee",
  payee: authority,
  amountMinor,
  currency: "USD",
  terms: "Paid by you directly. Not part of your pass. Refunds follow the authority's terms.",
});
const handling = (payee: string): Fee => ({
  label: "Filing service",
  payee,
  amountMinor: 0,
  currency: "USD",
  terms: "Included in your pass.",
});
const signature = { id: "signature", label: "Read and sign the application yourself" };
const desks: Record<
  string,
  Omit<FilingRoute, "recipient" | "timing" | "appointment"> & { appointments?: string }
> = {
  "harbor/visitor": {
    id: "harbor-partner",
    version: 1,
    mode: "partner",
    authority,
    actions: ["submit", "status", "appointments", "evidence"],
    steps: [signature],
    fees: [fee(3500), handling("Harbor Desk (fictional)")],
    handoff: "The partner confirms it has your application, then files it. These are two separate confirmations.",
    proof: "A filing receipt from the partner with the authority's application reference.",
    evidence,
    appointments: "Bring your passport and your appointment reference. Only you can attend and give fingerprints.",
  },
  "orchard/visitor": {
    id: "orchard-partner",
    version: 1,
    mode: "partner",
    authority,
    actions: ["submit", "status", "evidence"],
    steps: [{ id: "identity", label: "Complete the video identity check yourself" }, signature],
    fees: [fee(3500), handling("Orchard Desk (fictional)")],
    handoff: "The partner confirms it has your application, then files it. These are two separate confirmations.",
    proof: "A filing receipt from the partner with the authority's application reference.",
    evidence: { ...evidence, id: "P5-02" },
  },
  "harbor/evisa": {
    id: "harbor-direct",
    version: 1,
    mode: "direct",
    authority,
    actions: ["submit", "status", "evidence"],
    steps: [signature],
    fees: [fee(4000), handling("Harbor Desk (fictional)")],
    handoff: "The connection returns the authority's receipt for this exact version.",
    proof: "An official acknowledgment with an application reference.",
    evidence: { ...evidence, id: "P5-03" },
  },
  "none/personal": {
    id: "desk-personal",
    version: 1,
    mode: "personal",
    authority,
    actions: ["status"],
    steps: [],
    fees: [fee(2000)],
    handoff: "Take the approved version to the fictional service desk. Come back with the reference on your slip.",
    proof: "The reference on your slip, checked with the fictional desk.",
    evidence: { ...evidence, id: "P5-04" },
  },
};
// The place to attend follows the route's residence, which is a separate fact
// from departure, destination and passport.
const centers: Record<string, { place: string; zone: string }> = {
  CA: { place: "Fictional application center, Toronto", zone: "America/Toronto" },
  GB: { place: "Fictional application center, London", zone: "Europe/London" },
};
export function filingRoute(
  coverage: Pick<Coverage, "kind" | "evidence" | "permissions">,
  channel: Channel | null,
  today = new Date().toISOString().slice(0, 10),
): FilingRoute | null {
  const desk = desks[(channel?.id ?? "none") + "/" + coverage.kind];
  if (!desk || !coverage.evidence) return null;
  const allowed = desk.mode === "personal" ? coverage.permissions.tracking : coverage.permissions.filing;
  if (!allowed || desk.evidence.reviewed > today || today >= desk.evidence.reviewBy) return null;
  const { appointments, ...route } = desk;
  const center = centers[coverage.evidence.id.slice(0, 2)];
  return {
    ...route,
    actions: route.actions.filter((a) => a !== "appointments" || !!center),
    recipient: channel?.recipient ?? "Fictional service desk",
    timing: channel?.timing ?? "Set by the service desk",
    appointment: appointments && center ? { ...center, instructions: appointments } : undefined,
  };
}

// Evidence a live route needs before anyone can switch it on.
export const liveEvidence = {
  rules: "Current official rules, form edition, reviewer and expiry date",
  activities: "Written confirmation of what Poros may do here, including paid AI assistance",
  handoff: "The authority's or partner's agreement to accept applications from Poros",
  credentials: "Partner license or agent listing, checked with the issuing body, with an expiry date",
  access: "Test access, production credentials and an agreed unique request reference",
  receipt: "Samples of an acknowledgment, a filing receipt and a decision, and how to verify each",
  status: "An agreed way to look up an attempt after a timeout",
  fees: "Official and partner fees, payee, payment method and refund terms",
  personal: "The list of signatures, identity checks and declarations only the traveler can make",
  appointments: "Booking permission, slot rules, changes and how confirmations arrive",
  privacy: "Data transfer, storage region, retention and deletion terms",
  contact: "An escalation contact and response time for missing or conflicting updates",
} as const;
export type LiveRoute = {
  id: string;
  name: string;
  mode: Mode;
  needs: (keyof typeof liveEvidence)[];
  held: Partial<Record<keyof typeof liveEvidence, Evidence>>;
};
const common = ["rules", "activities", "receipt", "fees", "personal", "privacy", "contact"] as const;
const needs: Record<Mode, (keyof typeof liveEvidence)[]> = {
  direct: [...common, "handoff", "access", "status"],
  partner: [...common, "handoff", "credentials", "access", "status", "appointments"],
  personal: [...common],
};
const live = (id: string, name: string, mode: Mode): LiveRoute => ({
  id,
  name,
  mode,
  needs: needs[mode],
  held: {},
});
// Candidates only. Nothing has been confirmed for any of them.
export const liveRoutes: LiveRoute[] = [
  live("ca-ke-visitor", "Toronto → Doha → Nairobi · visitor visa", "partner"),
  live("ca-ke-evisa", "Toronto → Doha → Nairobi · eVisa", "direct"),
  live("ca-ke-personal", "Toronto → Doha → Nairobi · personal step", "personal"),
  live("gb-fr-visitor", "London → Paris · visitor visa", "partner"),
  live("gb-fr-evisa", "London → Paris · electronic application", "direct"),
  live("gb-fr-personal", "London → Paris · personal step", "personal"),
  live("in-sg-agent", "Singapore through New Delhi · listed visa agent", "partner"),
  live("us-ds160", "United States · DS-160", "personal"),
];
export const missingEvidence = (r: LiveRoute) => r.needs.filter((k) => !r.held[k]);
