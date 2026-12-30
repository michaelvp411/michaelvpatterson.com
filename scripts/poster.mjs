// Screenshots the live booth from the aisle, with nothing on top of it, into public/scene/poster-wide.jpg.
// The page shows this still while the booth loads and then fades to the live scene, so the two must match.
// Usage: node scripts/poster.mjs [url]
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:4173/";
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await page.goto(url + "?fx", { waitUntil: "domcontentloaded" });
await page.waitForSelector(".stage.is-ready", { timeout: 180000 });
await page.addStyleTag({ content: ".intro, .hud, .stage-corner, .stage-tip, .stage-grain, .stage-poster { display: none !important; } .stage-canvas { transition: none !important; opacity: 1 !important; }" });
await page.waitForTimeout(6000);
await page.screenshot({ path: "public/scene/poster-wide.jpg", type: "jpeg", quality: 78 });
await browser.close();
console.log("wrote public/scene/poster-wide.jpg");
