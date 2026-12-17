import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
let count = 0;
try {
  const reducedMotion =
    process.env.MOTION === "on" ? "no-preference" : "reduce";
  const page = await browser.newPage({ reducedMotion });
  await page.goto(process.env.POROS_URL || "http://127.0.0.1:3000/", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  for (const route of ["featured", "journal"]) {
    if (route === "journal") {
      await page.getByRole("button", { name: "Explore destinations" }).click();
      await page
        .getByRole("combobox", { name: "Search city, airport or country" })
        .fill("Nairobi");
      await page
        .getByRole("option", { name: /^Nairobi .*Kenya/ })
        .first()
        .click();
      await page.getByRole("button", { name: "Close dialog" }).click();
      await page.getByRole("heading", { name: "Travel journal" }).waitFor();
    }
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [360, 700],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(240);
      await page.locator(".guiding-boat:not(.sailing)").waitFor();
      const checks = await page.evaluate(async () => {
        const win = () => new Promise(requestAnimationFrame);
        const collisions = {};
        const screens = document.querySelectorAll(
          ".sheet,.map-page,.daybook,.phone,.last-call,.chapter h2,.chapter>p,.audio-guide,footer,.adventure h2,.adventure>p,.scroll-link",
        );
        const routeEnd = document.documentElement.scrollHeight - innerHeight;
        for (let i = 0; i <= 72; i++) {
          const pos = Math.round((routeEnd * i) / 72);
          scrollTo({ top: pos, behavior: "instant" });
          await win();
          await win();
          const r = document
            .querySelector(".guiding-boat")
            .getBoundingClientRect();
          const center = (r.left + r.right) / 2;
          if (!i && Math.abs(center - innerWidth / 2) > 1)
            throw Error("Boat must start centered");
          const pricing = document
            .getElementById("pricing")
            .getBoundingClientRect();
          if (
            innerWidth > 760 &&
            pricing.top > innerHeight &&
            Math.abs(center - innerWidth / 2) > innerWidth * 0.035
          ) {
            throw Error("Boat left the central channel at " + pos);
          }
          for (const el of screens) {
            if (getComputedStyle(el).visibility === "hidden") continue;
            const a = el.getBoundingClientRect();
            if (
              a.left < r.right - r.width * 0.1 &&
              a.right > r.left + r.width * 0.1 &&
              a.top < r.bottom - 3 &&
              a.bottom > r.top + 2
            ) {
              const label = el.closest("section").id + " " + el.className;
              (collisions[label] ||= []).push(pos);
            }
          }
        }
        return {
          collisions,
          overflow: document.documentElement.scrollWidth - innerWidth,
          dock: document.querySelector(".docked") !== null,
        };
      });
      console.log(reducedMotion, route, width, JSON.stringify(checks));
      if (
        !checks.dock ||
        checks.overflow ||
        Object.keys(checks.collisions).length
      )
        count++;
    }
  }
  assert.equal(count, 0);
} finally {
  await browser.close();
}
