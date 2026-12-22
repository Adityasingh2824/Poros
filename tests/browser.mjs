import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
await mkdir("tmp", { recursive: true });
const url = process.env.POROS_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
  headless: true,
});
const errors = [];
const opts = {
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
};
let page;
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const click = async (name, scope) => button(name, scope).click();
const shot = async (name) => page.screenshot({ path: "tmp/" + name + ".png" });
const configure = () => {
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
};
const goto = async () => {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
};
try {
  const desktop = await browser.newContext(opts);
  await desktop.clock.setFixedTime(new Date("2027-01-15T12:00:00Z"));
  page = await desktop.newPage();
  configure();
  const requests = [];
  page.on("request", (r) => {
    if (r.url().includes("/audio/")) requests.push(r.url());
  });
  await page.addInitScript(() => {
    window.metrics = { count: 0, master: null, peak: 0, gains: [] };
    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor(...args) {
        super(...args);
        window.metrics.count++;
        window.metrics.ctx = this;
      }
      createGain() {
        const g = super.createGain();
        window.metrics.gains.push(g);
        if (!window.metrics.master) {
          window.metrics.master = g;
          const a = this.createAnalyser(),
            bins = new Float32Array(a.fftSize);
          g.connect(a);
          setInterval(() => {
            a.getFloatTimeDomainData(bins);
            window.metrics.peak = Math.max(window.metrics.peak, ...bins);
          }, 120);
        }
        return g;
      }
    };
  });
  await goto();
  assert.equal(requests.length, 0);
  assert.equal(await page.locator("h1 span").textContent(), "Japan");
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  console.log(
    "Axe findings",
    audit.violations.map((v) => v.id + " " + v.nodes[0].target),
  );
  assert.equal(audit.violations.length, 0);
  await click("Next destination");
  await click("Previous destination");
  await button("Next destination").press("ArrowLeft");
  assert.equal(await page.locator("h1 span").textContent(), "Greece");
  await button("Next destination").press("ArrowRight");
  const center = await page.locator(".postcard[tabindex='0']").boundingBox();
  await page.mouse.move(center.x + 100, center.y + 100);
  await page.mouse.down();
  await page.mouse.move(center.x - 13, center.y + 100, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.locator("h1 span").textContent(), "Italy");
  await click("Explore destinations");
  const popup = page.getByRole("dialog");
  const search = popup.getByRole("combobox", {
    name: "Search city, airport or country",
  });
  await shot("picker");
  await search.fill("Bali");
  await popup.getByRole("option", { name: /Ubud.*Bali.*Indonesia/ }).click();
  await click("Close dialog", popup);
  assert.equal(await page.locator("h1 span").textContent(), "Ubud");
  await click("Destinations", page.getByRole("banner"));
  await popup.getByRole("option", { name: /Singapore/ }).click();
  await shot("onboard");
  await popup.getByRole("button", { name: /^Leaving from/ }).click();
  await search.fill("Mumbai");
  await popup
    .getByRole("option", { name: /^Mumbai .*India/ })
    .first()
    .click();
  await click("Add traveler", popup);
  await popup.getByRole("button", { name: /Travel dates/ }).click();
  const future = async days => page.evaluate(n => new Date(Date.now() + n * 86400000).toISOString().slice(0,10), days);
  await popup.getByLabel("Departure").fill(await future(60));
  await popup.getByLabel("Return").fill(await future(64));
  await click("Save dates", popup);
  await click("Edit budget, interests and pace", popup);
  await popup.getByLabel("Total budget in dollars").fill("2500");
  await click("Food", popup);
  await popup
    .getByRole("combobox", { name: "Travel pace" })
    .selectOption("Full");
  await click("Save preferences", popup);
  await click("I’m flexible", popup);
  await popup.getByRole("button", { name: /Singapore/ }).click();
  await click("Continue", popup);
  await click("Preview my trip", popup);
  await shot("summary");
  assert.match(await popup.textContent(), /117.30/);
  await click("Open preparation checklist", popup);
  await page.getByRole("checkbox", { name: /Check passport validity/ }).check();
  await click("Set a preparation reminder");
  await page.locator("input[type=datetime-local]").fill((await future(30)) + "T10:30");
  assert.ok(
    (await page.getByText("Add to calendar").getAttribute("href")).includes(
      "VCALENDAR",
    ),
  );
  await click("Day 2");
  await page.locator(".map button").nth(1).click();
  const planned = await page.locator(".stops").textContent();
  const href = () => page.locator("#itinerary .download").getAttribute("href");
  const exported = await href();
  await click("Swap first activity");
  assert.notEqual(await page.locator(".stops").textContent(), planned);
  assert.notEqual(await href(), exported);
  await click("Flights & stay");
  await page.getByRole("button", { name: /Nonstop/ }).click();
  await page.getByRole("button", { name: /Central hotel/ }).click();
  await click("Journal");
  await page
    .getByRole("textbox", { name: "Notes for day 2" })
    .fill("Take the waterfront walk");
  await page.getByRole("spinbutton", { name: /Group spending/ }).fill("21");
  await click("Day 1");
  await click("Day plan");
  await page
    .locator(".questions button")
    .filter({ hasText: "raining" })
    .click();
  const dry = await page.locator(".stops").textContent();
  await click("Update my day");
  await click("View updated day");
  assert.notEqual(await page.locator(".stops").textContent(), dry);
  for (const text of ["hotel", "vegetarian", "under", "thank", "story"]) {
    await page.locator(".questions button").filter({ hasText: text }).first().click();
    assert.ok((await page.locator(".answer").textContent()).length > 20);
  }
  const prices = page.locator("#pricing");
  await click("Remove traveler", prices);
  for (const total of ["69.00", "117.30", "175.95", "234.60", "293.25"]) {
    assert.equal(
      await prices.locator(".sum strong").textContent(),
      "$" + total,
    );
    if (total !== "293.25") await click("Add traveler", prices);
  }
  await page.locator("#pricing").evaluate((e) => e.scrollIntoView());
  await page.waitForTimeout(200);
  await shot("party");
  await click("Sign in");
  // Real sign-in replaced the demo profile: no name is kept in the browser.
  await popup
    .getByRole("link", { name: /Sign in with email|Go to my trips/ })
    .or(popup.getByText("Accounts aren’t available on this server"))
    .first()
    .waitFor();
  assert.equal(await popup.getByText("Continue with demo profile").count(), 0);
  await page.keyboard.press("Escape");
  assert.deepEqual(
    await page.evaluate(() =>
      Object.keys(JSON.parse(localStorage.getItem("poros-trip-v2"))).sort(),
    ),
    ["confirm", "plans", "trip"],
  );
  await page.reload({ waitUntil: "networkidle", timeout: 30000 });
  assert.equal(await page.locator("h1 span").textContent(), "Singapore");
  assert.equal(
    await page
      .getByRole("checkbox", { name: /Check passport validity/ })
      .isChecked(),
    false,
  );
  await click("Day 2");
  await click("Journal");
  assert.equal(
    await page.getByRole("textbox", { name: "Notes for day 2" }).inputValue(),
    "Take the waterfront walk",
  );
  console.log(
    "Planner, carousel, budget, calendar, schedule, chat, pricing and persistence OK",
  );
  await click("Hear the ocean");
  await page.waitForFunction(() => window.metrics.peak > 0.007, null, {
    timeout: 16000,
  });
  await page.getByLabel("Ocean volume", { exact: true }).fill("0.44");
  await page.waitForTimeout(600);
  await click("Play audio guide");
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.5,
  );
  const duck = await page.evaluate(() => window.metrics.master.gain.value);
  assert.ok(duck < 0.14, duck);
  await click("Pause audio guide");
  await page.waitForTimeout(1500);
  assert.ok(
    await page.evaluate(
      () => Math.abs(window.metrics.master.gain.value - 0.44) < 0.01,
    ),
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.metrics.ctx.state === "suspended");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.metrics.ctx.state === "running");
  await click("Mute ocean");
  await click("Hear the ocean");
  await click("Mute ocean");
  assert.equal(await page.evaluate(() => window.metrics.count), 1);
  assert.ok(
    new Set(requests.filter((u) => !u.includes("singapore"))).size >= 7,
  );
  console.log(
    "Web Audio signal, volume, guide, ducking, visibility and mute OK",
    await page.evaluate(() => window.metrics.peak),
  );
  await page.locator("#sunset").evaluate((el) => el.scrollIntoView());
  await page.waitForFunction(() =>
    document.querySelector(".guiding-boat").classList.contains("docked"),
  );
  await click("Back to top");
  await page.waitForFunction(() => scrollY === 0);
  await desktop.close();
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page = await mobile.newPage();
  configure();
  await goto();
  const client = await mobile.newCDPSession(page);
  async function swipe(x, y, dx, dy) {
    for (let i = 0; i <= 10; i++)
      await client.send("Input.dispatchTouchEvent", {
        type: i === 0 ? "touchStart" : "touchMove",
        touchPoints: [{ x: x + (i * dx) / 10, y: y + (i * dy) / 10 }],
      });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  await swipe(275, 461, -150, 8);
  await page.waitForTimeout(700);
  assert.equal(await page.locator("h1 span").textContent(), "Italy");
  await swipe(145, 510, 4, -200);
  await page.waitForTimeout(450);
  assert.ok(await page.evaluate(() => scrollY > 80));
  await click("Open navigation");
  await click("Pricing", page.locator("header"));
  await page.waitForTimeout(1600);
  assert.ok(
    await page
      .locator("#pricing")
      .evaluate((e) => Math.abs(e.getBoundingClientRect().top) < 15),
  );
  await click("Plan my trip", page.locator("header"));
  await shot("mobileplan");
  await click("Close dialog");
  await page.evaluate(() =>
    scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
  );
  await page.waitForTimeout(900);
  await shot("mobileend");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert.deepEqual(errors, []);
  console.log("Touch rotation, vertical pan, mobile links, modal and dock OK");
} catch (e) {
  console.log("Browser errors", errors);
  if (page && !page.isClosed()) await shot("failure");
  throw e;
} finally {
  await browser.close();
}
