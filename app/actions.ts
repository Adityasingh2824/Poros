"use server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import {
  server,
  currentActor,
  requireActor,
  setSessionCookie,
  clearSessionCookie,
  sessionToken,
} from "@/lib/server/next";
import * as auth from "@/lib/server/auth";
import * as trips from "@/lib/server/trips";
import * as cases from "@/lib/server/cases";
import * as profile from "@/lib/server/profile";
import { parseAction } from "@/lib/visa/actions";
import { agree, checkout, checkPayment, localCheckout } from "@/lib/server/payments";
import { resolvePass } from "@/lib/server/passes";

// Every action checks the session and permissions again on the server.
// Failures return a short message; nothing private is echoed back.
const text = (f: FormData, k: string) => String(f.get(k) ?? "").slice(0, 300);
const back = (path: string, kind: "notice" | "error", message: string): never =>
  redirect(path + (path.includes("?") ? "&" : "?") + kind + "=" + encodeURIComponent(message));
function need() {
  const s = server();
  if (!s) redirect("/sign-in");
  return s;
}
const message = (e: unknown) =>
  e instanceof trips.Denied || e instanceof cases.Conflict ? e.message : "Something went wrong. Please try again.";

export async function requestLink(f: FormData) {
  const s = need();
  const next = auth.safeNext(text(f, "next"));
  const r = await auth.requestSignIn(s.db, text(f, "email"), next, s.cfg);
  if (!r.ok) back("/sign-in?next=" + encodeURIComponent(next), "error", "Enter a valid email address.");
  redirect("/sign-in/sent?next=" + encodeURIComponent(next));
}
export async function consumeLink(f: FormData) {
  const s = need();
  const ua = (await headers()).get("user-agent") ?? "";
  const r = await auth.verifySignIn(s.db, text(f, "token"), ua);
  if (!r) back("/sign-in", "error", "That sign-in link has expired or was already used. Request a new one.");
  await setSessionCookie(r!.token, r!.expires);
  redirect(r!.needsCode ? "/sign-in/code" : r!.next);
}
export async function submitCode(f: FormData) {
  const s = need();
  const ok = await auth.verifyCode(s.db, (await sessionToken()) ?? "", text(f, "code").replace(/\s/g, ""), s.cfg.secretKey!);
  if (!ok) back("/sign-in/code", "error", "That code didn't work. Wait for a new code and try again.");
  redirect("/staff");
}
export async function signOutAction() {
  const s = server();
  if (s) await auth.signOut(s.db, await sessionToken());
  await clearSessionCookie();
  redirect("/?signed-out=1");
}
export async function signOutEverywhereAction() {
  const s = need();
  const actor = await requireActor("/account");
  await auth.signOutEverywhere(s.db, actor.accountId);
  await clearSessionCookie();
  redirect("/sign-in?notice=" + encodeURIComponent("You've been signed out on every device."));
}

