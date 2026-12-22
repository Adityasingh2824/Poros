// Database operator only. Never registered as a web action.
import { config, ready } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { operationsSnapshot } from "../lib/server/release.ts";
import { matrix } from "./release-routes.mjs";

const cfg = config();
if (!ready(cfg) || process.env.POROS_REHEARSAL !== "1" || cfg.checkout !== "local")
  throw new Error("Only an isolated local rehearsal is supported.");
const [action, service, provider = "*", route = "*", ...extra] = process.argv.slice(2);
const scope = {
  queue: [],
  alerts: [],
  checkout: ["local"],
  booking: ["kite", "harborlight", "wayfarer"],
  filing: ["harbor-partner", "orchard-partner", "harbor-direct", "desk-personal"],
};
const target =
  Object.hasOwn(scope, service) &&
  (provider === "*" || scope[service].includes(provider)) &&
  (route === "*" || (service === "filing" && matrix().some((r) => r.scope === route)));
if (extra.length || !((action === "status" && !service) || (["pause", "resume"].includes(action) && target)))
  throw new Error("Use status or pause/resume SERVICE [PROVIDER [ROUTE]] with a known exercise scope.");
const db = pgDb(cfg.databaseUrl, 1);
try {
  if (action !== "status")
    await db.query("select poros_hold($1,$2,$3,$4)", [service, provider, route, action === "pause"]);
  console.log(await operationsSnapshot(db));
  console.table(
    (await db.query("select service,provider,route from release_controls where paused order by 1,2,3")).rows,
  );
} catch {
  process.exitCode = 1;
  console.error("Rehearsal controls unavailable. Verify migration 0011 and the disposable database.");
} finally {
  await db.close();
}
