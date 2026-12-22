"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireActor, server } from "@/lib/server/next";
import { Denied } from "@/lib/server/trips";
import { saveAlerts, acknowledge, undoRain } from "@/lib/server/inbox";
import { simulateRain } from "@/lib/server/weather";

export async function inboxAction(form: FormData) {
  const s = server();
  if (!s?.cfg.testMode) redirect("/trips");
  const actor = await requireActor("/inbox");
  const id = String(form.get("id"));
  const version = Number(form.get("version"));
  let result;
  try {
    switch (form.get("action")) {
      case "preferences":
        await saveAlerts(s, actor, {
          email: form.get("email") === "on",
          whatsapp: form.get("whatsapp") === "on",
          zone: String(form.get("zone")).trim(),
        });
        result = "notice=Alert+preferences+saved.";
        break;
      case "acknowledge":
        await acknowledge(s, actor, id, version);
        result = "notice=Acknowledged.+No+approval+was+given.";
        break;
      case "undo":
        await undoRain(s, actor, id, version);
        result = "notice=Earlier+plan+restored.";
        break;
      case "rain": {
        const event = await simulateRain(s, actor, id, version, Number(form.get("day")));
        result = event ? "forecast=" + event : "notice=This+forecast+has+already+been+checked.";
        break;
      }
      default:
        throw new Denied("Invalid action.");
    }
  } catch (e) {
    result = "error=" + encodeURIComponent(e instanceof Denied ? e.message : "Refresh and try again.");
  }
  revalidatePath("/inbox");
  redirect("/inbox?" + result);
}
