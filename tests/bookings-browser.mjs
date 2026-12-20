// Two separate adult sessions, fictional suppliers, no external traffic.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { config } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { requestSignIn } from "../lib/server/auth.ts";
import { localStore } from "../lib/server/storage.ts";
import { openApplication } from "../lib/server/reviews.ts";
import { setupReview } from "./review-fixture.mjs";

if (existsSync(".env.development.local")) process.loadEnvFile(".env.development.local");
const cfg = config();
const base = new URL(process.env.POROS_URL || cfg.appUrl).origin;
for (const url of [base, cfg.appUrl, cfg.databaseUrl])
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(url).hostname));
assert.ok(cfg.testMode && cfg.bookings === "local" && cfg.checkout === "local");
const db = pgDb(cfg.databaseUrl, 1);
const s = { db, cfg, store: localStore(cfg.storageDir) };
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
const button = (p, name) => p.getByRole("button", { name, exact: true });
const choose = (p, name) => p.locator(".bk-choice", { hasText: name });
const order = (p, name) => p.locator(".bk-order", { hasText: name });
const visible = (p, text) => p.getByText(text).first().waitFor();
const click = (p, name) => button(p, name).click();
const capture = process.env.POROS_CAPTURE === "1";
const shots = "tmp/bookings/";
if (capture) await mkdir(shots, { recursive: true });

async function signIn(actor, path) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const p = await context.newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  await requestSignIn(db, actor.email, path, { ...cfg, perWindow: 50 });
  const { body } = (
    await db.query("select body from outbox where to_email=$1 and subject like '%sign-in%' order by id desc limit 1", [
      actor.email,
    ])
  ).rows[0];
  await p.goto(base + body.match(/\/sign-in\/verify\?token=[\w-]+/)[0]);
  await click(p, "Continue to Poros");
  await p.waitForURL(base + path);
  await p.getByRole("link", { name: "Open bookings" }).click();
  await p.waitForURL(base + path + "/bookings");
  return p;
}

async function inspect(p, name) {
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    const wide = await p.evaluate(() =>
      [...document.querySelectorAll("main *")]
        .filter(
          (el) =>
            el.getBoundingClientRect().right > innerWidth + 1 ||
            (el.matches("h1,h2,h3,button,p") && el.clientWidth && el.scrollWidth > el.clientWidth + 1),
        )
        .map((el) => el.tagName + "." + el.className)
        .slice(0, 6),
    );
    assert.deepEqual(wide, [], name + " overflow at " + width);
    if (capture)
      await p.screenshot({ path: shots + name + "-" + width + ".png", fullPage: true, animations: "disabled" });
    const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      [],
      name + " " + width,
    );
  }
  await p.setViewportSize({ width: 1440, height: 960 });
  console.log(name + " passed at 1440 and 390 px");
}

async function grant(p, url, check) {
  await p.goto(url);
  await p.getByText("Give an organizer permission").click();
  const form = p.locator(".bk-grant");
  await form.getByLabel("Organizer").selectOption({ label: "Lea Ortiz" });
  await form.getByLabel("Service and route").selectOption("flight");
  await form.getByLabel("My maximum").fill("600");
  await form.getByLabel("Free cancellation through").fill("2027-05-01");
  if (check) await inspect(p, "grant");
  await click(form, "Grant permission");
  await visible(p, "Lea Ortiz · Active");
}

try {
  const { lea, ines, trip } = await setupReview(s, "IN", "Tourism");
  const path = "/trips/" + trip;
  const url = base + path + "/bookings";
  const privateCase = await openApplication(s, ines, trip);
  const a = await signIn(lea, path);
  const b = await signIn(ines, path);
  const count = async (from) =>
    (await db.query("select count(*)::int n from " + from + " where trip_id=$1", [trip])).rows[0].n;
  await grant(b, url, true);
  await a.getByRole("checkbox", { name: "Lea Ortiz (you)" }).uncheck();
  await click(a, "Update offers");
  const flex = order(a, "Kite Flex");
  await visible(choose(a, "Kite Flex"), "$580 USD");
  await click(choose(a, "Kite Flex"), "Choose for approval");
  await visible(flex, /Covered by a permission/);
  await click(flex, "Approve payment of $580 USD");
  await visible(flex, /Final amount approved/);
  await click(b, "Withdraw permission");
  await visible(b, "Lea Ortiz · Withdrawn");
  await click(flex, "Recheck and book for $580 USD");
  await visible(a.getByRole("alert"), /withdrawn/);
  assert.equal(await count("separate_charges"), 0);
  await grant(b, url, false);
  await a.goto(url);
  await flex.locator("summary").click();
  await flex.getByLabel("Next response").selectOption("response_lost");
  await click(flex, "Recheck and book for $580 USD");
  await visible(flex, "Checking with supplier");
  assert.equal(await count("separate_charges"), 0);
  await click(flex, "Check supplier status");
  await visible(flex, "Ticket issued");
  assert.equal(await count("separate_charges"), 1);
  await a.getByRole("checkbox", { name: "Inês Carvalho" }).uncheck();
  await click(a, "Update offers");
  await visible(choose(a, "Harborlight House"), /1 traveler$/);
  await click(choose(a, "Harborlight House"), "Choose and approve my place");
  const house = order(a, "Harborlight House");
  await click(house, "Approve payment of $688 USD");
  await visible(house, /Final amount approved/);
  await house.locator("summary").click();
  await house.getByLabel("Next response").selectOption("sold_out");
  await click(house, "Recheck and book for $688 USD");
  await visible(house, /Sold out/);
  await visible(flex, "Ticket issued");
  await inspect(a, "partial");
  await house.getByRole("link", { name: "Compare alternatives" }).click();
  await a.getByRole("heading", { name: "Alternatives", exact: true }).waitFor();
  assert.equal(await choose(a, "Harborlight House").count(), 0);
  assert.equal(await count("separate_charges"), 1);
  await b.goto(url);
  await visible(choose(b, "Early Saver"), /before your visa decision/);
  await click(choose(b, "Wayfarer Loft"), "Prepare supplier checkout");
  const loft = order(b, "Wayfarer Loft");
  await click(loft, "Open simulated supplier checkout");
  await b.waitForURL("**/sandbox/supplier/*");
  await inspect(b, "checkout");
  await b.getByRole("button", { name: /Approve and pay/ }).click();
  const code = await b.locator(".acct-note strong").innerText();
  await b.getByRole("link", { name: "Return to bookings" }).click();
  await visible(loft, /Supplier checkout opened/);
  assert.equal(await count("separate_charges"), 1);
  await loft.getByLabel("Supplier confirmation code").fill(code);
  await click(loft, "Verify confirmation");
  await visible(loft, "Stay confirmed");
  await click(loft, "Replay test confirmation");
  await b.waitForLoadState("networkidle");
  assert.equal(await count("separate_charges"), 2);
  await inspect(b, "confirmed");
  await b.goto(base + "/cases/" + privateCase);
  await visible(b, /5 Demo Lane/);
  await a.goto(url);
  const html = await a.content();
  for (const secret of [privateCase, "Check your accommodation", code, "Your booking at Wayfarer"])
    assert.ok(!html.includes(secret));
  assert.equal(await order(a, "Wayfarer Loft").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Withdrawal, timeout, alternatives, verified redirect, replay and private draft passed.");
} finally {
  await browser.close();
  await db.close();
}
