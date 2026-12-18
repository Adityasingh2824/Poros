// Run against a loopback sandbox with its worker. Creates a fresh paid group
// through the signed local checkout simulator. No reset, real data or services.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { config } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { people } from "../lib/server/seed.ts";
import { totp } from "../lib/server/crypto.ts";
import { requestSignIn } from "../lib/server/auth.ts";
import { sampleText } from "../lib/visa/maps.ts";
import { setupReview } from "./review-fixture.mjs";

if (existsSync(".env.development.local"))
  for (const line of readFileSync(".env.development.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2];
  }
const cfg = config();
const base = new URL(process.env.POROS_URL || cfg.appUrl).origin;
for (const url of [base, cfg.databaseUrl]) assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
assert.ok(cfg.testMode && cfg.checkout === "local");
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/reviews/";
if (capture) await mkdir(shots, { recursive: true });
const db = pgDb(cfg.databaseUrl, 1);
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
async function page(context = undefined) {
  const ctx =
    context ?? (await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" }));
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  return p;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
const text = (p) => p.locator("main").innerText();
const heading = (p, name) => p.getByRole("heading", { name, exact: true }).waitFor();
const mail = await page();
async function signIn(key) {
  const p = await page(),
    person = people[key];
  // Create the synthetic link with a separate test quota for repeated local runs.
  await requestSignIn(db, person.email, "/trips", { ...cfg, perWindow: 30 });
  const latest = (
    await db.query(
      "select body from outbox where to_email=$1 and subject='Your Poros sign-in link' order by id desc limit 1",
      [person.email],
    )
  ).rows[0];
  await p.goto(base + latest.body.match(/\/sign-in\/verify\?token=[\w-]+/)[0]);
  await click(p, "Continue to Poros");
  if (person.totp) {
    await p.getByLabel("6-digit code").fill(totp(person.totp));
    await click(p, "Verify");
    await p.waitForURL("**/staff");
  } else await p.waitForURL("**/trips");
  return p;
}
async function inspect(p, key) {
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    if (capture)
      await p.screenshot({ path: shots + key + "-" + width + ".png", fullPage: true, animations: "disabled" });
    const overflow = await p.evaluate(() =>
      Array.from(document.querySelectorAll("body *"))
        .filter((el) => el.getBoundingClientRect().right > innerWidth && !el.closest(".acct-scroll"))
        .map((el) => [el.tagName, el.className, el.getBoundingClientRect().right])
        .slice(0, 10),
    );
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".rv .acct-card,.rv button,.rv select")].every(
            (el) => el.getBoundingClientRect().right <= innerWidth,
          ),
      ),
      key + " overflow " + JSON.stringify(overflow),
    );
    const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      [],
      key,
    );
  }
  console.log(key + " desktop and phone passed");
}
const status = async (p, path) => (await p.request.get(base + path)).status();
try {
  const { trip } = await setupReview({ db, cfg });
  const traveler = await signIn("ines"),
    organizer = await signIn("lea"),
    coordinator = await signIn("sam");
  await traveler.goto(base + "/trips/" + trip + "/pass");
  await click(traveler, "Open private application");
  await traveler.waitForURL("**/cases/*");
  const url = traveler.url(),
    id = url.split("/").at(-1);
  const row = coordinator.locator(".rv-task").filter({ hasText: id.slice(0, 8) });
  async function waitScan(kind, version) {
    for (let i = 0; i < 40; i++) {
      const f = (
        await db.query("select id,scan from evidence where case_id=$1 and kind=$2 and version=$3", [
          id,
          kind,
          version,
        ])
      ).rows[0];
      if (f?.scan === "rejected")
        throw new Error("Scan rejected the test fixture. Check the private object directory.");
      if (f?.scan === "clean") {
        await traveler.goto(url);
        return f.id;
      }
      const error = await traveler
        .locator(".acct-alert")
        .textContent({ timeout: 100 })
        .catch(() => null);
      if (error) throw new Error(error);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error("Timed out waiting for " + kind + " " + version);
  }
  async function upload(key, version) {
    await traveler.getByLabel("Use a sample file").selectOption(key);
    await click(traveler, "Add and scan privately");
    return waitScan("invitation", version);
  }
  async function assign(name, replace = false) {
    await coordinator.goto(base + "/staff");
    await row.getByLabel("Available specialists").selectOption({ label: name });
    await click(row, replace ? "Reassign review" : "Assign review");
    await coordinator.getByText(/Assignment saved/).waitFor();
    await traveler.goto(url);
    await heading(traveler, "Check before sharing");
  }
  async function share() {
    await click(traveler, "Approve and share");
    await heading(traveler, "With your specialist");
  }
  const assigned = base + "/staff/cases/" + id;
  await traveler.getByText("Upload a supplied text file").click();
  await traveler
    .locator('input[type="file"]')
    .setInputFiles({ name: "passport.txt", mimeType: "text/plain", buffer: Buffer.from(sampleText("passport")) });
  await click(traveler, "Upload for scanning");
  await waitScan("identity", 1);
  const first = await upload("conflict", 1);
  await coordinator.reload();
  await row.waitFor();
  assert.doesNotMatch(await text(coordinator), /Sousa|Lilas|1992/);
  await inspect(coordinator, "coordinator");
  await organizer.goto(base + "/trips/" + trip);
  assert.doesNotMatch(await text(organizer), /Sousa|Lilas|Conflicting family names/);
  for (const actor of [organizer, coordinator, mail]) {
    assert.equal(await status(actor, "/api/evidence/" + first), 404);
    const response = await actor.request.get(url);
    assert.doesNotMatch(await response.text(), /Sousa|Lilas|1992-04-23/);
  }
  await assign("Ada Fieldstone");
  const ada = await signIn("ada");
  await ada.goto(assigned);
  assert.equal(await ada.locator("pre").count(), 0);
  await click(traveler, "Keep private");
  await traveler.waitForFunction(
    () =>
      document.querySelector(".rv-history")?.innerText.includes("Kept this version private") ||
      document.querySelector(".rv-history")?.textContent.includes("Kept this version private"),
  );
  assert.equal(await status(ada, "/api/evidence/" + first), 404);
  await share();
  await ada.reload();
  assert.equal(await status(ada, "/api/evidence/" + first), 200);
  await inspect(ada, "specialist");
  await click(ada, "Request corrected invitation");
  await ada.getByText("Review updated.").waitFor();
  await traveler.reload();
  await upload("correction", 2);
  const stale = await page(traveler.context());
  await stale.goto(url);
  await share();
  await ada.goto(assigned);
  await click(ada, "Request corrected invitation");
  await ada.getByText("Review updated.").waitFor();
  await traveler.reload();
  const third = await upload("match", 3);
  await click(stale, "Approve and share");
  await stale
    .getByRole("alert")
    .filter({ hasText: /changed/ })
    .waitFor();
  await ada.goto(assigned);
  assert.equal(await status(ada, "/api/evidence/" + third), 404);
  assert.doesNotMatch(await text(ada), /16 Allée|Invitation v3/);
  await inspect(traveler, "consent");
  await share();
  await ada.reload();
  await traveler.getByText("Field map and form edition").click();
  await click(traveler, "Switch to 2026-B");
  await heading(traveler, "With your coordinator");
  await click(ada, "Resolve issue");
  await ada.locator(".acct-alert").waitFor();
  await assign("Ada Fieldstone");
  await share();
  await ada.goto(assigned);
  await assign("Ben Okoro", true);
  assert.equal(await status(ada, "/api/evidence/" + third), 404);
  await click(ada, "Resolve issue");
  await ada.locator(".acct-alert").waitFor();
  const ben = await signIn("ben");
  await ben.goto(assigned);
  assert.equal(await ben.locator("pre").count(), 0);
  await share();
  await ben.reload();
  assert.equal(await ben.locator("pre").count(), 2);
  await click(ben, "Resolve issue");
  await ben.getByText("Review updated.").waitFor();
  assert.equal(await status(ben, "/api/evidence/" + third), 404);
  await traveler.goto(url);
  await heading(traveler, "Ready for your review");
  await click(traveler, "Confirm my draft and declaration");
  await heading(traveler, "Reviewed · unfiled");
  const pkg = await traveler.getByRole("link", { name: "Download private practice package" }).getAttribute("href");
  assert.equal(await status(traveler, pkg), 200);
  assert.equal(await status(organizer, pkg), 404);
  await traveler.getByText(/Private history ·/).click();
  await inspect(traveler, "history");
  await traveler.getByText("Practice a second destination").click();
  await traveler.getByRole("checkbox").check();
  await click(traveler, "Open Kigali case");
  await heading(traveler, "Your Kigali application");
  assert.doesNotMatch(await text(traveler), /Sousa|Lilas/);
  const events = (
    await db.query(
      `select e.at,e.action,e.actor_role,staff.display_name as recipient,(e.refs->>'revision')::integer as revision, e.refs->>'edition' as edition,
   (e.refs->>'amountMinor')::integer as "usdCents", (e.refs->>'version')::integer as version, e.refs->>'kind' as kind, e.refs->'docs' as docs
   from events e left join accounts staff on staff.id::text=e.refs->>'recipient' where case_id=$1 order by e.id`,
      [id],
    )
  ).rows;
  assert.equal(events.filter((e) => e.action === "Resolved review · returned to traveler").length, 1);
  assert.equal(events.filter((e) => Number(e.usdCents) > 0).length, 0);
  assert.equal(events.filter((e) => e.action === "Approved exact document versions").length, 5);
  assert.deepEqual(errors, []);
  if (capture) {
    const history = events.map(({ docs, ...e }) => ({
      ...e,
      docs: docs?.map(({ version, kind }) => ({ version, kind })),
    }));
    await writeFile(shots + "history.json", JSON.stringify({ simulation: true, history }, null, 2) + "\n");
  }
  console.log(
    "Passed browser access, stale consent and decisions, edition, two replacements, reassignment, included review and separate Kigali case.",
  );
} finally {
  await browser.close();
  await db.close();
}
