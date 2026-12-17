// Browser check for the Phase 1 sample visa draft. Start the site first.
//   node tests/visa-browser.mjs   (POROS_CAPTURE=1 saves screenshots)
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
const base = (process.env.POROS_URL || "http://127.0.0.1:3000/").replace(/\/$/, "");
const capture = process.env.POROS_CAPTURE === "1";
const shots = "docs/previews/visa/";
if (capture) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const errors = [];
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const touch = width < 1000;
    const tag = width + "x" + height;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(tag + " " + e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(tag + " console " + m.text()));
    const press = (name) => {
      const b = page.getByRole("button", { name, exact: typeof name === "string" });
      return touch ? b.tap() : b.click();
    };
    const status = page.locator("#status-title");
    const expectStatus = async (text) => {
      await page.waitForFunction((t) => document.querySelector("#status-title")?.textContent === t, text);
    };
    const noOverflow = async () =>
      // The body clips horizontal overflow, so check each panel's edge too.
      assert.deepEqual(
        await page.evaluate(() =>
          [...document.querySelectorAll(".lab-side > section, .sample-form, .status-card")]
            .filter((el) => el.getBoundingClientRect().right > innerWidth - 8)
            .map((el) => el.className || el.tagName),
        ),
        [],
        tag + " overflow",
      );
    const axe = async (label) => {
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      assert.deepEqual(result.violations.map((v) => v.id + " " + label), []);
    };
    const snap = async (name) => {
      if (capture) await page.screenshot({ path: shots + name + "-" + tag + ".png", fullPage: true });
    };

    // Entry point from the trip preview code path.
    await page.goto(base + "/visa-draft?session=a", { waitUntil: "networkidle", timeout: 90000 });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("note").getByText("Test environment").waitFor();
    assert.match(await page.locator(".lab-head").innerText(), /Verified visa services for this route:\s*none/);
    assert.match(await page.locator(".lab-head").innerText(), /never guarantees approval/);
    await expectStatus("Not started");

    // Session A: clean case.
    await press("Prepare my draft");
    await expectStatus("Needs your answers");
    assert.equal(await page.getByLabel("Family name").inputValue(), "CARVALHO");
    assert.equal(await page.getByLabel("Given names").inputValue(), "INÊS");
    assert.equal(await page.locator("[data-field] .flagged, .form-row.flagged").count(), 1);
    await page.locator('[data-field="givenNames"] .badge.source').click();
    assert.equal(await page.locator(".doc-page mark").innerText(), "Given names: INÊS");
    await noOverflow();
    await axe("session A draft");
    await snap("a-draft");
    await press(/Answer with Poros/);
    await page.getByRole("form", { name: /Guided answer/ }).getByLabel("Your reply").fill("No, never");
    await press("Save answer to form");
    await page.getByRole("status").getByText(/Saved to your form/).waitFor();
    await expectStatus("Ready for your final review");
    // Resume without the conversation.
    await page.reload({ waitUntil: "networkidle" });
    await expectStatus("Ready for your final review");
    assert.ok(await page.locator('[data-field="previousRefusal"] input[type=radio]').nth(1).isChecked());
    await press("Start my final review");
    await expectStatus("Final review — stops here in this test");
    assert.ok(await page.getByRole("button", { name: "Submit application" }).isDisabled());
    await page.getByLabel("I confirm").check();
    await snap("a-final");

    // Session B: separate session on the same trip.
    await page.goto(base + "/visa-draft?session=b", { waitUntil: "networkidle" });
    await expectStatus("Not started");
    assert.ok(!(await page.locator("main").innerText()).includes("CARVALHO"));
    await press("Prepare my draft");
    await expectStatus("Paused — with your coordinator");
    assert.equal(await page.getByLabel("Family name").inputValue(), "");
    assert.ok(await page.getByLabel("Family name").isDisabled());
    const values = await page.locator('[data-field="surname"] .values').innerText();
    assert.match(values, /MEHRA/);
    assert.match(values, /Mehraa/);
    await noOverflow();
    await snap("b-conflict");
    await press(/Simulate Sam Rivera/);
    await expectStatus("Waiting for your permission to share");
    assert.equal(await page.locator(".consent").count(), 2);
    assert.match(await page.locator(".lab-side").innerText(), /can open\s*Nothing yet/);
    await page.locator(".consent").nth(1).getByRole("button", { name: "Keep private" }).click();
    await page.getByText("Saved privately. Your specialist is waiting for your permission.").waitFor();
    await axe("consent");
    await press("Approve and share Identity record v1");
    await press("Approve and share Invitation letter v1");
    await expectStatus("With your specialist");
    await press(/review invitation v1/);
    await expectStatus("Waiting for a corrected document");
    await press(/invitation v2/);
    await expectStatus("Waiting for your permission to share");
    const diff = await page.locator(".diff").innerText();
    assert.match(diff, /41 Riverside Lane/);
    assert.match(diff, /MEHRA/);
    assert.equal(await page.locator(".consent").count(), 1);
    assert.ok(!(await page.locator(".shared").innerText()).includes("v2"));
    await noOverflow();
    await snap("b-replacement");
    await press("Approve and share Invitation letter v2");
    await press(/review invitation v2/);
    await expectStatus("Needs your answers");
    await press(/request a corrected invitation/);
    await expectStatus("Waiting for a corrected document");
    await press(/invitation v3/);
    await press("Approve and share Invitation letter v3");
    await press(/review invitation v3/);
    await press("Confirm new address");
    await press(/review invitation v3/);
    await expectStatus("Needs your answers");
    await page.locator('[data-field="previousRefusal"]').getByLabel("No", { exact: true }).check();
    await expectStatus("Ready for your final review");
    await press("Start my final review");
    await expectStatus("Final review — stops here in this test");
    assert.equal(await page.getByLabel("Family name").inputValue(), "MEHRA");
    assert.equal(await page.getByLabel("Host address").inputValue(), "14 Riverside Lane, Nairobi");
    assert.equal((await page.locator(".shared li").allInnerTexts()).length, 4);
    await noOverflow();
    await axe("session B final");
    await snap("b-final");

    // Session A is unchanged by session B.
    await page.goto(base + "/visa-draft?session=a", { waitUntil: "networkidle" });
    await expectStatus("Final review — stops here in this test");
    assert.match(await page.locator(".lab-side").innerText(), /Nothing from this case has been shared/);
    await context.close();
  }
  // Server boundary: only supplied files, one traveler per request.
  const api = await browser.newContext();
  const post = (data) => api.request.post(base + "/api/visa-draft", { data });
  assert.equal((await post({ documents: [{ id: "id-a", version: 1 }, { id: "id-b", version: 1 }] })).status(), 403);
  assert.equal((await post({ documents: [{ id: "my-upload", version: 1 }] })).status(), 400);
  const ok = await (await post({ documents: [{ id: "id-a", version: 1 }] })).json();
  assert.equal(ok.run.adapter, "baseline");
  assert.ok(!JSON.stringify(ok).includes("status"));
  const info = await (await api.request.get(base + "/api/visa-draft")).json();
  console.log("Model configured:", info.model ? info.model.name : "no (workflow tested, model unevaluated)");
  await api.close();
  assert.deepEqual(errors, []);
  console.log("Visa draft browser checks passed at 1440x900 and 390x844.");
} finally {
  await browser.close();
}