// Voluntary import of this browser's route and preferences.
export async function importDraft(input: { draft: unknown; confirmFrom: boolean; confirmTo: boolean }) {
  const s = need();
  const actor = await currentActor();
  if (!actor) return { error: "Sign in first." };
  const parsed = trips.parseImport(input);
  if (!parsed) return { error: "Choose a departure and destination in the planner first, or confirm the highlighted places." };
  try {
    return { trip: await trips.createTrip(s.db, actor, parsed, true) };
  } catch (e) {
    return { error: message(e) };
  }
}
export async function saveDetailsAction(f: FormData) {
  const s = need();
  const trip = text(f, "trip");
  const actor = await requireActor("/trips/" + trip);
  try {
    await trips.saveDetails(s.db, actor, trip, {
      passportIssuer: text(f, "passportIssuer"),
      documentType: text(f, "documentType"),
      nationality: text(f, "nationality"),
      residence: text(f, "residence"),
      purpose: text(f, "purpose"),
      hostAddress: text(f, "hostAddress"),
      existingPermission: text(f, "existingPermission"),
      transit: f.getAll("transit").map(String),
    });
  } catch (e) {
    back("/trips/" + trip, "error", message(e));
  }
  back("/trips/" + trip, "notice", "Your private details were saved. Only you can see them.");
}
export async function inviteAction(f: FormData) {
  const s = need();
  const trip = text(f, "trip");
  const actor = await requireActor("/trips/" + trip);
  try {
    await trips.invite(s.db, actor, trip, text(f, "email"), f.get("organizer") === "on", s.cfg.appUrl, s.cfg.testMode);
  } catch (e) {
    back("/trips/" + trip, "error", message(e));
  }
  back("/trips/" + trip, "notice", s.cfg.testMode ? "Invitation sent to the test outbox." : "Invitation created.");
}
export async function acceptInviteAction(f: FormData) {
  const s = need();
  const t = text(f, "token");
  const actor = await requireActor("/invite/" + t);
  const r = await trips.acceptInvite(s.db, actor, t);
  if (!r.ok) back("/trips", "error", r.reason);
  redirect("/trips/" + (r as { trip: string }).trip);
}
export async function startCaseAction(f: FormData) {
  const s = need();
  const trip = text(f, "trip");
  const actor = await requireActor("/trips/" + trip);
  let id = "";
  try {
    id = await cases.startSampleCase(s, actor, trip);
  } catch (e) {
    back("/trips/" + trip, "error", message(e));
  }
  redirect("/cases/" + id);
}
export async function caseAction(caseId: string, version: number, action: unknown) {
  const s = need();
  const actor = await currentActor();
  if (!actor) return { error: "Your session ended. Sign in again to continue." };
  const a = parseAction(action);
  if (!a || !Number.isInteger(version)) return { error: "That change isn't valid." };
  try {
    await cases.travelerAction(s, actor, caseId, version, a);
    refresh();
    return { ok: true };
  } catch (e) {
    return { error: message(e) };
  }
}
export async function assignAction(f: FormData) {
  const s = need();
  const actor = await requireActor("/staff");
  try {
    await cases.assignSpecialist(s, actor, text(f, "case"), text(f, "specialist"));
  } catch (e) {
    back("/staff", "error", message(e));
  }
  back("/staff", "notice", "Assignment saved. The traveler decides what the specialist can open.");
}
export async function findingAction(f: FormData) {
  const s = need();
  const id = text(f, "case");
  const actor = await requireActor("/staff/cases/" + id);
  try {
    await cases.specialistFinding(s, actor, id, Number(text(f, "version")));
  } catch (e) {
    back("/staff", "error", message(e));
  }
  back("/staff", "notice", "Finding recorded.");
}
export async function profileAction(f: FormData) {
  const s = need();
  const actor = await requireActor("/account");
  await profile.updateProfile(s.db, actor, {
    displayName: text(f, "displayName"),
    reusePreferences: f.get("reusePreferences") === "on",
    reuseIdentity: f.get("reuseIdentity") === "on",
    preferences: {
      pace: text(f, "pace") as "Easy",
      themes: f.getAll("themes").map(String),
      budget: Number(text(f, "budget")),
    },
  });
  back("/account", "notice", "Saved.");
}
export async function removeIdentityAction(f: FormData) {
  const s = need();
  const actor = await requireActor("/account");
  await profile.removeIdentity(s.db, actor, text(f, "id"));
  back("/account", "notice", "Removed. Your next application will check your passport again.");
}
export async function deleteAccountAction(f: FormData) {
  const s = need();
  const actor = await requireActor("/account");
  if (text(f, "confirm") !== "DELETE") back("/account", "error", "Type DELETE to confirm.");
  await profile.requestDeletion(s.db, actor);
  await clearSessionCookie();
  redirect("/?deleted=1");
}

export async function passAction(f: FormData) {
  const s = need();
  const id = text(f, "trip");
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/trips");
  const path = "/trips/" + id + "/pass";
  const actor = await requireActor(path);
  const action = text(f, "action");
  const token = text(f, "token");
  let url: string | null = null;
  try {
    if (action === "agree" || action === "withdraw")
      await agree(s, actor, id, token, action === "agree");
    else if (action === "checkout") url = await checkout(s, actor, id, token);
    else if (action === "check") url = await checkPayment(s, actor, id);
    else await resolvePass(s, actor, id, action, token, text(f, "consent"));
  } catch (e) {
    back(path, "error", e instanceof trips.Denied ? e.message : "We couldn’t confirm the provider response. Check the existing order before trying again.");
  }
  redirect(url || path);
}

export async function simulateCheckout(f: FormData) {
  const s = need();
  const actor = await requireActor("/trips");
  const id = text(f, "order");
  const result = text(f, "result");
  if (!/^[0-9a-f-]{36}$/.test(id) || (result !== "paid" && result !== "expired")) redirect("/trips");
  let trip = "";
  try {
    trip = (await localCheckout(s, actor, id, result)).trip;
  } catch (e) {
    back("/sandbox/checkout/" + id, "error", message(e));
  }
  redirect("/trips/" + trip + "/pass");
}
