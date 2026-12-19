// Rehearses the day plan and companion on a local test site. Creates one new
// fictional trip. Never resets data, and blocks every other origin.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { config } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { requestSignIn } from "../lib/server/auth.ts";

if (existsSync(".env.development.local"))
  for (const line of readFileSync(".env.development.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2];
  }
const cfg = config();
const base = new URL(process.env.POROS_URL || cfg.appUrl).origin;
for (const url of [base, cfg.databaseUrl]) assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
assert.ok(cfg.testMode);
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/days/";
if (capture) await mkdir(shots, { recursive: true });
const db = pgDb(cfg.databaseUrl, 1);
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
async function open(options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce", ...options });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  return p;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
const stops = (p) => p.locator(".stops").innerText();
const answer = (p) => p.locator(".thread").innerText();
const download = async (p) => decodeURIComponent((await p.locator(".daybook .download").getAttribute("href")).split(",").slice(1).join(","));
const status = (p, text) => p.locator(".plan-status").filter({ hasText: text }).waitFor();
async function inspect(p, key, scope) {
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    const wide = await p.evaluate(() =>
      [...document.querySelectorAll(".daybook *, .phone *, .map-page *, .days-cover")]
        .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
        .map((el) => [el.tagName, el.className]).slice(0, 6),
    );
    assert.deepEqual(wide, [], key + " overflow at " + width);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), key + " scrolls sideways");
    let axe = new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]);
    for (const s of scope ?? []) axe = axe.include(s);
    const { violations } = await axe.analyze();
    assert.deepEqual(violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]), [], key + " " + width);
    if (capture) {
      const path = shots + key + "-" + width + ".png";
      if (scope) {
        await p.locator(scope[0]).scrollIntoViewIfNeeded();
        await p.waitForTimeout(250);
        await p.locator(scope[0]).screenshot({ path, animations: "disabled" });
      } else await p.screenshot({ path, fullPage: true, animations: "disabled" });
    }
  }
  await p.setViewportSize({ width: 1440, height: 960 });
}
const draft = (to, extra = {}) =>
  JSON.stringify({
    trip: {
      from: { id: "g6173331", name: "Vancouver", code: "CA", kind: "city" }, to, stops: [],
      start: "2027-05-10", end: "2027-05-18", people: 2, budget: 3000, pace: "Balanced", themes: ["Culture", "Nature"], ...extra,
    },
    plans: {}, confirm: {},
  });
const load = async (p, value) => {
  await p.addInitScript((v) => sessionStorage.loaded || (localStorage.setItem("poros-trip-v2", v), (sessionStorage.loaded = "1")), value);
  await p.goto(base, { waitUntil: "networkidle" });
};

