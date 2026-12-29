// Screenshots the running site at desktop and phone sizes into .shots/.
// Usage: node scripts/shots.mjs [url]   (default http://localhost:4173/)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://localhost:4173/";
mkdirSync(".shots", { recursive: true });
// PW_CHROME lets you reuse a Chromium that is already on the machine.
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
for (const [name, viewport, js] of [
  ["desktop", { width: 1440, height: 900 }, true],
  ["phone", { width: 390, height: 844 }, true],
  ["phone-nojs", { width: 390, height: 844 }, false],
]) {
  const page = await browser.newPage({ viewport, javaScriptEnabled: js, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.screenshot({ path: `.shots/${name}-fold.png` });
  await page.screenshot({ path: `.shots/${name}-full.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth).catch(() => "n/a");
  console.log(name, "horizontal overflow:", overflow);
  await page.close();
}
await browser.close();
