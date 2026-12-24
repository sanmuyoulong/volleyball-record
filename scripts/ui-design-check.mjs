import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { launchBrowser } from "./_browser.mjs";

const offline = process.argv.includes("--offline");
const origin = process.env.VOLLEY_ORIGIN || "http://127.0.0.1:4174";
const home = offline ? pathToFileURL(resolve("output/Volley-Record-离线版.html")).href : origin;
const record = offline ? `${home}?page=record&mode=score` : `${origin}/record/?mode=score`;
const out = "tmp/ui-refresh/final";
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
const results = [];
try {
  for (const width of [1440, 1024, 768, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, offline });
    await context.addInitScript(() => { window.__VOLLEY_TEST__ = true; });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(home);
    await page.locator("[data-demo-point]").waitFor();
    await page.evaluate(() => {
      localStorage.setItem("volley-record-state-v1", '{"untouched":"score"}');
      localStorage.setItem("volley-record-statistics-v1", '{"untouched":"statistics"}');
    });
    const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(".skip-link").evaluate(el => el === document.activeElement), true);
    await page.locator("[data-demo-stage]").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector("[data-demo-score]").textContent === "19");
    await page.locator("[data-demo-reset]").click();
    await page.locator("[data-demo-point]").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("[data-demo-score]").textContent(), "19");
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: `${out}/${offline ? 'offline-' : ''}home-${width}.png`, fullPage: true });
    for (let i = 0; i < 5; i++) await page.locator("[data-demo-point]").click();
    assert.equal(await page.locator("[data-demo-point]").isDisabled(), true);
    assert.equal(await page.locator("[data-demo-score]").textContent(), "24");
    await page.locator("[data-demo-reset]").click();
    assert.equal(await page.locator("[data-demo-score]").textContent(), "18");
    await page.locator("[data-away-point]").click();
    assert.equal(await page.locator("[data-away-score]").textContent(), "18");
    assert.equal(await page.locator("[data-demo-serve]").textContent(), "山城队发球");
    await page.locator('[data-sheet-team="0"]').click();
    assert.equal(await page.locator("[data-demo-serve]").textContent(), "海风队发球");
    assert.equal(await page.evaluate(() => JSON.stringify({ ...localStorage })), before, "Preview must not mutate saved matches");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("[data-demo-point]").click();
    assert.equal(await page.locator("[data-demo-score]").evaluate(el => el.getAnimations().some(a => a.playState === "running")), false);
    const measurements = await page.locator("[data-demo-point]").evaluate(el => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { width: r.width, height: r.height, paddingX: parseFloat(s.paddingLeft), paddingY: parseFloat(s.paddingTop), radius: parseFloat(s.borderRadius), font: parseFloat(s.fontSize), gap: parseFloat(s.gap), border: parseFloat(s.borderTopWidth) };
    });
    assert.ok(measurements.height >= 44);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press("Tab");
    await page.locator(".launch-actions > a").first().focus();
    assert.equal(await page.locator(".launch-actions > a").first().evaluate(el => el === document.activeElement), true);
    for (const a of await page.locator("main a[href]").all()) {
      const href = await a.getAttribute("href");
      assert.ok(href && href !== "#", "No placeholder navigation");
    }
    await page.evaluate(() => localStorage.removeItem("volley-record-state-v1"));
    await page.goto(record);
    await page.locator("#load-demo").click();
    await page.locator(".scoreboard").waitFor();
    assert.equal(await page.evaluate(() => scrollY), 0, "Screen changes open at the scoreboard");
    for (const control of await page.locator('.score-button:visible:not(:disabled)').all()) {
      const box = await control.boundingBox();
      assert.ok(box.width >= 43.99 && box.height >= 43.99, `Score controls must be touchable: viewport ${width}, ${box.width} x ${box.height}`);
    }
    const desktop = width >= 840 && width > 1000;
    assert.equal(await page.locator("#score-content").getAttribute("data-view"), desktop ? "sheet" : "buttons");
    const snapshot = () => page.evaluate(() => window.__volley.getState().match.sets[0].score.slice());
    const beforePoint = await snapshot();
    if (!desktop) await page.locator(".sheet-open").click();
    await page.locator('[data-sheet-team="0"]').click();
    assert.deepEqual(await snapshot(), [beforePoint[0] + 1, beforePoint[1]]);
    assert.equal(await page.locator('.team-score[data-team="0"] .score-changed').count(), 1);
    assert.equal(await page.locator('.team-score[data-team="1"] .score-changed').count(), 0);
    assert.equal(await page.locator(".score-changed").evaluate(el => el.getAnimations().length), 0, "Reduced motion keeps the scoreboard still");
    await page.locator('[data-score-action="undo-point"]').click();
    assert.deepEqual(await snapshot(), beforePoint);
    await page.locator('[data-score-action="guidance"]').click();
    assert.equal(await page.locator(".desk-hint").count(), 0);
    if (!desktop) await page.locator('[data-score-action="button-view"]').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${out}/${offline ? 'offline-' : ''}score-${width}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    results.push({ width, offline, previewButton: measurements, errors });
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(`${out}/${offline ? 'offline-' : ''}verification.json`, JSON.stringify(results, null, 2));
console.log(`${offline ? 'Offline' : 'Web'} UI: five widths, keyboard preview, bounded scoring/reset, saved-data isolation, reduced motion, navigation and scoring-screen position passed.`);
