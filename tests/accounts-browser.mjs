// Browser check for Phase 2 accounts and private applications.
// Needs the local stack in test mode: npm run db:serve, npm run worker and
// the site (dev or production). Resets the local test database first.
//   node tests/accounts-browser.mjs   (POROS_CAPTURE=1 saves screenshots)
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";

for (const line of existsSync(".env.development.local") ? readFileSync(".env.development.local", "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const { config } = await import("../lib/server/config.ts");
const { pgDb } = await import("../lib/server/db.ts");
const { seed, people } = await import("../lib/server/seed.ts");
const { totp } = await import("../lib/server/crypto.ts");
const cfg = config();
assert.ok(cfg.testMode && /@127\.0\.0\.1:|@localhost:/.test(cfg.databaseUrl ?? ""), "Runs only against a local test database");
const base = (process.env.POROS_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/accounts/";
if (capture) await mkdir(shots, { recursive: true });

const db = pgDb(cfg.databaseUrl, 1);
await db.query(
  "truncate accounts, trips, jobs, outbox, events, deletion_requests, login_links, sessions restart identity cascade",
);
rmSync(cfg.storageDir, { recursive: true, force: true });
const seeded = await seed(db, cfg.secretKey);
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const waitFor = async (fn, label, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Timed out: " + label);
};

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
async function device(label, opts = desktop) {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(label + " " + e.message));
  page.on("console", (m) => m.type() === "error" && !/404|Failed to load resource/.test(m.text()) && errors.push(label + " console " + m.text()));
  return { context, page, label };
}
const axe = async (page, label) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  assert.deepEqual(r.violations.map((v) => v.id + " @ " + label + " " + v.nodes[0]?.target), []);
};
const noOverflow = async (page, label) =>
  assert.deepEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll(".acct-card, .status-card, .sample-form, .lab-side > section, table")]
        .filter((el) => el.getBoundingClientRect().right > innerWidth - 4 && !el.closest(".acct-scroll"))
        .map((el) => el.className || el.tagName),
    ),
    [],
    label + " overflow",
  );
const snap = async (page, name) => capture && page.screenshot({ path: shots + name + ".png", fullPage: true });
const status = (page, s) => page.locator("#status-title").filter({ hasText: s }).waitFor();
const httpStatus = (page, path) => page.evaluate(async (p) => (await fetch(p)).status, path);

// Email stand-in: read the newest link for an address from the test outbox.
const mail = await device("mail");
async function inbox(email) {
  await mail.page.goto(base + "/dev/outbox");
  return mail.page.locator(`a[data-to="${email}"]`).first().getAttribute("href");
}
async function signIn(d, who, next = "") {
  const p = people[who] ?? { email: who };
  await d.page.goto(base + "/sign-in" + (next ? "?next=" + encodeURIComponent(next) : ""));
  await d.page.getByLabel("Email address").fill(p.email);
  await d.page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await d.page.getByRole("heading", { name: "Check your email" }).waitFor();
  await d.page.goto(base + (await inbox(p.email)));
  await d.page.getByRole("button", { name: "Continue to Poros" }).click();
  if (p.totp) {
    await d.page.getByLabel("6-digit code").waitFor();
    await d.page.getByLabel("6-digit code").fill(totp(p.totp));
    await d.page.getByRole("button", { name: "Verify" }).click();
    await d.page.waitForURL(/\/staff/);
  } else await d.page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
}

