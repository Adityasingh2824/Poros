// Local Chrome and local worker only. No external requests or real contacts.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { config } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { requestSignIn, sessionActor, verifySignIn } from "../lib/server/auth.ts";
import { rainTrip } from "./inbox-fixture.mjs";

if (existsSync(".env.development.local")) process.loadEnvFile(".env.development.local");
const cfg = config();
const base = new URL(process.env.POROS_URL || cfg.appUrl).origin;
for (const url of [base, cfg.appUrl, cfg.databaseUrl])
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
assert.ok(cfg.testMode && cfg.checkout === "local");
const db = pgDb(cfg.databaseUrl, 1);
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
async function device() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  return p;
}
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function auth(p) {
  const email = randomUUID() + "@example.test";
  await requestSignIn(db, email, "/trips", cfg);
  const { body } = (await db.query("select body from outbox where to_email=$1", [email])).rows[0];
  const session = await verifySignIn(db, body.match(/token=([\w-]+)/)[1]);
  await p.context().addCookies([{ name: "poros_session", value: session.token, url: base, httpOnly: true }]);
  return sessionActor(db, session.token);
}
try {
  const p = await device(),
    other = await device();
  const owner = await auth(p);
  const { id } = await rainTrip({ db, cfg }, owner);
  await p.goto(base + "/inbox");
  await p.getByLabel("My time zone").fill("Pacific/Auckland");
  await p.getByLabel(/urgent WhatsApp/).check();
  await click(p, "Save preferences");
  await p.getByText("Alert preferences saved.").waitFor();
  await p.getByLabel(/urgent WhatsApp/).uncheck();
  await click(p, "Save preferences");
  await p.waitForLoadState("networkidle");
  await p.goto(base + "/trips/" + id + "/days");
  await click(p, "Simulate rain");
  await p.waitForURL(/\/inbox\?forecast=/);
  // There is no browser session open while we wait for the worker.
  await p.close();
  const start = Date.now();
  let body;
  while (!body && Date.now() - start < 25000) {
    body = (
      await db.query("select body from outbox where to_email=$1 and subject='Your Poros update'", [owner.email])
    ).rows[0]?.body;
    if (!body) await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(body, "No test email. Check the persistent worker.");
  const link = base + body.match(/\/inbox\?task=[\w-]+/)[0];
  await other.goto(link);
  await other.waitForURL(/\/sign-in\?next=/);
  await auth(other);
  await other.goto(link);
  assert.doesNotMatch(await other.locator("body").innerText(), /Waterfront Walk|Undo changes|Auckland/);
  const page = await p.context().newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(link);
  await page.getByRole("heading", { name: "Morning rain changed your day" }).waitFor();
  assert.equal(await page.locator("article.inbox-task").count(), 1);
  assert.ok((await page.getByRole("link", { name: "View day 1" }).getAttribute("href")).endsWith("/days?day=1"));
  assert.ok(!(await page.getByLabel(/urgent WhatsApp/).isChecked()));
  assert.equal(await page.getByLabel("My time zone").inputValue(), "Pacific/Auckland");
  await page.locator("summary").click();
  await mkdir("tmp/phase8", { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "tmp/phase8/inbox-" + width + ".png", fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      [],
    );
  }
  await click(page, "Acknowledge");
  await page.getByText("Acknowledged. No approval was given.").waitFor();
  await click(page, "Undo changes");
  await page.getByRole("heading", { name: "Earlier plan restored" }).waitFor();
  const plan = (await db.query("select plan from itineraries where trip_id=$1", [id])).rows[0].plan;
  assert.deepEqual(
    plan.items.map((i) => [i.start, i.locked]),
    [
      ["09:00", false],
      ["11:00", true],
    ],
  );
  assert.deepEqual(errors, []);
  console.log("Private inbox, owner-only link, preferences, acknowledgment, undo and desktop/mobile axe passed.");
} finally {
  await browser.close();
  await db.close();
}
