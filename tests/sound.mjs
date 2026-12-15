import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { destinations } from "../lib/travel.ts";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  await p.addInitScript(() => {
    const Base = window.AudioContext;
    window.levels = [];
    window.stems = [];
    window.buses = [];
    window.AudioContext = class extends Base {
      constructor(...args) {
        super(...args);
        window.ocean = this;
      }
      createGain() {
        const gain = super.createGain();
        window.buses.push(gain);
        if (window.buses.length === 1) {
          const a = this.createAnalyser();
          gain.connect(a);
          const bins = new Float32Array(a.fftSize);
          setInterval(() => {
            a.getFloatTimeDomainData(bins);
            window.levels.push([this.currentTime, Math.max(...bins)]);
          }, 200);
        }
        return gain;
      }
      createBufferSource() {
        const src = super.createBufferSource();
        const play = src.start.bind(src);
        src.start = (...args) => {
          window.stems.push([src.buffer.duration, args[0]]);
          play(...args);
        };
        return src;
      }
    };
  });
  await p.goto(process.env.POROS_URL || "http://127.0.0.1:3000/", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await p.getByRole("button", { name: "Hear the ocean" }).click();
  await p.waitForFunction(() =>
    window.stems.some(([duration]) => duration > 80),
  );
  const guides = await p.evaluate(
    async (ids) => {
      const decoded = [];
      for (const id of ids) {
        const data = await fetch("/audio/" + id + ".mp3");
        const audio = await ocean.decodeAudioData(await data.arrayBuffer());
        const y = audio.getChannelData(0);
        decoded.push([id, audio.duration, Math.max(...y.slice(30000, 90000))]);
      }
      return decoded;
    },
    destinations.map((d) => d.id),
  );
  assert.ok(guides.every(([, sec, peak]) => sec > 8 && peak > 0.01));
  console.log("Decoded", guides.length, "local narrations");
  for (const id of [
    "plan",
    "prepare",
    "itinerary",
    "companion",
    "pricing",
    "sunset",
    "home",
  ]) {
    await p
      .locator("#" + id)
      .evaluate((el) =>
        el.scrollIntoView({ behavior: "instant", block: "center" }),
      );
    await p.waitForTimeout(4200);
    const level = await p.evaluate(() => buses[1].gain.value);
    console.log(id, "tide gain", level);
    if (id === "sunset") assert.ok(level < 0.47);
    if (id === "home") assert.ok(level > 0.59);
  }
  await p.waitForFunction(() => ocean.currentTime > 86, null, {
    timeout: 105000,
  });
  const results = await p.evaluate(() => ({
    long: stems.filter(([len]) => len > 80),
    min: Math.min(...levels.filter(([t]) => t > 4).map(([, n]) => n)),
    peak: Math.max(...levels.map(([, n]) => n)),
    layers: new Set(stems.map(([len]) => len)).size,
  }));
  console.log("Continuous playback", results);
  assert.equal(results.long.length, 2);
  assert.ok(results.long[0][1] + results.long[0][0] > results.long[1][1]);
  assert.ok(results.min > 0 && results.peak < 1 && results.layers === 7);
} finally {
  await browser.close();
}