try {
  // Public: discovery and the free preview need no account.
  const anon = await device("anon");
  await anon.page.goto(base + "/", { waitUntil: "networkidle", timeout: 90000 });
  await anon.page.locator(".nav .account").first().click();
  await anon.page.getByRole("link", { name: "Sign in with email" }).waitFor();
  assert.equal(await anon.page.getByText("Continue with demo profile").count(), 0);
  await anon.page.goto(base + "/trips");
  assert.match(anon.page.url(), /\/sign-in\?next=%2Ftrips/);
  await axe(anon.page, "sign-in");

  // Kabir on his laptop: private details, sample application, draft.
  const k1 = await device("kabir-laptop");
  await signIn(k1, "kabir");
  await k1.page.getByRole("heading", { name: "My trips" }).waitFor();
  await k1.page.getByRole("link", { name: "Toronto to Nairobi" }).first().click();
  await k1.page.getByRole("heading", { name: /Your private traveler details/ }).waitFor();
  assert.match(await k1.page.locator("main").innerText(), /Verified visa services for Nairobi: none yet/);
  await k1.page.getByLabel("Passport issued by").selectOption("IN");
  await k1.page.getByLabel("Country of residence").selectOption("CA");
  await k1.page.getByLabel("Purpose of the visit").selectOption("Visiting family or friends");
  await k1.page.getByLabel(/Host address/).fill("14 Riverside Lane, Nairobi");
  await k1.page.getByRole("button", { name: "Save my details" }).click();
  await k1.page.getByText("Your private details were saved").waitFor();
  await axe(k1.page, "trip");
  await snap(k1.page, "trip-desktop");
  await k1.page.getByRole("button", { name: "Open the sample application" }).click();
  await k1.page.waitForURL(/\/cases\//);
  const kabirCase = k1.page.url().split("/cases/")[1];
  await status(k1.page, "Not started");
  await k1.page.getByRole("button", { name: "Prepare my draft" }).click();
  await status(k1.page, "Paused — with your coordinator");
  await axe(k1.page, "case");
  await snap(k1.page, "case-desktop");
  const files = (await db.query("select id, doc_key from evidence where case_id = $1 order by doc_key", [kabirCase])).rows;
  const idDoc = files.find((f) => f.doc_key === "id-b").id;
  const invDoc = files.find((f) => f.doc_key === "inv-b").id;
  assert.equal(await httpStatus(k1.page, "/api/evidence/" + idDoc), 200);

  // Other adults on the trip, the organizer, and anonymous visitors.
  const ines = await device("ines");
  await signIn(ines, "ines");
  const lea = await device("lea-organizer");
  await signIn(lea, "lea");
  for (const d of [ines, lea, anon]) {
    assert.equal(await httpStatus(d.page, "/api/evidence/" + idDoc), 404, d.label + " copied link");
    await d.page.goto(base + "/cases/" + kabirCase);
    assert.ok(/sign-in/.test(d.page.url()) || (await d.page.getByText(/could not be found|404/i).count()) > 0, d.label + " case page");
  }
  await lea.page.goto(base + "/trips/" + seeded.trips.group);
  const groupText = await lea.page.locator("main").innerText();
  assert.match(groupText, /Kabir Mehra/);
  assert.doesNotMatch(groupText, /Riverside|TZ55|MEHRA|example\.test.*Kabir|Your application/);

  // Coordinator: stronger sign-in, status only, assigns Ada.
  const sam = await device("sam");
  await signIn(sam, "sam");
  const row = sam.page.getByRole("row").filter({ hasText: "Kabir Mehra" });
  assert.doesNotMatch(await sam.page.locator("main").innerText(), /MEHRA|Mehraa|Riverside|TZ55/);
  assert.equal(await httpStatus(sam.page, "/api/evidence/" + idDoc), 404, "coordinator cannot open files");
  await row.getByLabel(/Specialist for/).selectOption({ label: "Ada Fieldstone" });
  await row.getByRole("button", { name: "Assign" }).click();
  await sam.page.getByText("Assignment saved").waitFor();
  await axe(sam.page, "staff");

  // Kabir approves on his laptop; Ada sees exactly those versions.
  await k1.page.reload();
  await status(k1.page, "Waiting for your permission to share");
  for (const name of [/Approve and share .* v1/, /Approve and share .* v1/]) {
    const b = k1.page.getByRole("button", { name }).first();
    await b.click();
    await k1.page.waitForFunction(
      (n) => document.querySelectorAll("button[aria-label^='Approve and share']").length < n,
      await k1.page.getByRole("button", { name: /Approve and share/ }).count(),
    );
  }
  await status(k1.page, "With your specialist");
  const ada = await device("ada");
  await signIn(ada, "ada");
  await ada.page.getByRole("link", { name: /Application to Kenya/ }).click();
  await ada.page.getByRole("heading", { name: /v1/ }).first().waitFor();
  assert.equal(await ada.page.locator("pre.file").count() > 0, true);
  assert.equal(await httpStatus(ada.page, "/api/evidence/" + invDoc), 200);
  await axe(ada.page, "specialist");
  await snap(ada.page, "specialist-desktop");

  // Reassignment: Ada loses the case and every file.
  await sam.page.reload();
  const row2 = sam.page.getByRole("row").filter({ hasText: "Kabir Mehra" });
  await row2.getByLabel(/Specialist for/).selectOption({ label: "Ben Okoro" });
  await row2.getByRole("button", { name: "Reassign" }).click();
  await sam.page.getByText("Assignment saved").waitFor();
  assert.equal(await httpStatus(ada.page, "/api/evidence/" + invDoc), 404, "former reviewer link");
  await ada.page.goto(base + "/staff/cases/" + kabirCase);
  assert.ok((await ada.page.getByText(/could not be found|404/i).count()) > 0, "former reviewer page");

  // Kabir continues on his phone: the next task is waiting.
  const k2 = await device("kabir-phone", phone);
  await signIn(k2, "kabir");
  await k2.page.getByRole("heading", { name: "Your next task" }).waitFor();
  assert.match(await k2.page.locator(".acct-card.next").innerText(), /Approve or keep private/);
  await k2.page.getByRole("link", { name: "Continue" }).click();
  await status(k2.page, "Waiting for your permission to share");
  await noOverflow(k2.page, "case phone");
  await axe(k2.page, "case phone");
  await snap(k2.page, "case-phone");

  // Shared laptop: sign out, then reuse the old cookie value.
  const cookie = (await k1.context.cookies()).find((c) => c.name === "poros_session");
  await k1.page.goto(base + "/trips");
  await k1.page.getByRole("button", { name: "Sign out" }).click();
  await k1.page.waitForURL((u) => u.pathname === "/");
  await k1.page.goto(base + "/cases/" + kabirCase);
  assert.match(k1.page.url(), /\/sign-in/);
  const thief = await device("reused-cookie");
  await thief.context.addCookies([{ ...cookie }]);
  await thief.page.goto(base + "/cases/" + kabirCase);
  assert.match(thief.page.url(), /\/sign-in/);
  assert.equal(await httpStatus(thief.page, "/api/evidence/" + idDoc), 404);
  assert.equal(await httpStatus(k2.page, "/api/evidence/" + idDoc), 200, "the phone stays signed in");

  // Invitations: copied to another adult, then expired.
  await lea.page.goto(base + "/trips/" + seeded.trips.group);
  await lea.page.getByLabel("Email address").fill("guest@example.test");
  await lea.page.getByRole("button", { name: "Send invitation" }).click();
  await lea.page.getByText("Invitation sent").waitFor();
  const invite = await inbox("guest@example.test");
  await ines.page.goto(base + invite);
  await ines.page.getByRole("button", { name: "Join this trip" }).click();
  await ines.page.getByText("sent to a different email address").waitFor();
  await db.query("update invitations set expires_at = now() - interval '1 minute' where email = 'guest@example.test'");
  const guest = await device("guest");
  await signIn(guest, "guest@example.test", invite);
  await guest.page.getByRole("button", { name: "Join this trip" }).click();
  await guest.page.getByText("This invitation has expired").waitFor();
  await guest.page.goto(base + "/trips/" + seeded.trips.group);
  assert.ok((await guest.page.getByText(/could not be found|404/i).count()) > 0);

  // Voluntary import of this browser's route, confirming an old default.
  await guest.page.goto(base + "/");
  // A browser that last used the earlier version has only the old draft.
  await guest.page.evaluate(() => localStorage.removeItem("poros-trip-v2"));
  await guest.page.goto(base + "/trips");
  await guest.page.evaluate(() =>
    localStorage.setItem(
      "poros-trip-v1",
      JSON.stringify({ name: "Maya", trip: { from: "New Delhi", country: "japan", passport: "India", budget: 2400 } }),
    ),
  );
  await guest.page.goto(base + "/trips?import=1");
  const save = guest.page.getByRole("button", { name: "Save to my account" });
  await save.waitFor();
  assert.equal(await save.isDisabled(), true, "uncertain places need confirmation");
  assert.match(await guest.page.locator(".acct-card.next").innerText(), /Never copied: names, passport/);
  await guest.page.getByLabel(/I’m departing from/).check();
  await guest.page.getByLabel(/I’m going to/).check();
  await save.click();
  await guest.page.waitForURL(/\/trips\/[0-9a-f-]{36}/);
  const imported = await guest.page.locator("main").innerText();
  assert.match(imported, /New Delhi/);
  assert.match(imported, /Japan/);
  assert.doesNotMatch(imported, /Maya/);
  const details = await one("select count(*)::int n from traveler_details t join accounts a on a.id = t.account_id where a.email = 'guest@example.test'");
  assert.equal(details.n, 0, "no identity imported");

  // Profile opt-in, opt-out and deletion on Ines's account.
  await ines.page.goto(base + "/account");
  await ines.page.getByLabel(/save my verified name and passport/).check();
  await ines.page.getByRole("button", { name: "Save", exact: true }).click();
  await ines.page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
  assert.equal((await one("select reuse_identity from profiles p join accounts a on a.id = p.account_id where a.email = $1", [people.ines.email])).reuse_identity, true);
  await ines.page.goto(base + "/account");
  await ines.page.getByLabel(/save my verified name and passport/).uncheck();
  await ines.page.getByRole("button", { name: "Save", exact: true }).click();
  await waitFor(
    async () => (await one("select reuse_identity from profiles p join accounts a on a.id = p.account_id where a.email = $1", [people.ines.email])).reuse_identity === false,
    "opt-out saved",
  );
  await ines.page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await axe(ines.page, "account");
  const inesId = (await one("select id from accounts where email = $1", [people.ines.email])).id;
  await ines.page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await ines.page.getByRole("button", { name: "Delete my account" }).click();
  await ines.page.waitForURL((u) => u.pathname === "/");
  await waitFor(async () => (await one("select completed_at from deletion_requests where account_id = $1", [inesId]))?.completed_at, "deletion by the worker");
  assert.match((await one("select email from accounts where id = $1", [inesId])).email, /^deleted\+/);
  await ines.page.goto(base + "/trips");
  assert.match(ines.page.url(), /\/sign-in/);

  // Desktop and phone layouts of the main signed-in pages.
  for (const path of ["/trips", "/trips/" + seeded.trips.group, "/account"]) {
    await k2.page.goto(base + path);
    await noOverflow(k2.page, path + " phone");
    await axe(k2.page, path + " phone");
  }
  await snap(k2.page, "account-phone");
  assert.deepEqual(errors, []);
  console.log("Accounts browser check passed: independent sessions, copied links, invitations, reassignment, sign-out, import, opt-out and deletion.");
} finally {
  await browser.close();
  await db.close();
}
