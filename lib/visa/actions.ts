import { fieldIds, type FieldId } from "./form.ts";
import * as v from "./case.ts";

// Traveler actions on their own application. The page sends these; the
// server validates the shape again and applies them with the case engine.
export type Action =
  | { type: "prepare" }
  | { type: "answer"; field: FieldId; value: string; via: "form" | "conversation" }
  | { type: "confirm"; issue: string }
  | { type: "request"; issue: string }
  | { type: "approve"; document: string; version: number }
  | { type: "keep"; document: string; version: number }
  | { type: "upload" }
  | { type: "final" };
export type Act = (a: Action) => void | Promise<unknown>;

export function parseAction(a: unknown): Action | null {
  if (typeof a !== "object" || a === null) return null;
  const x = a as Record<string, unknown>;
  const str = (k: string, max = 200) => typeof x[k] === "string" && (x[k] as string).length <= max;
  switch (x.type) {
    case "prepare":
    case "upload":
    case "final":
      return { type: x.type };
    case "answer":
      return (fieldIds as readonly unknown[]).includes(x.field) && str("value") && (x.via === "form" || x.via === "conversation")
        ? { type: "answer", field: x.field as FieldId, value: x.value as string, via: x.via }
        : null;
    case "confirm":
    case "request":
      return str("issue", 120) ? { type: x.type, issue: x.issue as string } : null;
    case "approve":
    case "keep":
      return str("document", 40) && Number.isInteger(x.version)
        ? { type: x.type, document: x.document as string, version: x.version as number }
        : null;
  }
  return null;
}
// Local application for the browser-only test page.
export function applyLocal(c: v.Case, a: Action, at: string): v.Case {
  switch (a.type) {
    case "answer":
      return v.answer(c, a.field, a.value, a.via, at);
    case "confirm":
      return v.confirmChange(c, a.issue, at);
    case "request":
      return v.requestReplacement(c, a.issue, at);
    case "approve":
      return v.approveShare(c, a.document, a.version, at);
    case "keep":
      return v.keepPrivate(c, a.document, a.version, at);
    case "final":
      return v.startFinalReview(c, at);
    default:
      return c;
  }
}
