"use server";
import { redirect } from "next/navigation";
import { server, requireActor } from "@/lib/server/next";
import { Denied } from "@/lib/server/trips";
import { validId } from "@/lib/server/review-context";
import { approveFiling, cancelFiling, completeStep, confirmPersonal } from "@/lib/server/filing";
import {
  addFollowUpFile,
  bookAppointment,
  checkFiling,
  sendFollowUp,
  simulateFiling,
  startFollowUp,
} from "@/lib/server/filing-desk";
import type { Simulated } from "@/lib/server/filing-provider";

const events: Record<Simulated, true> = {
  partner_files: true,
  partner_returns: true,
  repeat_receipt: true,
  reviewer_ack: true,
  request: true,
  granted: true,
  refused: true,
  desk_visit: true,
  booking_taken: true,
  booking_timeout: true,
  no_slots: true,
  slots_back: true,
  slot_withdrawn: true,
};
const text = (form: FormData, key: string) => String(form.get(key) ?? "").slice(0, 150);
function failure(path: string, error: unknown): never {
  const reason = error instanceof Denied ? error.message : "Could not save. Refresh and check the current status.";
  redirect(path + "?error=" + encodeURIComponent(reason));
}
// The session decides who is acting. The form supplies references only, and
// every reference is matched again in the data layer.
export async function filingAction(f: FormData) {
  const s = server();
  const id = text(f, "case");
  if (!s || s.cfg.filing === "off" || !validId(id)) redirect("/trips");
  const path = "/cases/" + id + "/filing";
  const actor = await requireActor(path);
  const value = text(f, "value");
  const token = text(f, "token");
  try {
    switch (text(f, "action")) {
      case "approve":
        await approveFiling(s, actor, id, token, f.get("confirmed") === "yes", text(f, "rehearsal") || "normal");
        break;
      case "step":
        await completeStep(s, actor, id, token, value);
        break;
      case "cancel":
        await cancelFiling(s, actor, id, token);
        break;
      case "check":
        await checkFiling(s, actor, id);
        break;
      case "confirm":
        await confirmPersonal(s, actor, id, value);
        break;
      case "book":
        await bookAppointment(s, actor, id, value, token);
        break;
      case "followup":
        await startFollowUp(s, actor, id, value);
        break;
      case "file":
        await addFollowUpFile(s, actor, id, token, value);
        break;
      case "reply":
        await sendFollowUp(s, actor, id, value, token);
        break;
      case "simulate":
        if (!Object.hasOwn(events, value)) throw new Denied("Check your selection.");
        await simulateFiling(s, actor, id, value as Simulated);
        break;
      default:
        throw new Denied("Check your selection.");
    }
  } catch (e) {
    failure(path, e);
  }
  redirect(path);
}
export async function followUpAction(f: FormData) {
  const s = server();
  const id = text(f, "case");
  if (!s || s.cfg.filing === "off" || !validId(id)) redirect("/staff");
  const actor = await requireActor("/staff");
  try {
    await checkFiling(s, actor, id);
  } catch (e) {
    failure("/staff", e);
  }
  redirect("/staff?notice=Provider+status+checked.");
}
