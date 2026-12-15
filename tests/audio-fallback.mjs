import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
    const Media = window.Audio;
    window.streams = [];
    window.Audio = function (url) {
      const el = new Media(url);
      window.streams.push(el);
      return el;
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(process.env.POROS_URL || "http://127.0.0.1:3000/", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  assert.equal(await page.evaluate(() => streams.length), 0);
  await button("Hear the ocean").tap();
  await page.waitForFunction(
    () => streams[0]?.currentTime > 0.45 && streams[0].volume > 0.1,
  );
  const level = page.getByLabel("Ocean volume", { exact: true });
  await level.fill(".42");
  await page.waitForFunction(() => Math.abs(streams[0].volume - 0.42) < 0.001);
  const bounds = await level.locator("..").boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
  await button("Mute ocean").tap();
  assert.ok(
    await page.evaluate(() => streams[0].paused && streams[0].volume === 0),
  );
  await button("Hear the ocean").tap();
  await page.waitForFunction(() => !streams[0].paused && streams[0].volume > 0);
  assert.ok(await page.evaluate(() => streams.length === 1 && streams[0].loop));
  await button("Mute ocean").tap();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.evaluate(() => streams.length), 0);
  await button("Hear the ocean").tap();
  assert.equal(await level.inputValue(), "0.42");
  await button("Mute ocean").tap();
  assert.deepEqual(errors, []);
  console.log(
    "Native ocean fallback on phone passed. Tap, playback, volume, mute, reuse and opt-in after reload.",
  );
} finally {
  await browser.close();
}
