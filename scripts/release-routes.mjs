import { sandboxRules, registry } from "../lib/coverage.ts";
import { sideRules } from "../lib/visa/maps.ts";
import { liveRoutes, missingEvidence } from "../lib/filing.ts";
import { pathToFileURL } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";

// This report is a negative inventory. A candidate or fixture never becomes
// evidence. Fail the report if the application's live registry changes.
const services = {
  guidance: "Visa operations",
  preparation: "Forms lead",
  review: "Partner operations",
  filing: "Filing operations",
  tracking: "Case operations",
  appointments: "Appointment desk",
  "pass checkout": "Finance",
  "pass refund": "Finance",
  flight: "Travel operations",
  stay: "Travel operations",
  "weather adjustments": "Travel operations",
  email: "Support",
  WhatsApp: "Support",
};
const city = {
  "GB:g2643743": "London GB",
  "FR:g2988507": "Paris FR",
  "CA:g6167865": "Toronto CA",
  "KE:g184745": "Nairobi KE",
  "QA:g290030": "Doha QA",
  "RW:g202061": "Kigali RW",
};
const missing = "Unverified";
export function matrix() {
  if (registry(false).length) throw new Error("Re-audit live registry before generating this hold-only report");
  const groups = [...sandboxRules, ...sideRules].map((rule) => {
    const [from, ...legs] = rule.route;
    const to = legs.pop();
    const prefix = rule.id.startsWith("CA-") ? "ca-ke" : rule.id.startsWith("GB-") ? "gb-fr" : null;
    const candidate = liveRoutes.find((r) => prefix && r.id === prefix + "-" + rule.kind);
    return {
      scope: rule.id,
      candidate: candidate?.id ?? "No live match",
      departure: city[from],
      destination: city[to],
      transit: legs.map((l, i) => city[l] + " " + rule.transit[i]).join(" / ") || "None",
      passport: rule.passport,
      document: rule.document,
      nationality: rule.nationality,
      residence: rule.residence,
      existingPermission: rule.existingPermission,
      purpose: rule.purpose,
      fromDate: rule.id.startsWith("RW-") ? "2027-05-23" : "2027-05-12",
      toDate: "2027-05-24",
    };
  });
  for (const route of liveRoutes.filter((r) => !groups.some((g) => g.candidate === r.id))) {
    groups.push({
      scope: route.id,
      candidate: route.id,
      departure: missing,
      destination: route.id === "in-sg-agent" ? "Singapore" : route.id === "us-ds160" ? "United States" : missing,
      transit: missing,
      passport: missing,
      document: missing,
      nationality: missing,
      residence: missing,
      existingPermission: missing,
      purpose: missing,
      fromDate: missing,
      toDate: missing,
    });
  }
  return groups.flatMap((g) =>
    Object.entries(services).map(([service, owner]) => {
      const route = liveRoutes.find((r) => r.id === g.candidate);
      return {
        ...g,
        service,
        decision: "HOLD",
        officialSource: missing,
        verifiedFormEdition: missing,
        reviewer: "Unassigned",
        reviewDate: "None",
        acceptedAssistance: missing,
        filingAuthority: missing,
        languages: missing,
        appointments: missing,
        individualFeePayeeAndRefundTerms: missing,
        operatingOwner: owner,
        nextReview: "Before any enablement",
        filingEvidenceGaps: route ? missingEvidence(route).join(" / ") : "No authorized route",
      };
    }),
  );
}
export function csv() {
  const rows = matrix();
  const encode = (values) => values.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(",");
  return [encode(Object.keys(rows[0])), ...rows.map((row) => encode(Object.values(row)))].join("\n") + "\n";
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await mkdir("docs/phase-9", { recursive: true });
  await writeFile("docs/phase-9/routes.csv", csv());
  console.log(matrix().length, "held service decisions. No verified live routes.");
}