async function publicPlanner() {
  // A city with no records, on a server that isn't in test mode.
  const p = await open();
  await p.route("**/api/session", (r) => r.fulfill({ json: { available: false, sandbox: false, name: "", staff: false, signedIn: false } }));
  await load(p, draft({ id: "g184745", name: "Nairobi", code: "KE", kind: "city" }));
  assert.equal(await p.locator(".days button").count(), 9);
  await p.getByText("There’s no map for Nairobi yet").waitFor();
  assert.doesNotMatch(await p.locator("#itinerary").innerText(), /Tokyo|Sensō|test\)/);
  await p.locator(".questions button").filter({ hasText: "vegetarian" }).click();
  assert.match(await answer(p), /don’t have checked places in Nairobi/);
  await click(p, "Add a place I know");
  await p.getByLabel("Name of your own stop").fill("Cousin’s garden");
  await p.getByLabel("Price per person (optional)").fill("500");
  await p.locator("#add-stop").getByLabel("Currency").selectOption("KES");
  await click(p, "Add my stop");
  await status(p, "Added “Cousin’s garden”");
  assert.match(await stops(p), /Cousin’s garden/);
  assert.match(await download(p), /Cousin’s garden {2}KES\s500/);
  assert.equal(await p.locator("audio").count(), 0);
  await click(p, "Flights & stay");
  await p.getByLabel("Time zone in Nairobi").waitFor();
  assert.equal(await p.getByLabel("Time zone in Nairobi").inputValue(), "Africa/Nairobi");
  await p.getByLabel("Address").fill("PRIVATE fictional lane 9");
  await click(p, "Save my stay and needs");
  await status(p, "Saved for this visit");
  assert.doesNotMatch(await p.evaluate(() => JSON.stringify({ ...localStorage })), /PRIVATE/);
  assert.doesNotMatch(await download(p), /PRIVATE/);
  await click(p, "Day plan");
  await inspect(p, "nairobi-plan", ["#itinerary"]);
  await inspect(p, "nairobi-companion", ["#companion"]);
  await p.reload({ waitUntil: "networkidle" });
  assert.match(await stops(p), /Cousin’s garden/);
  await p.context().close();

  // Narration without cleared rights isn't offered outside test mode.
  const q = await open();
  await q.route("**/api/session", (r) => r.fulfill({ json: { available: false, sandbox: false, name: "", staff: false, signedIn: false } }));
  await load(q, draft({ id: "cJP", name: "Japan", code: "JP", kind: "country" }, { from: null, start: "", end: "" }));
  await q.getByText("Asia/Tokyo").waitFor(); // known even before a departure is chosen
  await q.getByText("no licensed narration for this story yet").waitFor();
  assert.equal(await q.locator("audio").count(), 0);
  assert.ok(await q.getByRole("link", { name: /GO TOKYO/ }).first().isVisible());
  await q.context().close();
  console.log("Nairobi plan, private stay, reload and uncleared narration OK");
}
async function narration() {
  // Test mode: the recording fails to load, and the sea returns to its level.
  const p = await open();
  await p.addInitScript(() => {
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      createGain() {
        const g = super.createGain();
        window.master ??= g;
        return g;
      }
    };
  });
  let broken = true;
  await p.route("**/audio/japan.mp3", (r) => (broken ? r.abort() : r.continue()));
  await load(p, draft({ id: "cJP", name: "Japan", code: "JP", kind: "country" }, { start: "", end: "" }));
  assert.equal(await button(p, "Hear the ocean").count(), 1, "sound starts off");
  await click(p, "Hear the ocean");
  await p.getByLabel("Ocean volume", { exact: true }).fill("0.37");
  const level = (want) => p.waitForFunction((v) => Math.abs(window.master.gain.value - v) < 0.01, want);
  await level(0.37);
  await click(p, "Play audio guide");
  await p.getByText("Audio unavailable").waitFor();
  await level(0.37);
  broken = false;
  await click(p, "Play audio guide");
  await level(0.37 * 0.17);
  await click(p, "Pause audio guide");
  await level(0.37);
  await p.context().close();
  console.log("Narration failure, retry, ducking and volume restore OK");
}
async function savedTrip() {
  const email = "days-" + Date.now() + "@example.test";
  const p = await open({ permissions: [] });
  await load(p, draft({ id: "g2193733", name: "Auckland", code: "NZ", kind: "city" }));
  await requestSignIn(db, email, "/trips?import=1", { ...cfg, perWindow: 30 });
  const mail = (await db.query("select body from outbox where to_email=$1 order by id desc limit 1", [email])).rows[0].body;
  await p.goto(base + mail.match(/\/sign-in\/verify\?token=[\w-]+/)[0]);
  await click(p, "Continue to Poros");
  await p.waitForURL("**/trips?import=1");
  await p.getByRole("button", { name: /Save|Copy/ }).first().click();
  await p.waitForURL(/\/trips\/[0-9a-f-]{36}$/);
  const id = p.url().split("/").at(-1);
  await p.getByRole("link", { name: "Open day plan" }).click();
  await p.waitForURL("**/days");

  // Flights across the date line, in local times.
  await click(p, "Flights & stay");
  await p.waitForFunction(() => [...document.querySelectorAll("select")].some((s) => s.value === "Pacific/Auckland"));
  for (const [label, value] of [
    ["Leave Vancouver, local time", "2027-05-10T21:00"],
    ["Arrive in Auckland, local time", "2027-05-12T05:30"],
    ["Leave Auckland, local time", "2027-05-18T19:00"],
    ["Arrive in Vancouver, local time", "2027-05-18T12:30"],
  ])
    await p.getByLabel(label).fill(value);
  await p.getByText(/crosses the international date line/).first().waitFor();
  await click(p, "Save times and stops");
  await status(p, "Updated trip details.");
  // The host is private to this traveler.
  await p.getByLabel("Staying at").selectOption("host");
  await p.getByLabel("Name", { exact: true }).fill("Aunt Mei");
  await p.getByLabel("Address").fill("12 Fictional Lane");
  await p.getByLabel("Closest listed place, for travel times").selectOption({ label: "Pine Hill Playground (test)" });
  await click(p, "Save my stay and needs");
  await status(p, "Only you can see where");
  await inspect(p, "flights-and-stay");
  await click(p, "Day plan");
  await click(p, "Day 2");
  await p.getByText(/Plans start when you land/).waitFor();

  // A fixed ticket, then a closed venue.
  await click(p, "Day 5");
  await p.locator("#add-stop summary").click();
  await p.getByLabel("Name of your own stop").fill("Ferry tour ticket");
  await p.getByLabel("Starts").fill("13:00");
  await p.getByLabel("Lasts (minutes)").fill("90");
  await p.getByLabel("Closest listed place, for the map (optional)").selectOption({ label: "Ferry Pier Stories (test)" });
  await p.getByLabel(/fixed ticket or booking/).check();
  await click(p, "Add my stop");
  await status(p, "Added “Ferry tour ticket” at 13:00");
  await p.locator(".stops button").filter({ hasText: "Ferry tour ticket" }).click();
  await click(p, "Change time");
  await p.getByLabel("Start time").fill("15:00");
  assert.ok(await button(p, "Save new time").isDisabled(), "a fixed booking needs approval");
  await click(p, "Change time");
  const monday = await p.evaluate(async (trip) => {
    const r = await fetch("/api/trips/" + trip + "/plan", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rev: 2, op: { id: crypto.randomUUID(), type: "add", day: 7, place: "test-akl:harbour-museum" } }),
    });
    return r.json();
  }, id);
  assert.match(monday.error, /closed on Mon 17 May/);

  // The reply to a swap is lost. Trying again doesn't apply it twice.
  const before = await download(p);
  let lost = true;
  await p.route("**/api/trips/*/plan", async (r) => {
    if (!lost) return r.continue();
    lost = false;
    await r.fetch();
    await new Promise((done) => setTimeout(done, 1500));
    await r.abort();
  });
  await click(p, "Swap first activity");
  await status(p, "Saving…");
  await status(p, "couldn’t confirm that change");
  assert.ok(await button(p, "Swap first activity").isDisabled());
  await inspect(p, "connection-lost");
  await p.locator(".plan-status").getByRole("button", { name: "Try again" }).click();
  await status(p, "Already saved.");
  const after = await download(p);
  const rev = (t) => Number(t.match(/Plan revision (\d+)/)[1]);
  assert.equal(rev(after), rev(before) + 1);
  assert.match(after, /13:00 {3}Ferry tour ticket \[fixed\]/);
  const row = (await db.query("select rev, plan from itineraries where trip_id=$1", [id])).rows[0];
  assert.equal(row.rev, rev(after));
  assert.doesNotMatch(JSON.stringify(row.plan) + after, /Aunt Mei|Fictional Lane/);
  const [gone, added] = [before, after].map((t) => t.split("Day 5")[1].split("Day 6")[0]);
  assert.notEqual(gone, added);

  // "$20" is ambiguous here. The answer has a price basis and an action.
  await click(p, "Day 7");
  await p.getByLabel("Ask about this day").fill("vegetarian lunch under $20");
  await click(p, "Send question");
  await p.getByText("Is that 20 US dollars or 20 New Zealand dollars?").waitFor();
  await click(p, "20 USD");
  const food = await answer(p);
  assert.match(food, /simulated rate/);
  assert.match(food, /about \d+ min/);
  await inspect(p, "vegetarian-lunch");
  const use = p.locator(".thread > button.link").first();
  await use.click();
  await p.getByText("Done. Your route").waitFor();
  assert.equal(rev(await download(p)), rev(after) + 1);
  assert.doesNotMatch((await download(p)).split("Day 7")[1].split("Day 8")[0], /Pier Chowder/);
  await click(p, "Day 5");

  // Location is denied, so a chosen starting point does the job.
  await p.locator(".questions button").filter({ hasText: "back to my host" }).click();
  assert.match(await answer(p), /Aunt Mei[\s\S]*12 Fictional Lane/);
  await click(p, "Use my location");
  await click(p, "Share once");
  await p.getByText("Location is off. Choose a starting point instead.").waitFor();
  await p.getByLabel("Starting from").selectOption("Old Tram Depot (test)");
  assert.match(await answer(p), /from Old Tram Depot[\s\S]*about \d+ min/);
  await inspect(p, "back-to-host");
  await p.locator(".questions button").filter({ hasText: "story" }).click();
  assert.match(await answer(p), /no reviewed story for Auckland/);

  // Private journal, kept by the account and left out of the download.
  await click(p, "Journal");
  await p.getByRole("textbox", { name: /Notes for day 5/ }).fill("PRIVATE note");
  await p.getByLabel("What you spent today").fill("42");
  await p.locator(".spend").getByLabel("Currency").selectOption("NZD");
  await status(p, "Journal saved");
  await p.waitForTimeout(900);
  assert.doesNotMatch(await download(p), /PRIVATE/);

  // During the trip the page opens on today, at the destination's date.
  await p.clock.setFixedTime(new Date("2027-05-13T22:30:00Z"));
  await p.reload();
  await button(p, "Today").waitFor();
  assert.equal(await button(p, "Day 5").getAttribute("aria-pressed"), "true");
  await p.getByRole("region", { name: "Next activity" }).waitFor();
  assert.match(await p.locator(".day-heading").innerText(), /Fri 14 May · Auckland[\s\S]*Now 10:30/);
  await inspect(p, "today");
  await click(p, "View full trip");
  assert.match(await p.locator(".plan-money").innerText(), /Planned stops[\s\S]*group budget/);
  await inspect(p, "full-trip");
  await click(p, "Today");
  const undo = p.locator(".plan-changes button").first();
  await undo.click();
  await status(p, "Undid:");
  if (capture) await writeFile(shots + "group-download.txt", (await download(p)) + "\n");
  await p.context().close();
  console.log("Date line, host, ticket, closure, lost reply, dollars, location denied, journal, today and undo OK");
}
try {
  // Independent browser contexts, so they can run together.
  const results = await Promise.allSettled([publicPlanner(), narration(), savedTrip()]);
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
  assert.ok(results.every((r) => r.status === "fulfilled"));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await db.close();
}
