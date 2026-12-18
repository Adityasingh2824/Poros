// Local provider only. Creates two new synthetic accounts via the test outbox.
// Run alongside the Phase 2 worker. No resets, external requests or card details.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";

const base = (process.env.POROS_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/pass/";
if (capture) await mkdir(shots, { recursive: true });
const errors = [];
const make = async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const p = await context.newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
  return p;
};
const mail = await make(),
  payer = await make(),
  guest = await make();
const button = (p, name) => p.getByRole("button", { name, exact: typeof name === "string" });
async function link(email) {
  await mail.goto(base + "/dev/outbox");
  return mail
    .locator('a[data-to="' + email + '"]')
    .first()
    .getAttribute("href");
}
async function signIn(p, email, name) {
  await p.goto(base + "/sign-in");
  await p.getByLabel("Email address").fill(email);
  await button(p, "Email me a sign-in link").click();
  await p.getByRole("heading", { name: "Check your email" }).waitFor();
  await p.goto(base + (await link(email)));
  await button(p, "Continue to Poros").click();
  await p.waitForURL("**/trips");
  await p.goto(base + "/account");
  await p.getByLabel(/Name shown/).fill(name);
  await button(p, "Save").click();
  await p.getByRole("status").filter({ hasText: "Saved." }).waitFor();
}
async function details(p, code) {
  for (const [name, v] of Object.entries({
    passportIssuer: code,
    documentType: "Ordinary passport",
    nationality: code,
    residence: "GB",
    purpose: "Tourism",
    existingPermission: "no",
  }))
    await p.locator('select[name="' + name + '"]').selectOption(v);
  await button(p, "Save my details").click();
  await p.getByText("Your private details were saved").waitFor();
  await p.getByRole("link", { name: "View preview & pass" }).click();
  await p.waitForURL("**/pass");
}
async function inspect(p, key) {
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              ".pass-ticket,.preview-block,.pass-hero,.pass-resolution,.pass-ticket button",
            ),
          ].every((e) => e.getBoundingClientRect().right <= innerWidth),
      ),
      key + " overflow",
    );
    if (capture)
      await p.screenshot({ path: shots + key + "-" + width + ".png", fullPage: true, animations: "disabled" });
    const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      [],
      key,
    );
  }
  console.log(key + " desktop and phone passed");
}
const suffix = randomUUID().slice(0, 8);
const friend = "alex-" + suffix + "@example.test";
const draft = {
  trip: {
    from: { id: "g2643743", name: "London", code: "GB", kind: "city" },
    to: { id: "g2988507", name: "Paris", code: "FR", kind: "city" },
    stops: [],
    start: "2027-05-12",
    end: "2027-05-16",
    people: 2,
    budget: 3200,
    pace: "Easy",
    themes: ["Culture", "Food"],
  },
};
try {
  await payer.goto(base + "/", { waitUntil: "networkidle" });
  assert.equal((await (await payer.request.get(base + "/api/session")).json()).sandbox, true);
  await payer.evaluate((input) => localStorage.setItem("poros-trip-v2", JSON.stringify(input)), draft);
  await payer.reload({ waitUntil: "networkidle" });
  await payer.getByRole("banner").getByRole("button", { name: "Plan my trip" }).click();
  const dialog = payer.getByRole("dialog");
  await button(dialog, "Continue").click();
  for (const code of ["IN", "PT"]) {
    await dialog.getByLabel(/Passport issuing/).selectOption(code);
    await dialog.getByLabel("Passport type").selectOption("Ordinary passport");
    await dialog.getByLabel("Nationality").selectOption(code);
    await dialog.getByLabel("Country of residence").selectOption("GB");
    await dialog.getByLabel("Reason for travel").selectOption("Tourism");
    await dialog.getByLabel(/already have permission/).selectOption("no");
    await button(dialog, code === "IN" ? "Next traveler" : "Preview my trip").click();
  }
  const preview = await dialog.innerText();
  assert.match(preview, /Simulation · Visitor visa/);
  assert.match(preview, /Simulation · Travel authorization/);
  assert.match(preview, /117.30/);
  assert.equal(await dialog.locator("input[type=file],input[autocomplete=cc-number]").count(), 0);
  assert.doesNotMatch(
    await payer.evaluate(() => JSON.stringify(localStorage)),
    /passport|residence|nationality|existingPermission/,
  );
  if (capture) await payer.screenshot({ path: shots + "public-preview.png", animations: "disabled" });
  await signIn(payer, "mira-" + suffix + "@example.test", "Mira Patel");
  await signIn(guest, friend, "Alex Costa");
  await payer.goto(base + "/trips?import=1");
  await button(payer, "Save to my account").click();
  await payer.waitForURL(/\/trips\/[a-f0-9-]{36}$/);
  await payer.getByLabel("Email address").fill(friend);
  await button(payer, "Send invitation").click();
  await payer.getByText("Invitation sent").waitFor();
  await guest.goto(base + (await link(friend)));
  await button(guest, "Join this trip").click();
  await details(guest, "PT");
  await guest.getByText("Simulation · Travel authorization").waitFor();
  await button(guest, "Agree to my group pass").click();
  await button(guest, "Withdraw agreement").waitFor();
  await details(payer, "IN");
  await payer.getByText("Simulation · Visitor visa").waitFor();
  assert.doesNotMatch(await payer.locator("main").innerText(), /Travel authorization/);
  await payer.getByText(/Local simulation/).waitFor();
  await inspect(payer, "preview");
  await button(payer, /Review & pay/).click();
  await payer.waitForURL("**/sandbox/checkout/*");
  const checkoutUrl = payer.url();
  assert.equal((await guest.request.get(checkoutUrl)).status(), 404);
  await inspect(payer, "checkout");
  await button(payer, /Simulate payment/).click();
  await payer.getByText("Waiting for confirmation").waitFor();
  await inspect(payer, "pending");
  await button(payer, "Check payment status").click();
  await payer.getByRole("heading", { name: "Active pass" }).waitFor();
  await inspect(payer, "active");
  await payer.getByText("Simulate a route change or refusal").click();
  await button(payer, /Simulate loss with/).click();
  await payer.getByText("Checking an earlier attempt").waitFor();
  assert.equal(await button(payer, /Refund my pass/).count(), 0);
  await button(payer, /Simulate confirmation of no submission/).click();
  await button(payer, "Accept the new filing route").waitFor();
  assert.doesNotMatch(await payer.locator(".pass-entry").innerText(), /Poros can provide[^.]*filing assistance/);
  await inspect(payer, "unavailable");
  await button(payer, /Refund my pass/).click();
  await payer.getByRole("heading", { name: /Refund requested|Your pass was refunded/ }).waitFor();
  for (let n = 0; n < 20 && !(await payer.getByText("Your pass was refunded").count()); n++) {
    await payer.waitForTimeout(600);
    await payer.reload();
  }
  await payer.getByText("Your pass was refunded").waitFor();
  assert.match(await payer.locator("main").innerText(), /\$3,141\.35/);
  await inspect(payer, "refunded");
  await guest.reload();
  await guest.getByRole("heading", { name: "Active pass" }).waitFor();
  assert.match(await guest.locator("main").innerText(), /You have one specialist review/);
  assert.doesNotMatch(await guest.locator("main").innerText(), /Harbor Desk|Visitor visa|Orchard Desk/);
  assert.deepEqual(errors, []);
  console.log("Group checkout, private entry, held attempt, $58.65 refund and companion benefits passed");
} catch (e) {
  console.error((await payer.locator("main").innerText()).slice(0, 1400), errors);
  throw e;
} finally {
  await browser.close();
}
