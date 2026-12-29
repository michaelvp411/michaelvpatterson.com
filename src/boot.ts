// Decides who gets the 3D booth. Everyone else keeps the plain page, untouched.
// Kept tiny: three.js and the scene load only after this says yes.

const params = new URLSearchParams(location.search);
const store = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();
if (params.has("plain")) store?.setItem("view", "plain");
if (params.has("booth")) store?.removeItem("view");

function wants3d(): boolean {
  if (store?.getItem("view") === "plain") return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (!matchMedia("(min-width: 900px) and (min-height: 520px)").matches) return false; // phones get the plain page
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const footer = document.querySelector("footer.site p");
const switchLink = (href: string, text: string) => {
  if (!footer) return;
  const a = document.createElement("a");
  a.href = href;
  a.textContent = text;
  footer.append(" ", a);
};

if (wants3d()) {
  const hero = document.querySelector<HTMLElement>("section.hero")!;
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.innerHTML = `<img class="stage-poster" src="/scene/poster-wide.jpg" alt="" decoding="async">
<canvas class="stage-canvas" role="img" aria-label="A trade show booth, still lit, alone in a dark exhibition hall. On it: Michael Patterson's name, a rail of badges from past jobs, a screen showing his talk, a counter, and a pile of Joybeam boxes."></canvas>
<div class="stage-copy"></div>
<div class="stage-hud" hidden>
  <button type="button" class="hud-back">&larr; Back to the aisle</button>
  <button type="button" class="hud-sound" aria-pressed="false">Sound off</button>
  <nav class="hud-list" aria-label="On the booth"><p class="eyebrow">On the booth</p><ul></ul></nav>
  <section class="hud-panel" aria-live="polite" aria-label="Selected item" hidden></section>
</div>
<div class="stage-tip" aria-hidden="true" hidden></div>`;
  const copy = stage.querySelector(".stage-copy")!;
  hero.querySelector(".hero-figure")?.remove(); // the stage itself is the picture
  copy.append(hero);
  const enter = document.createElement("button");
  enter.type = "button";
  enter.className = "btn-quiet stage-enter";
  enter.textContent = "Step up to the booth";
  hero.querySelector(".cta")!.prepend(enter);
  document.querySelector("header.site")!.after(stage);
  document.documentElement.classList.add("has-stage");
  switchLink("?plain", "Plain version");

  import("./scene/main.ts")
    .then((m) => m.start(stage))
    .catch((err) => {
      console.error(err);
      stage.classList.add("is-failed"); // the still and the text stay; the page below is intact
    });
} else if (store?.getItem("view") === "plain") {
  switchLink("?booth", "3D booth");
}
