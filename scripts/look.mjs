// Quick look at the booth: one screenshot per camera stop. Usage: node scripts/look.mjs [url]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const url = process.argv[2] ?? "http://localhost:4173/";
mkdirSync(".shots", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
page.on("pageerror", (e) => console.log("pageerror:", String(e)));
await page.goto(url);
await page.waitForSelector(".stage.is-ready", { timeout: 90000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: ".shots/look-0-aisle.png" });
await page.click(".intro-enter");
await page.waitForSelector('.stage[data-shot="booth"]', { timeout: 120000 });
await page.waitForTimeout(800);
await page.screenshot({ path: ".shots/look-1-booth.png" });
const spots = await page.evaluate(() => document.querySelector(".stage").__pickables());
const want = process.argv[3] ? process.argv[3].split(",") : ["The talk", "Okta", "Joybeam", "Trading bot", "Take a card"];
let i = 2;
for (const w of want) {
  const s = (await page.evaluate(() => document.querySelector(".stage").__pickables())).find((p) => p.label.startsWith(w));
  if (!s) { console.log("no spot", w, spots.map((p) => p.label)); continue; }
  await page.mouse.click(s.x, s.y);
  await page.waitForSelector('.stage[data-shot="focus"]', { timeout: 120000 });
  await page.waitForTimeout(w === "The talk" ? 4000 : w === "Trading bot" ? 3000 : 900);
  await page.screenshot({ path: `.shots/look-${i++}-${w.toLowerCase().replace(/\W+/g, "-")}.png` });
  await page.keyboard.press("Escape");
  await page.waitForSelector('.stage[data-shot="booth"]', { timeout: 120000 });
}
await browser.close();
