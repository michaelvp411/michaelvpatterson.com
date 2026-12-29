// Drives the 3D booth in a real browser: mouse, keyboard and touch. Screenshots go to .shots/.
// Usage: node scripts/scene-shots.mjs [url]      Exits non-zero if any check fails.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://localhost:4173/";
mkdirSync(".shots", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  " + detail : ""}`);
};
const title = (page) => page.locator(".hud-panel h2").textContent({ timeout: 2000 }).catch(() => null);
const pickables = (page) => page.evaluate(() => document.querySelector(".stage").__pickables());
const open = async (context) => {
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  let bytes = 0;
  page.on("response", async (r) => {
    if (r.url().includes("/media/")) return;
    try { bytes += (await r.body()).length; } catch {}
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return { page, errors, bytes: () => bytes };
};

// ---------- desktop, mouse ----------
{
  const { page, errors, bytes } = await open(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  await page.waitForSelector(".stage-poster");
  await page.screenshot({ path: ".shots/scene-0-poster.png" });
  await page.waitForSelector(".stage.is-live", { timeout: 60000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: ".shots/scene-1-wide.png" });
  check("loads under 8 MB before interactive", bytes() < 8e6, `${(bytes() / 1e6).toFixed(2)} MB`);

  await page.click(".stage-canvas", { position: { x: 900, y: 500 } });
  await page.waitForSelector('.stage[data-shot="close"]', { timeout: 30000 });
  check("clicking the scene zooms in", await page.locator(".hud-back").isVisible());
  await page.screenshot({ path: ".shots/scene-2-close.png" });

  const spots = await pickables(page);
  check("eight things to pick", spots.length === 8, spots.map((s) => s.label).join(" | "));
  const expected = { "The talk": "The Lethal Trifecta Is Already on Your Laptops", "Joybeam": "Joybeam", "Joybeam, reacting": "Joybeam" };
  for (const s of spots) {
    await page.mouse.move(s.x, s.y);
    await page.waitForTimeout(700); // let the pointer drift settle
    const tip = await page.locator(".stage-tip").textContent();
    const now = (await pickables(page)).find((p) => p.label === s.label);
    await page.mouse.click(now.x, now.y);
    await page.waitForTimeout(500);
    const want = expected[s.label] ?? s.label.split(" \u00B7 ")[0];
    const got = await title(page);
    check(`click: ${s.label}`, got === want && tip === s.label, got === want ? "" : `panel says ${got}, tip says ${tip}`);
    if (s.label.startsWith("Okta")) await page.screenshot({ path: ".shots/scene-3-job.png" });
    if (s.label === "Joybeam") await page.screenshot({ path: ".shots/scene-4-joybeam.png" });
    if (s.label === "The talk") {
      await page.waitForTimeout(3000);
      await page.screenshot({ path: ".shots/scene-5-talk.png" });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  await page.click(".hud-sound");
  check("sound turns on", (await page.getAttribute(".hud-sound", "aria-pressed")) === "true");
  await page.click(".hud-sound");
  check("no console errors (mouse)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- desktop, keyboard only ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 1280, height: 720 } }));
  await page.waitForSelector(".stage.is-live", { timeout: 60000 });
  const focusText = () => page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40));
  let reached = false;
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = (await focusText()) === "Step up to the booth";
  }
  check("Tab reaches 'Step up to the booth'", reached);
  await page.keyboard.press("Enter");
  await page.waitForSelector('.stage[data-shot="close"]', { timeout: 30000 });
  check("Enter zooms in and focus moves to Back", (await focusText())?.includes("Back to the aisle"));
  let onDrata = false;
  for (let i = 0; i < 12 && !onDrata; i++) {
    await page.keyboard.press("Tab");
    onDrata = (await focusText()) === "Drata";
  }
  check("Tab reaches the Drata button", onDrata);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check("Enter opens Drata and focus moves to its heading", (await title(page)) === "Drata" && (await focusText()) === "Drata");
  await page.screenshot({ path: ".shots/scene-6-keyboard.png" });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check("Escape closes the panel and returns focus", !(await page.locator(".hud-panel").isVisible()) && (await focusText()) === "Drata");
  await page.keyboard.press("Escape");
  await page.waitForSelector('.stage[data-shot="wide"]', { timeout: 30000 });
  check("Escape again goes back to the aisle", (await focusText()) === "Step up to the booth");
  check("no console errors (keyboard)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- tablet, touch ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }));
  await page.waitForSelector(".stage.is-live", { timeout: 60000 });
  await page.tap(".stage-enter");
  await page.waitForSelector('.stage[data-shot="close"]', { timeout: 60000 });
  const spot = (await pickables(page)).find((s) => s.label.startsWith("Deque"));
  await page.touchscreen.tap(spot.x, spot.y);
  await page.waitForTimeout(500);
  check("tablet: tapping a badge opens it", (await title(page)) === "Deque");
  const listRight = await page.locator(".hud-panel").evaluate((e) => e.getBoundingClientRect().right);
  const firstBadge = Math.min(...(await pickables(page)).filter((s) => s.label.includes("\u00B7")).map((s) => s.x));
  check("tablet: the panel does not cover the badges", listRight < firstBadge - 20, `panel ends ${Math.round(listRight)}, first badge at ${Math.round(firstBadge)}`);
  await page.screenshot({ path: ".shots/scene-7-tablet.png" });
  check("no console errors (touch)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- phone, reduced motion, plain switch: all get the plain page ----------
for (const [name, options, path] of [
  ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, ""],
  ["reduced motion", { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, ""],
  ["?plain", { viewport: { width: 1440, height: 900 } }, "?plain"],
]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  let bytes = 0;
  const files = [];
  page.on("response", async (r) => {
    try { bytes += (await r.body()).length; files.push(r.url().split("/").pop().split("?")[0]); } catch {}
  });
  await page.goto(url + path, { waitUntil: "networkidle" });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(600);
  const stage = await page.locator(".stage").count();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(`${name}: plain page, no 3D files, under 200 KB`, stage === 0 && bytes < 200e3 && !files.some((f) => /glb|main-/.test(f)) && !overflow, `${(bytes / 1e3).toFixed(0)} KB`);
  if (name === "phone") await page.screenshot({ path: ".shots/phone-full.png", fullPage: true });
  await context.close();
}

await browser.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
