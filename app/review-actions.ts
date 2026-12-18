"use server";
import { redirect } from "next/navigation";
import { server, requireActor } from "@/lib/server/next";
import { Denied } from "@/lib/server/trips";
import { changeApplication, openApplication, type Command } from "@/lib/server/reviews";
import { assignReview, decide } from "@/lib/server/specialists";
import { validId } from "@/lib/server/review-context";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").slice(0, 150);
function sandbox() {
  const s = server();
  if (!s?.cfg.testMode) redirect("/trips");
  return s;
}
function failure(path: string, error: unknown): never {
  const reason = error instanceof Denied ? error.message : "Could not save. Refresh and try again.";
  redirect(path + "?error=" + encodeURIComponent(reason));
}
export async function openAction(f: FormData) {
  const s = sandbox();
  const actor = await requireActor("/trips");
  const trip = text(f, "trip");
  if (!validId(trip)) redirect("/trips");
  let id;
  try {
    id = await openApplication(s, actor, trip, f.get("side") === "confirmed");
  } catch (e) {
    failure("/trips/" + trip + "/pass", e);
  }
  redirect("/cases/" + id);
}
export async function documentAction(f: FormData) {
  const s = sandbox();
  const id = text(f, "case");
  if (!validId(id)) redirect("/trips");
  const path = "/cases/" + id;
  const actor = await requireActor(path);
  const action = text(f, "action");
  const file = f.get("file");
  try {
    let cmd: Command;
    switch (action) {
      case "upload":
        if (!(file instanceof File)) throw new Denied("Choose a supplied fictional file.");
        cmd = { action, file };
        break;
      case "help":
      case "unusual":
      case "declare":
      case "withdraw":
        cmd = { action };
        break;
      case "sample":
      case "edition":
      case "address":
      case "share":
      case "keep":
      case "quote":
      case "remove":
        cmd = { action, value: text(f, "value") };
        break;
      default:
        throw new Denied("Check your selection.");
    }
    await changeApplication(s, actor, id, Number(f.get("version")), cmd);
  } catch (e) {
    failure(path, e);
  }
  redirect(path);
}
export async function assignmentAction(f: FormData) {
  const s = sandbox();
  const actor = await requireActor("/staff");
  try {
    await assignReview(s, actor, text(f, "case"), text(f, "specialist"), text(f, "previous"));
  } catch (e) {
    failure("/staff", e);
  }
  redirect("/staff?notice=Assignment+saved.+Waiting+for+fresh+traveler+approval.");
}
export async function decisionAction(f: FormData) {
  const s = sandbox();
  const actor = await requireActor("/staff");
  try {
    await decide(s, actor, text(f, "case"), text(f, "assignment"), Number(f.get("revision")), text(f, "decision"));
  } catch (e) {
    failure("/staff", e);
  }
  redirect("/staff?notice=Review+updated.");
}
