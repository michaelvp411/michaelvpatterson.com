// Drives the 3D booth in a real browser and screenshots each state into .shots/.
// Usage: node scripts/scene-shots.mjs [url]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://localhost:4173/";
mkdirSync(".shots", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
let bytes = 0;
page.on("response", async (r) => {
  if (r.url().includes("talk-clip")) return;
  try { bytes += (await r.body()).length; } catch {}
});

await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".stage-poster");
await page.screenshot({ path: ".shots/scene-0-poster.png" });
await page.waitForSelector(".stage.is-live", { timeout: 60000 });
await page.waitForTimeout(1800);
await page.screenshot({ path: ".shots/scene-1-wide.png" });
console.log("bytes before interactive:", bytes);

await page.click(".stage-enter");
await page.waitForTimeout(3200);
await page.screenshot({ path: ".shots/scene-2-close.png" });

// find the first badge on screen and click it
const pt = await page.evaluate(() => {
  const s = document.querySelector(".stage").__scene;
  return s ? true : false;
});
console.log("scene handle:", pt);
const box = await page.locator(".stage-canvas").boundingBox();
let clicked = false;
for (let y = 0.3; y < 0.6 && !clicked; y += 0.01) {
  for (let x = 0.2; x < 0.45 && !clicked; x += 0.005) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
    const cur = await page.evaluate(() => document.querySelector(".stage-canvas").style.cursor);
    if (cur === "pointer") {
      console.log("badge found at", x.toFixed(3), y.toFixed(3));
      // That was the badge's top-left edge. Aim inside it and let the camera's pointer drift settle.
      const cx = box.x + box.width * (x + 0.012), cy = box.y + box.height * (y + 0.04);
      await page.mouse.move(cx, cy);
      await page.waitForTimeout(800);
      await page.mouse.click(cx, cy);
      clicked = true;
    }
  }
}
await page.waitForTimeout(4000);
await page.screenshot({ path: ".shots/scene-3-playing.png" });
console.log("panel visible:", await page.locator(".hud-panel").isVisible());
await page.keyboard.press("Escape");
await page.waitForTimeout(3000);
await page.screenshot({ path: ".shots/scene-4-back.png" });
console.log("errors:", errors);
await browser.close();
