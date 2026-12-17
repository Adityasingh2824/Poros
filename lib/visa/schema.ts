import { fieldIds, type FieldId } from "./form.ts";

// The only shape an adapter may return. It has no status, approval or
// permission fields: those belong to application logic.
export type Cite = { document: string; version: number; page: number; line: number };
export type ProposedField = {
  field: FieldId;
  value: string | null;
  source: Cite | null;
};
export type Question = {
  field: FieldId;
  reason: "missing" | "unclear" | "conflict" | "invalid";
};
export type ReportedConflict = {
  field: FieldId;
  values: { value: string; source: Cite }[];
};
export type Proposal = {
  fields: ProposedField[];
  questions: Question[];
  conflicts: ReportedConflict[];
};
const reasons = ["missing", "unclear", "conflict", "invalid"] as const;
const cite = {
  type: "object",
  additionalProperties: false,
  required: ["document", "version", "page", "line"],
  properties: {
    document: { type: "string", maxLength: 40 },
    version: { type: "integer", minimum: 1 },
    page: { type: "integer", minimum: 1 },
    line: { type: "integer", minimum: 1 },
  },
};
const fieldEnum = { type: "string", enum: [...fieldIds] };
// JSON Schema in the strict subset accepted by structured-output APIs.
export const proposalSchema = {
  type: "object",
  additionalProperties: false,
  required: ["fields", "questions", "conflicts"],
  properties: {
    fields: {
      type: "array",
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "value", "source"],
        properties: {
          field: fieldEnum,
          value: { type: ["string", "null"], maxLength: 200 },
          source: { anyOf: [cite, { type: "null" }] },
        },
      },
    },
    questions: {
      type: "array",
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "reason"],
        properties: {
          field: fieldEnum,
          reason: { type: "string", enum: [...reasons] },
        },
      },
    },
    conflicts: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "values"],
        properties: {
          field: fieldEnum,
          values: {
            type: "array",
            minItems: 2,
            maxItems: 4,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["value", "source"],
              properties: {
                value: { type: "string", maxLength: 200 },
                source: cite,
              },
            },
          },
        },
      },
    },
  },
} as const;

type Result = { ok: true; value: Proposal } | { ok: false; errors: string[] };
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
function exact(v: Record<string, unknown>, keys: string[], at: string, errors: string[]) {
  for (const k of Object.keys(v))
    if (!keys.includes(k)) errors.push(at + ": unexpected property " + k);
  for (const k of keys) if (!(k in v)) errors.push(at + ": missing " + k);
}
const isField = (v: unknown): v is FieldId =>
  typeof v === "string" && (fieldIds as readonly string[]).includes(v);
const str = (v: unknown, max = 200) => typeof v === "string" && v.length <= max;
const int = (v: unknown) => Number.isInteger(v) && (v as number) >= 1;
function checkCite(v: unknown, at: string, errors: string[]) {
  if (!isObj(v)) return errors.push(at + ": expected a source");
  exact(v, ["document", "version", "page", "line"], at, errors);
  if (!str(v.document, 40)) errors.push(at + ".document: invalid");
  for (const k of ["version", "page", "line"])
    if (!int(v[k])) errors.push(at + "." + k + ": invalid");
}
function list(v: unknown, max: number, at: string, errors: string[]) {
  if (!Array.isArray(v)) {
    errors.push(at + ": expected a list");
    return [];
  }
  if (v.length > max) errors.push(at + ": too many items");
  return v.slice(0, max);
}
// Rejects the whole response on any mismatch. A partial answer is not used.
export function validateProposal(input: unknown): Result {
  const errors: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ["Expected an object"] };
  exact(input, ["fields", "questions", "conflicts"], "response", errors);
  list(input.fields, 40, "fields", errors).forEach((f, i) => {
    const at = "fields[" + i + "]";
    if (!isObj(f)) return errors.push(at + ": expected an object");
    exact(f, ["field", "value", "source"], at, errors);
    if (!isField(f.field)) errors.push(at + ".field: unknown");
    if (f.value !== null && !str(f.value)) errors.push(at + ".value: invalid");
    if (f.source !== null) checkCite(f.source, at + ".source", errors);
  });
  list(input.questions, 40, "questions", errors).forEach((q, i) => {
    const at = "questions[" + i + "]";
    if (!isObj(q)) return errors.push(at + ": expected an object");
    exact(q, ["field", "reason"], at, errors);
    if (!isField(q.field)) errors.push(at + ".field: unknown");
    if (!(reasons as readonly unknown[]).includes(q.reason))
      errors.push(at + ".reason: unknown");
  });
  list(input.conflicts, 20, "conflicts", errors).forEach((c, i) => {
    const at = "conflicts[" + i + "]";
    if (!isObj(c)) return errors.push(at + ": expected an object");
    exact(c, ["field", "values"], at, errors);
    if (!isField(c.field)) errors.push(at + ".field: unknown");
    const values = list(c.values, 4, at + ".values", errors);
    if (values.length < 2) errors.push(at + ".values: needs two values");
    values.forEach((v, j) => {
      const vat = at + ".values[" + j + "]";
      if (!isObj(v)) return errors.push(vat + ": expected an object");
      exact(v, ["value", "source"], vat, errors);
      if (!str(v.value)) errors.push(vat + ".value: invalid");
      checkCite(v.source, vat + ".source", errors);
    });
  });
  return errors.length
    ? { ok: false, errors: errors.slice(0, 12) }
    : { ok: true, value: input as unknown as Proposal };
}
// Providers' strict modes accept fewer keywords. Send the structure only; the
// validator above still enforces lengths and counts on the reply.
export function providerSchema(node: unknown = proposalSchema): unknown {
  if (Array.isArray(node)) return node.map((n) => providerSchema(n));
  if (typeof node !== "object" || node === null) return node;
  const skip = ["maxLength", "minimum", "maxItems", "minItems"];
  return Object.fromEntries(
    Object.entries(node)
      .filter(([k]) => !skip.includes(k))
      .map(([k, v]) => [k, providerSchema(v)]),
  );
}
