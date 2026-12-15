// Visual regression harness for the locally running app. No existing browser profile is used.
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
await mkdir("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.error(e));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 220));
  });
  const sizes = (process.argv[2] || "1440x900,768x1024,390x844").split(",");
  for (const size of sizes) {
    const [width, height] = size.split("x").map(Number);
    await page.setViewportSize({ width, height });
    await page.goto(process.env.POROS_URL || "http://127.0.0.1:3000/", {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.locator("h1").waitFor({ timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    for (const id of (process.argv[3] || "home").split(",")) {
      await page.locator("#" + id).scrollIntoViewIfNeeded();
      await page
        .locator("#" + id)
        .evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "instant" }),
        );
      await page.waitForTimeout(380);
      await page.evaluate(() =>
        Promise.all(
          [...document.images]
            .filter(
              (i) =>
                i.getBoundingClientRect().top < innerHeight &&
                i.getBoundingClientRect().bottom > 0,
            )
            .map((i) => i.decode().catch(() => {})),
        ),
      );
      const shot = await page.screenshot({ animations: "disabled" });
      await sharp(shot)
        .resize({ width: Math.min(1360, width) })
        .png()
        .toFile("tmp/" + id + width + ".png");
      console.log(
        size,
        id,
        await page.evaluate(() => [
          document.body.scrollWidth,
          document.body.clientWidth,
          document.querySelector(".guiding-boat").getBoundingClientRect()
            .bottom,
        ]),
      );
    }
  }
} finally {
  await browser.close();
}
