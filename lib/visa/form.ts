import { regions } from "../geo.ts";

// A fictional visitor form used only to test Poros. It belongs to no country
// and nothing here describes a real government's rules.
export type SourceKind = "identity" | "invitation" | "planner" | "traveler";
export type Rule =
  | "name"
  | "date"
  | "passport"
  | "country"
  | "address"
  | "purpose"
  | "yesno"
  | "confirm";
export const fieldIds = [
  "surname",
  "givenNames",
  "dateOfBirth",
  "passportIssuer",
  "passportNumber",
  "passportExpiry",
  "residence",
  "purpose",
  "arrivalDate",
  "departureDate",
  "hostName",
  "hostAddress",
  "previousRefusal",
  "declaration",
] as const;
export type FieldId = (typeof fieldIds)[number];
export type FormField = {
  id: FieldId;
  label: string;
  section: string;
  required: boolean;
  sources: SourceKind[];
  rule: Rule;
  // Only the traveler can answer. No document or model may fill it.
  travelerOnly?: boolean;
  // A wrong value here would misidentify the traveler.
  critical?: boolean;
  // The line label Poros expects in a supplied test file.
  label_in?: string;
  // Other wordings a supplied file may use for the same fact.
  aliases?: string[];
  question: string;
};
const f = (field: FormField) => field;
export const form = {
  id: "poros-sample-visitor-form",
  edition: "TEST-2026.12",
  title: "Sample visitor application",
  notice:
    "Fictional form for testing Poros. It is not an official application for any country and cannot be filed.",
  fields: [
    f({
      id: "surname",
      label: "Family name",
      section: "Identity",
      required: true,
      sources: ["identity"],
      rule: "name",
      critical: true,
      label_in: "Surname",
      aliases: ["Family name", "Last name"],
      question: "What is your family name exactly as it appears in your passport?",
    }),
    f({
      id: "givenNames",
      label: "Given names",
      section: "Identity",
      required: true,
      sources: ["identity"],
      rule: "name",
      critical: true,
      label_in: "Given names",
      aliases: ["First names", "Given name"],
      question: "What are your given names exactly as they appear in your passport?",
    }),
    f({
      id: "dateOfBirth",
      label: "Date of birth",
      section: "Identity",
      required: true,
      sources: ["identity"],
      rule: "date",
      critical: true,
      label_in: "Date of birth",
      aliases: ["Birth date", "DOB"],
      question: "Please upload a clearer copy so we can read your date of birth.",
    }),
    f({
      id: "passportIssuer",
      label: "Passport issuing country or territory",
      section: "Passport",
      required: true,
      sources: ["identity"],
      rule: "country",
      critical: true,
      label_in: "Issuing country",
      aliases: ["Issuing state", "Country of issue"],
      question: "Which country or territory issued the passport you will use?",
    }),
    f({
      id: "passportNumber",
      label: "Passport number",
      section: "Passport",
      required: true,
      sources: ["identity"],
      rule: "passport",
      critical: true,
      label_in: "Document number",
      aliases: ["Passport number", "Passport no"],
      question: "Please upload a clearer copy so we can read your passport number.",
    }),
    f({
      id: "passportExpiry",
      label: "Passport expiry date",
      section: "Passport",
      required: true,
      sources: ["identity"],
      rule: "date",
      critical: true,
      label_in: "Expiry date",
      aliases: ["Date of expiry", "Expires"],
      question: "Please upload a clearer copy so we can read your passport expiry date.",
    }),
    f({
      id: "residence",
      label: "Country of residence",
      section: "Trip",
      required: true,
      sources: ["planner"],
      rule: "country",
      label_in: "Residence",
      question: "Which country do you live in?",
    }),
    f({
      id: "purpose",
      label: "Purpose of visit",
      section: "Trip",
      required: true,
      sources: ["planner"],
      rule: "purpose",
      label_in: "Purpose",
      question: "Is this trip for tourism or to visit family or friends?",
    }),
    f({
      id: "arrivalDate",
      label: "Arrival date",
      section: "Trip",
      required: true,
      sources: ["planner"],
      rule: "date",
      label_in: "Arrival date",
      question: "What date do you plan to arrive?",
    }),
    f({
      id: "departureDate",
      label: "Departure date",
      section: "Trip",
      required: true,
      sources: ["planner"],
      rule: "date",
      label_in: "Departure date",
      question: "What date do you plan to leave?",
    }),
    f({
      id: "hostName",
      label: "Host name",
      section: "Host",
      required: true,
      sources: ["invitation"],
      rule: "name",
      label_in: "Host name",
      question: "Who is hosting you? Please upload their invitation.",
    }),
    f({
      id: "hostAddress",
      label: "Host address",
      section: "Host",
      required: true,
      sources: ["invitation"],
      rule: "address",
      label_in: "Host address",
      question: "Where will you stay? Please upload your host's invitation.",
    }),
    f({
      id: "previousRefusal",
      label: "Have you ever been refused a visa or entry to any country?",
      section: "Declarations",
      required: true,
      sources: ["traveler"],
      rule: "yesno",
      travelerOnly: true,
      question:
        "Have you ever been refused a visa or entry to any country? Only you can answer this.",
    }),
    f({
      id: "declaration",
      label: "I confirm the answers in this application are true and complete.",
      section: "Declarations",
      required: true,
      sources: ["traveler"],
      rule: "confirm",
      travelerOnly: true,
      question: "Confirm your answers during your final review.",
    }),
  ],
};
export function field(id: FieldId) {
  return form.fields.find((x) => x.id === id)!;
}
export function labelsFor(f: FormField) {
  return f.label_in ? [f.label_in, ...(f.aliases ?? [])] : [];
}
export const purposes = ["Tourism", "Visiting family or friends"];

