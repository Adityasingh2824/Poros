// Run against a loopback sandbox with its worker. Creates fresh paid groups and
// confirmed drafts, then files them through the test provider in Chrome.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { config } from "../lib/server/config.ts";
import { pgDb } from "../lib/server/db.ts";
import { localStore } from "../lib/server/storage.ts";
import { people } from "../lib/server/seed.ts";
import { totp } from "../lib/server/crypto.ts";
import { requestSignIn } from "../lib/server/auth.ts";
import { openApplication, applicationView, changeApplication } from "../lib/server/reviews.ts";
import { assignReview, decide, specialistView } from "../lib/server/specialists.ts";
import { setupReview } from "./review-fixture.mjs";

if (existsSync(".env.development.local"))
  for (const line of readFileSync(".env.development.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2];
  }
const cfg = config();
const base = new URL(process.env.POROS_URL || cfg.appUrl).origin;
for (const url of [base, cfg.databaseUrl]) assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
assert.ok(cfg.testMode && cfg.checkout === "local" && cfg.filing === "local");
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/filing/";
if (capture) await mkdir(shots, { recursive: true });
const db = pgDb(cfg.databaseUrl, 1);
const s = { db, cfg, store: localStore(cfg.storageDir) };
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
const button = (p, name) => p.getByRole("button", { name, exact: true });
const status = (p, name) => p.locator(".fl-status", { hasText: name }).waitFor();
async function signIn(key) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  const person = people[key];
  await requestSignIn(db, person.email, "/trips", { ...cfg, perWindow: 30 });
  const { body } = (
    await db.query("select body from outbox where to_email=$1 and subject like '%sign-in%' order by id desc limit 1", [
      person.email,
    ])
  ).rows[0];
  await p.goto(base + body.match(/\/sign-in\/verify\?token=[\w-]+/)[0]);
  await button(p, "Continue to Poros").click();
  if (person.totp) {
    await p.getByLabel("6-digit code").fill(totp(person.totp));
    await button(p, "Verify").click();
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
    const wide = await p.evaluate(() =>
      [...document.querySelectorAll("main *")]
        .filter((el) => el.getBoundingClientRect().right > innerWidth && !el.closest(".acct-scroll"))
        .map((el) => el.tagName + "." + el.className)
        .slice(0, 8),
    );
    assert.deepEqual(wide, [], key + " overflow at " + width);
    const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      [],
      key,
    );
  }
  await p.setViewportSize({ width: 1440, height: 960 });
  console.log(key + " desktop and phone passed");
}
async function scanned(id) {
  for (let i = 0; i < 60; i++) {
    const waiting = await db.query("select 1 from evidence where case_id=$1 and scan='quarantine'", [id]);
    if (!waiting.rows.length) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Scan did not finish. Check the worker and its storage directory.");
}
// Phases 2–4 have their own browser suites, so the draft is prepared directly.
async function draft(actor, trip, reviewers) {
  const id = await openApplication(s, actor, trip);
  const app = () => applicationView(s, actor, id);
  const act = async (action, value) =>
    changeApplication(s, actor, id, (await app()).version, { action, value });
  for (const key of (await app()).form.host ? ["passport", "match"] : ["passport"]) {
    await act("sample", key);
    await scanned(id);
  }
  if (reviewers) {
    if (!(await app()).state.issue) await act("help");
    await assignReview(s, reviewers.sam, id, reviewers.ada.accountId, "");
    await act("share", (await app()).sharing.token);
    const v = await specialistView(s, reviewers.ada, id);
    await decide(s, reviewers.ada, id, v.assignment, v.revision, "resolve");
  }
  return { id, url: base + "/cases/" + id + "/filing", act };
}
async function approve(p, response) {
  const consent = p.getByRole("checkbox");
  if (!(await consent.isChecked())) await consent.press("Space");
  assert.ok(await consent.isChecked());
  if (response) await p.getByLabel("Test response").selectOption(response);
  await button(p, "Approve this version for filing").press("Enter");
  await status(p, "Awaiting personal action");
}
async function sim(p, name) {
  const panel = p.locator(".fl-test");
  if (!(await panel.evaluate((el) => el.open))) await panel.locator("summary").click();
  const before = p.url();
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(before.split("?")[0])),
    button(panel, name).click(),
  ]);
  await response.finished();
  await p.goto(before.split("?")[0]);
}
try {
  const one = await setupReview(s);
  const [ines, lea, sam, ada] = await Promise.all(["ines", "lea", "sam", "ada"].map(signIn));

  // Partner route, from the reviewed draft to an official refusal.
  const a = await draft(one.ines, one.trip, one);
  await a.act("declare");
  await a.act("address", "16 Allée des Lilas, Apt 4B");
  await ines.goto(a.url);
  await ines.getByText("Not ready yet").waitFor();
  await ines.goto(base + "/cases/" + a.id);
  await button(ines, "Confirm my draft and declaration").click();
  await ines.getByRole("link", { name: "Review filing options" }).click();
  await status(ines, "Ready for review");
  assert.match(await ines.locator("main").innerText(), /16 Allée des Lilas, Apt 4 → 16 Allée des Lilas, Apt 4B/);
  await inspect(ines, "final-check");
  for (const other of [lea, sam, ada]) {
    const body = await (await other.request.get(a.url)).text();
    assert.doesNotMatch(body, /Sousa|Lilas|1992|Harbor Desk/);
  }
  await approve(ines);
  await inspect(ines, "personal-step");
  await button(ines, "I signed it myself").click();
  await status(ines, "With specialist");
  await sim(ines, "A reviewer says it looks good");
  await status(ines, "With specialist");
  await ines.getByText(/not a filing receipt/).waitFor();
  await inspect(ines, "with-specialist");
  await sam.goto(base + "/staff");
  const row = sam.locator(".rv-task").filter({ hasText: a.id.slice(0, 8) });
  await row.getByText(/With specialist/).waitFor();

  // Companion on the direct route. The answer is lost after it arrives.
  const b = await draft(one.lea, one.trip);
  await b.act("declare");
  await lea.goto(b.url);
  await approve(lea, "response_lost");
  await button(lea, "I signed it myself").click();
  await status(lea, "Submission unconfirmed");
  await inspect(lea, "unconfirmed");
  await sam.reload();
  assert.doesNotMatch(await sam.locator("main").innerText(), /Sousa|Lilas|1992|SIM-/);
  await inspect(sam, "coordinator");
  await button(sam.locator(".rv-task").filter({ hasText: b.id.slice(0, 8) }), "Check provider status").click();
  await sam.getByText("Provider status checked.").waitFor();
  await lea.reload();
  await status(lea, "Filed");

  await sim(ines, "Partner sends a filing receipt");
  await status(ines, "Filed");
  await sim(ines, "Repeat the filing receipt");
  await ines.getByText(/Repeated provider message/).waitFor();
  await sim(ines, "Next booking · time is taken");
  await button(ines, "Approve and book this time").first().click();
  await ines.getByText(/Someone else took that time/).waitFor();
  await inspect(ines, "slot-lost");
  await button(ines, "Approve and book this time").first().click();
  await ines.getByText(/Confirmed · APT-/).waitFor();
  await sim(ines, "Authority asks for evidence");
  await status(ines, "More information requested");
  await button(ines, "Add and scan privately").click();
  await ines.getByText(/Scanning v2 privately/).waitFor();
  await scanned(a.id);
  await ines.goto(a.url);
  await inspect(ines, "more-information");
  await button(ines, "Approve and send v2 to Harbor Desk (fictional)").click();
  await status(ines, "Filed");
  await sim(ines, "Authority refuses");
  await status(ines, "Official decision received");
  await inspect(ines, "decision");
  await ines.goto(base + "/cases/" + a.id);
  await ines.getByRole("link", { name: "Open filing and status" }).waitFor();

  // A second group. The agreed route closes while the attempt is uncertain.
  const two = await setupReview(s, "IN", "Tourism");
  const c = await draft(two.ines, two.trip);
  await c.act("declare");
  await ines.goto(c.url);
  await approve(ines, "never_arrived");
  await button(ines, "I signed it myself").click();
  await status(ines, "Submission unconfirmed");
  await ines.goto(base + "/trips/" + two.trip + "/pass");
  await ines.getByText("Simulate a route change or refusal").click();
  await button(ines, "Simulate unavailable route").click();
  await ines.getByText("Checking an earlier attempt").waitFor();
  assert.equal(await ines.getByRole("button", { name: /Refund my pass/ }).count(), 0);
  await ines.getByRole("link", { name: "Open filing and status" }).click();
  await button(ines, "Check status now").click();
  await status(ines, "Filing unavailable");
  await ines.getByText("Confirmed not submitted").waitFor();
  await inspect(ines, "unavailable");
  await ines.getByRole("link", { name: "See your options" }).click();
  await button(ines, "Accept the new filing route").waitFor();
  await ines.getByRole("button", { name: /Refund my pass/ }).waitFor();

  // Personal route.
  const three = await setupReview(s, "CA", "Tourism");
  const d = await draft(three.ines, three.trip, three);
  await d.act("declare");
  await ines.goto(d.url);
  await ines.getByRole("checkbox").check();
  await button(ines, "Approve this version to take with me").click();
  await status(ines, "Awaiting personal action");
  await ines.getByLabel("Reference on your slip").fill("NOT-REAL");
  await button(ines, "Check my confirmation").click();
  await ines.getByRole("alert").filter({ hasText: "recognize" }).waitFor();
  await ines.goto(d.url);
  await sim(ines, "I visited the fictional desk");
  await ines.locator(".fl-test summary").click();
  const slip = await ines.locator(".fl-test strong").innerText();
  await inspect(ines, "personal-route");
  await ines.getByLabel("Reference on your slip").fill(slip);
  await button(ines, "Check my confirmation").click();
  await status(ines, "Filed");

  assert.deepEqual(errors, []);
  if (capture) {
    const timeline = async (id) =>
      (
        await db.query(
          `select e.at,e.action,e.actor_role as actor,(e.refs->>'revision')::int as revision from events e
           where e.case_id=$1 and e.id>=(select min(id) from events where case_id=$1 and action like 'Approved this exact%')
           order by e.id`,
          [id],
        )
      ).rows;
    const out = {
      simulation: true,
      partner: await timeline(a.id),
      lostAnswer: await timeline(b.id),
      routeClosed: await timeline(c.id),
      personal: await timeline(d.id),
    };
    assert.doesNotMatch(JSON.stringify(out), /Sousa|Lilas|1992/);
    await writeFile(shots + "timeline.json", JSON.stringify(out, null, 2) + "\n");
  }
  console.log("Filing, personal steps, reconciliation, appointments, evidence, refusal and route loss passed");
} finally {
  await browser.close();
  await db.close();
}
