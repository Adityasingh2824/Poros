// Background worker: claims jobs from the database queue, rechecks access and
// runs them. Safe to stop and restart at any time; an unfinished job is
// picked up again when its lease ends.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";

const root = resolve(import.meta.dirname, "..");
for (const f of [".env.development.local"]) {
  const p = resolve(root, f);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const { config, ready } = await import("../lib/server/config.ts");
const { pgDb } = await import("../lib/server/db.ts");
const { localStore } = await import("../lib/server/storage.ts");
const { runOnce, scheduleSweep } = await import("../lib/server/jobs.ts");
const { scheduleMonitoring } = await import("../lib/server/assistance.ts");
const { logEvent } = await import("../lib/server/log.ts");

const cfg = config();
if (!ready(cfg)) {
  console.error("DATABASE_URL and POROS_SECRET_KEY are needed. See docs/accounts.md.");
  process.exit(1);
}
const db = pgDb(cfg.databaseUrl, 2);
const ctx = { db, cfg, store: localStore(resolve(root, cfg.storageDir)), appUrl: cfg.appUrl, testMode: cfg.testMode };
const worker = "worker-" + randomBytes(4).toString("hex");
const once = process.argv.includes("--once");
let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));
logEvent("worker.start", { worker });
let lastSweep = 0;
let lastMonitor = 0;
while (!stopping) {
  if (Date.now() - lastMonitor > 300_000) {
    await scheduleMonitoring(ctx).catch(() => logEvent("monitor.error", { worker }));
    lastMonitor = Date.now();
  }
  if (Date.now() - lastSweep > 3600_000) {
    await scheduleSweep(ctx).catch(() => {});
    lastSweep = Date.now();
  }
  let did = false;
  try {
    did = await runOnce(ctx, worker);
  } catch {
    logEvent("worker.error", { worker });
  }
  if (once && !did) break;
  if (!did) await new Promise((r) => setTimeout(r, 1000));
}
logEvent("worker.stop", { worker });
await db.close();