// Returns a reason when a value breaks the form's rule.
export function invalid(rule: Rule, value: string): string {
  const v = value.trim();
  if (!v) return "Empty";
  switch (rule) {
    case "name":
      return /^\p{L}[\p{L}\p{M}' .-]{0,59}$/u.test(v)
        ? ""
        : "Use letters, spaces, apostrophes or hyphens";
    case "date": {
      if (!/^\d{4}-\d\d-\d\d$/.test(v)) return "Use YYYY-MM-DD";
      const d = new Date(v + "T00:00:00Z");
      return Number.isFinite(d.getTime()) && d.toISOString().startsWith(v)
        ? ""
        : "Not a real date";
    }
    case "passport":
      return /^[A-Z0-9]{6,9}$/.test(v) ? "" : "Use 6 to 9 letters or digits";
    case "country":
      return Object.hasOwn(regions, v) ? "" : "Unknown country or territory";
    case "address":
      return v.length >= 5 && v.length <= 180 && !/[?]/.test(v)
        ? ""
        : "Address is unreadable or too short";
    case "purpose":
      return purposes.includes(v) ? "" : "Choose a listed purpose";
    case "yesno":
      return v === "yes" || v === "no" ? "" : "Answer yes or no";
    case "confirm":
      return v === "confirmed" ? "" : "Confirm during final review";
  }
}
// Rules that compare two answers on this sample form.
export function crossCheck(values: Partial<Record<FieldId, string>>) {
  const out: { field: FieldId; message: string }[] = [];
  const { arrivalDate: a, departureDate: d, passportExpiry: x } = values;
  const { dateOfBirth: b } = values;
  if (a && d && d < a)
    out.push({
      field: "departureDate",
      message: "Departure is before arrival.",
    });
  if (x && (d || a) && x <= (d || a)!)
    out.push({
      field: "passportExpiry",
      message: "This sample form needs a passport valid beyond departure.",
    });
  if (b && a && b >= a)
    out.push({ field: "dateOfBirth", message: "Birth date is after arrival." });
  return out;
}
export function display(id: FieldId, value: string) {
  if (!value) return "";
  const rule = field(id).rule;
  if (rule === "country") return regions[value] ?? value;
  if (rule === "yesno") return value === "yes" ? "Yes" : "No";
  if (rule === "confirm") return "Confirmed";
  return value;
}
