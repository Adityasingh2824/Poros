import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
const url = process.env.POROS_URL || "http://127.0.0.1:3000/";
const capture = process.env.POROS_CAPTURE === "1";
const root = "docs/previews/global/";
if (capture) await mkdir(root, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
const errors = [];
let page;
try {
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ]) {
    const touch = width < 1000;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(!requests.some((u) => u.includes("places-index.json")));
    const dialog = page.getByRole("dialog");
    const button = (name, scope = dialog) =>
      scope.getByRole("button", { name, exact: typeof name === "string" });
    const press = async (name, scope) => {
      const b = button(name, scope);
      if (touch) await b.tap();
      else await b.click();
    };
    const select = (name, value) =>
      dialog.getByRole("combobox", { name, exact: true }).selectOption(value);
    const search = dialog.getByRole("combobox", {
      name: "Search city, airport or country",
    });
    const pick = async (field, q, option, keyboard = false) => {
      await press(field);
      await search.fill(q);
      const match = dialog.getByRole("option", { name: option }).first();
      await match.waitFor();
      if (keyboard) {
        await search.press("ArrowDown");
        assert.equal(
          await search.getAttribute("aria-activedescendant"),
          await match.getAttribute("id"),
        );
        await search.press("Enter");
      } else if (touch) await match.tap();
      else await match.click();
    };
    const snap = async (key) => {
      await page.waitForTimeout(140);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      assert.ok(
        await page.evaluate(() => {
          const d = document.querySelector("dialog[open]");
          return !d || d.scrollWidth <= d.clientWidth + 1;
        }),
        "overflow in " + key,
      );
      if (capture)
        await sharp(await page.screenshot({ animations: "disabled" }))
          .webp({ quality: 89 })
          .toFile(root + "after-" + width + "-" + key + ".webp");
      if (
        width === 1440 &&
        ["route", "traveler", "coverage", "search"].includes(key)
      ) {
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          violations.map((v) => [
            v.id,
            v.nodes[0].target,
            v.nodes[0].failureSummary,
          ]),
          [],
          key,
        );
      }
    };
    const nav = page.getByRole("banner");
    const open = () => press("Plan my trip", nav);
    const close = () => press("Close dialog");
    const saved = () =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("poros-trip-v2")).trip,
      );
    await snap("home");
    if (touch) await press("Open navigation", nav);
    await press("Check visa requirements", nav);
    await button("Use Japan").waitFor();
    await snap("route");
    assert.equal((await saved()).to, null);
    assert.equal((await saved()).from, null);
    await press("Continue");
    await dialog.getByRole("alert").waitFor();
    await pick(/^Leaving from/, "Toronto", /^Toronto .*Canada/, !touch);
    await pick(/^Going to/, "New Delhi", /^New Delhi .*India/);
    await press("Swap route");
    assert.equal((await saved()).from.code, "IN");
    assert.equal((await saved()).to.code, "CA");
    await press(/^Going to/);
    await search.fill("LHR");
    await dialog.getByRole("option", { name: /London Heathrow/ }).waitFor();
    await snap("search");
    await press("Edit route");
    assert.equal((await saved()).to.code, "CA");
    await pick(/^Leaving from/, "Sao Paulo", /^São Paulo .*Brazil/);
    await pick("Add a stop", "Doha", /^Doha .*Qatar/);
    await pick(/^Going to/, "Nairobi", /^Nairobi .*Kenya/);
    await press("Add traveler");
    await press(/^Travel dates/);
    await dialog.getByLabel("Departure").fill("2028-05-12");
    await dialog.getByLabel("Return").fill("2028-05-19");
    await press("Save dates");
    await press("Edit budget, interests and pace");
    await dialog.getByLabel("Total budget in dollars").fill("2500");
    await select("Travel pace", "Easy");
    await press("Save preferences");
    await snap("filled");
    await press("Continue");
    const issuer = "Passport issuing country or territory";
    const value = (name) =>
      dialog.getByRole("combobox", { name, exact: true }).inputValue();
    assert.equal(await value(issuer), "");
    assert.equal(await value("Country of residence"), "");
    await select(issuer, "PT");
    await select("Passport type", "Ordinary passport");
    await select("Country of residence", "CA");
    await select("Reason for travel", "Tourism");
    await snap("traveler");
    await press("Next traveler");
    assert.equal(await value(issuer), "");
    assert.equal(await value("Country of residence"), "");
    await select(issuer, "NZ");
    await select("Passport type", "Official or service passport");
    await select("Nationality", "NZ");
    await select("Country of residence", "GB");
    await select("Reason for travel", "Visiting family or friends");
    await dialog.getByLabel(/Host address/).fill("Fictional Lodge 3");
    await press("Preview my trip");
    await snap("coverage");
    const preview = await dialog.innerText();
    assert.match(preview, /São Paulo.*Doha.*Nairobi/);
    assert.match(preview, /Flight estimate unavailable/);
    assert.match(preview, /haven't verified/);
    assert.match(preview, /117.30/);
    assert.doesNotMatch(preview, /Japan|Tokyo|within budget|NaN|visa.free/i);
    assert.equal(
      await dialog
        .getByRole("link", { name: /sample visa draft \(test environment\)/ })
        .getAttribute("href"),
      "/visa-draft",
    );
    const text = decodeURIComponent(
      await dialog
        .getByRole("link", { name: /Download group itinerary/ })
        .getAttribute("href"),
    );
    assert.match(text, /Nairobi/);
    assert.doesNotMatch(
      text,
      /passport|Lodge|Canada|NZ|United Kingdom|Japan|Tokyo|Portugal/,
    );
    assert.doesNotMatch(
      await page.evaluate(() => JSON.stringify({ ...localStorage })),
      /Lodge|passport|residence|nationality|Portugal/,
    );
    await press("Edit traveler 1");
    assert.equal(await value(issuer), "PT");
    await press("Edit route");
    await press("Swap route");
    await press("Continue");
    assert.equal(await value(issuer), "PT");
    assert.equal(await value("Country of residence"), "CA");
    await press("Edit route");
    await press("Swap route");
    await close();
    await snap("destination");
    assert.equal(
      await page
        .getByRole("heading", { level: 1 })
        .locator("span")
        .textContent(),
      "Nairobi",
    );
    assert.equal(
      await page.getByRole("button", { name: "Play audio guide" }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("link", { name: /Official entry guidance/ }).count(),
      0,
    );
    assert.equal(await page.locator("audio").count(), 0);
    await press("Next destination", page);
    assert.equal((await saved()).to.name, "Nairobi");
    await open();
    await button(/^Going to, Nairobi/).waitFor();
    await press("Continue");
    await press("Preview my trip");
    await press("Open travel journal");
    const notes = page.getByRole("textbox", { name: /Notes for day 1/ });
    await notes.fill("Walk with a friend");
    await snap("journal");
    await page.reload({ waitUntil: "networkidle", timeout: 60000 });
    await press("Journal", page);
    assert.equal(await notes.inputValue(), "Walk with a friend");
    await open();
    await press("Continue");
    assert.equal(await value(issuer), "");
    await press("Edit route");
    await press("Remove stop 1");
    assert.equal((await saved()).stops.length, 0);
    await press(/^Going to/);
    await search.fill("Île de l’Aube et des Baleines imaginaires");
    await dialog.getByText(/No matches/).waitFor();
    await press(/as an unverified place/);
    await select("Country or territory", "FR");
    await press("Use this place");
    await snap("custom");
    await close();
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await snap("long-name");
    assert.equal(
      (await saved()).to.name,
      "Île de l’Aube et des Baleines imaginaires",
    );
    assert.equal(await page.locator("audio").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      width,
      "route, edits, two travelers, export, reload, custom place and journal OK",
    );
  }
  page = await browser.newPage({ reducedMotion: "reduce" });
  await page.route("**/places-index.json", (r) => r.abort());
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  await page.getByRole("button", { name: "Explore destinations" }).click();
  await page.getByText(/is offline/).waitFor({ timeout: 5000 });
  await page.getByRole("combobox").fill("India");
  await page
    .getByRole("option", { name: /^India / })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Going to, India/ })
    .waitFor();
  await page.evaluate(() => {
    localStorage.removeItem("poros-trip-v2");
    localStorage.setItem(
      "poros-trip-v1",
      JSON.stringify({
        trip: {
          from: "New Delhi",
          country: "japan",
          passport: "India",
          notes: ["Harbor walk"],
        },
      }),
    );
  });
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Plan my trip" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Use these details" }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  assert.equal(
    await dialog
      .getByRole("combobox", { name: /issuing country/ })
      .inputValue(),
    "IN",
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem("poros-trip-v1")),
    null,
  );
  console.log("Offline country search and v1 confirmation OK");
} catch (error) {
  if (page && !page.isClosed())
    await page.screenshot({ path: "tmp/global-failure.png" });
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
