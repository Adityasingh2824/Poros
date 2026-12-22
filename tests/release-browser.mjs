import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const url = new URL(process.env.POROS_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
await mkdir("tmp/phase9", { recursive: true });
const results = [];
for (const [channel, width, height] of [
  ["chrome", 1440, 900],
  ["msedge", 768, 1024],
  ["chrome", 390, 844],
]) {
  const browser = await chromium.launch({ channel });
  try {
    const phone = width === 390;
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
      hasTouch: phone,
      isMobile: phone,
    });
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on("pageerror", () => errors.push("page error"));
    await page.route("**/*", (r) => (new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort()));
    const cdp = await page.context().newCDPSession(page);
    await page.context().grantPermissions([], { origin: url.origin });
    if (phone) {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 200000,
        uploadThroughput: 90000,
      });
    }
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 90000 });
    const banner = page.getByRole("banner");
    const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
    const nav = button("Open navigation", banner);
    const plan = button("Check visa requirements", banner);
    await page.locator(".guiding-boat").first().waitFor({ state: "attached" });
    if (await nav.isVisible()) await nav.click();
    await plan.focus();
    const t = performance.now();
    await plan.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    const openMs = Math.round(performance.now() - t);
    const dest = dialog.getByRole("button", { name: /^Going to/ });
    await dest.press("Enter");
    const input = dialog.getByRole("combobox", { name: "Search city, airport or country" });
    await input.fill("مدينة تجريبية ذات اسم طويل للغاية على الساحل الشمالي");
    await dialog.getByRole("button", { name: /as an unverified place/ }).press("Enter");
    await dialog.getByRole("combobox", { name: "Country or territory" }).selectOption("FR");
    await button("Use this place", dialog).press("Enter");
    await dest.filter({ hasText: /مدينة/ }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const measures = await page.evaluate(async () => {
      const d = document.querySelector("dialog[open]");
      return {
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        permission: (await navigator.permissions.query({ name: "geolocation" })).state,
        overflow: Math.max(d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - innerWidth),
        focusInside: d.contains(document.activeElement),
        loadedMs: Math.round(performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd),
      };
    });
    const tree = await cdp.send("Accessibility.getFullAXTree");
    const hasLabel = tree.nodes.some((n) => n.role?.value === "button" && n.name?.value?.includes("مدينة"));
    await page.screenshot({ path: "tmp/phase9/route-" + width + ".png", animations: "disabled" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    results.push({
      channel,
      version: browser.version(),
      width,
      height,
      openMs,
      ...measures,
      hasLabel,
      errors: errors.length,
    });
    console.log(results.at(-1));
  } finally {
    await browser.close();
  }
}
await writeFile("tmp/phase9/ui.json", JSON.stringify(results, null, 2) + "\n");
assert.ok(
  results.every(
    (r) => r.reduced && r.permission === "denied" && !r.overflow && r.hasLabel && r.focusInside && !r.errors,
  ),
);
