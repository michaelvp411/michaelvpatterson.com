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
const SLOW = 120000; // the test browser draws in software
const title = (page) => page.locator(".caption h2").textContent({ timeout: 2000 }).catch(() => null);
const pickables = (page) => page.evaluate(() => document.querySelector(".stage").__pickables());
const at = (page, shot) => page.waitForSelector(`.stage[data-shot="${shot}"]`, { timeout: SLOW });
const focusName = (page) =>
  page.evaluate(() => (document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || "").trim().slice(0, 60));
const open = async (context, path = "") => {
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  let bytes = 0;
  page.on("response", async (r) => {
    if (r.url().includes("/media/")) return;
    try { bytes += (await r.body()).length; } catch {}
  });
  await page.goto(url + path, { waitUntil: "domcontentloaded" });
  return { page, errors, bytes: () => bytes };
};

// ---------- desktop, mouse ----------
{
  const { page, errors, bytes } = await open(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  await page.waitForSelector(".stage-poster");
  await page.screenshot({ path: ".shots/scene-0-poster.png" });
  await page.waitForSelector(".stage.is-ready", { timeout: SLOW });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: ".shots/scene-1-aisle.png" });
  check("loads under 8 MB before interactive", bytes() < 8e6, `${(bytes() / 1e6).toFixed(2)} MB`);
  check("the booth fills the window and the page does not scroll", await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));

  await page.click(".stage-canvas", { position: { x: 720, y: 400 } });
  await at(page, "booth");
  check("clicking the scene walks up to the booth", await page.locator(".hud-back").isVisible());
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".shots/scene-2-booth.png" });

  const spots = await pickables(page);
  check("thirteen things to pick", spots.length === 13, spots.map((s) => s.label).join(" | "));
  const expected = {
    "The talk": "The Lethal Trifecta Is Already on Your Laptops",
    "Take a card": "Michael Patterson",
    "Ring for service": null, // toys: they react, the camera stays
    "Joybeam, yellow": "Joybeam", // the camera goes right up to the device
    "Joybeam, orange": "Joybeam",
    "Joybeam, purple": "Joybeam",
  };
  for (const s of spots) {
    const before = (await pickables(page)).find((p) => p.label === s.label);
    await page.mouse.move(before.x, before.y);
    await page.waitForTimeout(900); // let the view settle under the pointer
    const tip = await page.locator(".stage-tip").textContent();
    const now = (await pickables(page)).find((p) => p.label === s.label);
    await page.mouse.click(now.x, now.y);
    const want = s.label in expected ? expected[s.label] : s.label.split(" \u00B7 ")[0];
    if (want === null) {
      await page.waitForTimeout(600);
      check(`click: ${s.label}`, tip === s.label && (await page.getAttribute(".stage", "data-level")) === "booth", `tip says ${tip}`);
      continue;
    }
    await at(page, "focus");
    await page.waitForTimeout(700);
    const got = await title(page);
    check(`click: ${s.label}`, got === want && tip === s.label, got === want ? `tip says ${tip}` : `caption says ${got}, tip says ${tip}`);
    const shot = { "Okta": "3-badge", "Joybeam": "4-joybeam", "Joybeam, yellow": "4-device", "Joybeam, purple": "4-device-purple", "Trading bot": "5-todo", "Take a card": "6-cards" }[s.label.split(" \u00B7 ")[0]];
    if (s.label === "Trading bot") await page.waitForTimeout(2500); // its flaps open once the camera is there
    if (shot) await page.screenshot({ path: `.shots/scene-${shot}.png` });
    if (s.label === "The talk") {
      await page.waitForTimeout(4000);
      await page.screenshot({ path: ".shots/scene-7-talk.png" });
    }
    if (s.label === "Trading bot") check("the missing venture shows a visible TODO", (await page.locator(".cap-todo").count()) === 1);
    if (s.label === "Trading bot") check("the opened carton's note is in the caption", (await page.locator(".caption").textContent()).includes("shhhh top secret"));
    await page.keyboard.press("Escape");
    await at(page, "booth");
  }
  const memes = await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("/media/memes/")).length);
  check("the Joybeam screens are playing clips", memes >= 3, `${memes} clips requested`);
  await page.click(".hud-sound");
  check("sound turns on", (await page.getAttribute(".hud-sound", "aria-pressed")) === "true");
  await page.click(".hud-sound");

  // The bug Michael hit: go back to the aisle, then get in again. Three ways in.
  await page.click(".hud-back");
  await at(page, "aisle");
  check("back to the aisle shows the way in again", await page.locator(".intro-enter").isVisible());
  await page.click(".intro-enter");
  await at(page, "booth");
  check("in again by the button", (await page.getAttribute(".stage", "data-level")) === "booth");
  await page.keyboard.press("Escape");
  await at(page, "aisle");
  await page.click(".stage-canvas", { position: { x: 300, y: 300 } });
  await at(page, "booth");
  check("in again by clicking the scene", (await page.getAttribute(".stage", "data-level")) === "booth");
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 200);
  await at(page, "aisle");
  await page.waitForTimeout(1000);
  await page.mouse.wheel(0, -200);
  await at(page, "booth");
  check("out and in again by the wheel", (await page.getAttribute(".stage", "data-level")) === "booth");

  // text version and back, with nothing remembered
  await page.click(".hud-text");
  check("text version shows the plain page", (await page.locator("main h1").isVisible()) && !(await page.locator(".stage").isVisible()));
  await page.screenshot({ path: ".shots/scene-8-text.png" });
  await page.click(".return-booth");
  check("back to the booth from the text version", (await page.locator(".stage").isVisible()) && (await page.getAttribute(".stage", "data-level")) === "booth");
  const stored = await page.evaluate(() => Object.keys(localStorage).length + document.cookie.length);
  check("nothing is stored between visits", stored === 0, `${stored}`);
  await page.goto(url + "?plain", { waitUntil: "domcontentloaded" });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  check("after a visit to ?plain, the next visit is the booth again", (await page.locator(".stage").count()) === 1);
  check("no console errors (mouse)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- desktop, keyboard only ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 1280, height: 720 } }));
  await page.waitForSelector(".stage.is-ready", { timeout: SLOW });
  let reached = false;
  for (let i = 0; i < 8 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = (await focusName(page)) === "Walk up to the booth";
  }
  check("Tab reaches 'Walk up to the booth'", reached);
  await page.keyboard.press("Enter");
  await at(page, "booth");
  check("Enter walks up and focus moves to Back", (await focusName(page)).includes("Back to the aisle"), await focusName(page));
  let onDrata = false;
  for (let i = 0; i < 16 && !onDrata; i++) {
    await page.keyboard.press("Tab");
    onDrata = (await focusName(page)).startsWith("Drata");
  }
  check("Tab reaches the Drata badge", onDrata);
  await page.screenshot({ path: ".shots/scene-9-keyboard-focus.png" });
  await page.keyboard.press("Enter");
  await at(page, "focus");
  check("Enter opens Drata and focus moves to its heading", (await title(page)) === "Drata" && (await focusName(page)) === "Drata");
  await page.screenshot({ path: ".shots/scene-10-keyboard.png" });
  await page.keyboard.press("Escape");
  await at(page, "booth");
  check("Escape steps back and returns focus to the badge", !(await page.locator(".caption").isVisible()) && (await focusName(page)).startsWith("Drata"));
  await page.keyboard.press("Escape");
  await at(page, "aisle");
  check("Escape again goes back to the aisle", (await focusName(page)) === "Walk up to the booth", await focusName(page));
  check("no console errors (keyboard)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- tablet, touch ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }));
  await page.waitForSelector(".stage.is-ready", { timeout: SLOW });
  await page.tap(".intro-enter");
  await at(page, "booth");
  const spot = (await pickables(page)).find((s) => s.label.startsWith("Deque"));
  await page.touchscreen.tap(spot.x, spot.y);
  await at(page, "focus");
  check("tablet: tapping a badge opens it", (await title(page)) === "Deque");
  await page.waitForTimeout(600);
  await page.screenshot({ path: ".shots/scene-11-tablet.png" });
  check("no console errors (touch)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- phone, upright: the booth, by touch ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }));
  await page.waitForSelector(".stage.is-ready", { timeout: SLOW });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: ".shots/phone-0-aisle.png" });
  check("phone: the booth, not the plain page", (await page.locator(".stage").count()) === 1 && !(await page.locator("main").isVisible()));
  check("phone: nothing wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.tap(".intro-enter");
  await at(page, "booth");
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".shots/phone-1-booth.png" });
  // a swipe moves one stop along the booth and must not count as a tap
  const client = await page.context().newCDPSession(page);
  const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const swipe = async (from, to) => {
    await touch("touchStart", from, 420);
    for (let i = 1; i <= 8; i++) await touch("touchMove", from + ((to - from) * i) / 8, 420);
    await touch("touchEnd", to, 420);
    await page.waitForTimeout(300);
    await at(page, "booth");
  };
  await swipe(300, 100);
  check("phone: a swipe moves to the next stop without picking anything", (await page.getAttribute(".stage", "data-stop")) === "1" && (await page.getAttribute(".stage", "data-level")) === "booth");
  await swipe(100, 300);
  check("phone: a swipe back returns to the first stop", (await page.getAttribute(".stage", "data-stop")) === "0");
  const names = ["badges", "talk", "counter", "joybeam"];
  for (const [i, label, want] of [[0, "Okta", "Okta"], [1, "The talk", "The Lethal Trifecta Is Already on Your Laptops"], [2, "Take a card", "Michael Patterson"], [3, "Joybeam, orange", "Joybeam"]]) {
    await page.tap(".stop-next");
    await page.waitForTimeout(300);
    await at(page, "booth");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `.shots/phone-2-stop-${names[i]}.png` });
    const all = await pickables(page);
    const spot = all.find((s) => s.label.startsWith(label));
    const onScreen = spot.x > 10 && spot.x < 380 && spot.y > 70 && spot.y < 740;
    check(`phone: ${label} is in view at the "${names[i]}" stop`, onScreen, `${Math.round(spot.x)}, ${Math.round(spot.y)}`);
    // a blunt finger: 14 px off the marker still means that marker
    await page.touchscreen.tap(spot.x + 10, spot.y + 10);
    await at(page, "focus");
    await page.waitForTimeout(label === "The talk" ? 3500 : 800);
    check(`phone: a tap near ${label} opens it`, (await title(page)) === want, `${await title(page)}`);
    const overflow = await page.evaluate(() => [...document.querySelectorAll(".caption *")].some((e) => e.getBoundingClientRect().right > innerWidth + 1));
    check(`phone: ${label} caption fits the screen`, !overflow);
    await page.screenshot({ path: `.shots/phone-3-${names[i]}.png` });
    if (i === 0) {
      await page.touchscreen.tap(195, 330); // a stray tap on the wall
      await page.waitForTimeout(700);
      check("phone: a stray tap does not throw you back", (await page.getAttribute(".stage", "data-level")) === "focus");
    }
    await page.tap(".hud-back");
    await at(page, "booth");
    check(`phone: Back returns to the "${names[i]}" stop`, (await page.getAttribute(".stage", "data-stop")) === String(i + 1));
  }
  {
    // still at the Joybeam stop: the carton beside the boxes opens there too
    const spot = (await pickables(page)).find((s) => s.label === "Trading bot");
    check("phone: Trading bot is in view at the \"joybeam\" stop", spot.x > 10 && spot.x < 380 && spot.y > 70 && spot.y < 740, `${Math.round(spot.x)}, ${Math.round(spot.y)}`);
    await page.touchscreen.tap(spot.x + 10, spot.y + 10);
    await at(page, "focus");
    await page.waitForTimeout(3000);
    check("phone: a tap near Trading bot opens it", (await title(page)) === "Trading bot", `${await title(page)}`);
    await page.screenshot({ path: ".shots/phone-3-todo.png" });
    await page.tap(".hud-back");
    await at(page, "booth");
  }
  check("no console errors (phone)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- phone on its side ----------
{
  const { page, errors } = await open(await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }));
  await page.waitForSelector(".stage.is-ready", { timeout: SLOW });
  await page.tap(".intro-enter");
  await at(page, "booth");
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".shots/phone-4-landscape.png" });
  const spot = (await pickables(page)).find((s) => s.label.startsWith("Joybeam"));
  await page.touchscreen.tap(spot.x, spot.y);
  await at(page, "focus");
  await page.waitForTimeout(800);
  check("phone on its side: tapping the boxes opens Joybeam", (await title(page)) === "Joybeam");
  await page.screenshot({ path: ".shots/phone-5-landscape-focus.png" });
  check("no console errors (phone on its side)", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---------- reduced motion, plain switch, phone with ?plain: all get the plain page ----------
for (const [name, options, path] of [
  ["phone ?plain", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "?plain"],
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
  if (name === "phone ?plain") await page.screenshot({ path: ".shots/phone-full.png", fullPage: true });
  await context.close();
}

await browser.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
