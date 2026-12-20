"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currencies, toMinor } from "@/lib/places";
import { requireActor, server } from "@/lib/server/next";
import { validId } from "@/lib/server/review-context";
import { Denied } from "@/lib/server/trips";
import {
  approveBooking,
  checkBooking,
  closeBooking,
  closeCheckout,
  confirmCode,
  grantPermission,
  openCheckout,
  revokePermission,
  sendBooking,
  startBooking,
} from "@/lib/server/bookings";
import { simulateBooking, simulateOffer, supplierCheckout } from "@/lib/server/booking-view";
import type { Change } from "@/lib/server/suppliers";

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();
function failure(path: string, e: unknown): never {
  const message = e instanceof Denied ? e.message : "Check the current booking status before trying again.";
  redirect(path + "?error=" + encodeURIComponent(message));
}

export async function bookingAction(f: FormData) {
  const s = server();
  const trip = text(f, "trip");
  if (!s || s.cfg.bookings !== "local" || !validId(trip)) redirect("/trips");
  const path = "/trips/" + trip + "/bookings";
  const actor = await requireActor(path);
  const id = text(f, "order");
  const token = text(f, "token");
  const action = text(f, "action");
  let destination = path;
  let focus = validId(id) ? id : "";
  try {
    switch (action) {
      case "grant": {
        const currency = text(f, "currency");
        const amount = text(f, "max");
        if (
          !currencies.includes(currency) ||
          !/^\d{1,7}(\.\d{1,2})?$/.test(amount) ||
          (currency === "JPY" && !Number.isInteger(Number(amount)))
        )
          throw new Denied("Check the maximum amount and currency.");
        const freeUntil = text(f, "freeUntil");
        if (!freeUntil && f.get("any") !== "yes")
          throw new Denied("Set a free cancellation date or explicitly accept any cancellation terms.");
        await grantPermission(s, actor, trip, {
          organizer: text(f, "organizer"),
          service: text(f, "service"),
          start: text(f, "start"),
          end: text(f, "end"),
          currency,
          max: toMinor(Number(amount), currency),
          days: Number(text(f, "days")),
          freeUntil,
        });
        focus = "permissions";
        break;
      }
      case "revoke":
        await revokePermission(s, actor, trip, text(f, "permission"));
        focus = "permissions";
        break;
      case "choose":
        focus = await startBooking(s, actor, trip, {
          ref: text(f, "ref"),
          token,
          payer: text(f, "payer"),
          travelers: f.getAll("member").map(String),
          replaces: text(f, "replaces") || undefined,
        });
        break;
      case "share":
      case "payment":
        await approveBooking(s, actor, trip, id, token, action);
        break;
      case "hold":
      case "book":
        await sendBooking(s, actor, trip, id, token, action, text(f, "rehearsal") || "normal");
        break;
      case "close":
        await closeBooking(s, actor, trip, id);
        focus = "";
        break;
      case "check":
        await checkBooking(s, actor, trip, id);
        break;
      case "redirect": {
        const operation = await openCheckout(s, actor, trip, id, token);
        if (operation) {
          destination = "/sandbox/supplier/" + operation;
          focus = "";
        }
        break;
      }
      case "verify":
        await confirmCode(s, actor, trip, id, text(f, "code").toUpperCase());
        break;
      case "exit":
        await closeCheckout(s, actor, trip, id);
        focus = "";
        break;
      case "change":
        await simulateOffer(s, actor, trip, text(f, "ref"), text(f, "change") as Change);
        break;
      case "ticket":
      case "repeat":
      case "hold_ended":
        await simulateBooking(s, actor, trip, id, action);
        break;
      default:
        throw new Denied("Unknown booking action.");
    }
  } catch (e) {
    failure(path, e);
  }
  revalidatePath(path);
  revalidatePath("/trips/" + trip + "/days");
  redirect(destination + (focus ? "#" + focus : ""));
}

export async function supplierAction(f: FormData) {
  const s = server();
  const id = text(f, "operation");
  if (!s || s.cfg.bookings !== "local" || !validId(id)) redirect("/trips");
  const path = "/sandbox/supplier/" + id;
  const actor = await requireActor(path);
  try {
    await supplierCheckout(s, actor, id);
  } catch (e) {
    failure(path, e);
  }
  revalidatePath(path);
  redirect(path);
}
