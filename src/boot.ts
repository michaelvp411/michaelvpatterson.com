// Decides who gets the 3D booth. Everyone else keeps the plain page, untouched.
// Kept tiny: three.js and the scene load only after this says yes.
//
// Nothing is remembered between visits. The visitor can switch to the text version and
// back with one button, and a reload always starts at the booth again.

const params = new URLSearchParams(location.search);
try {
  localStorage.removeItem("view"); // an earlier version stored a choice here, and people got stuck in it
} catch {
  /* storage blocked: nothing to clean up */
}

function wants3d(): boolean {
  if (params.has("plain")) return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

if (wants3d()) {
  const root = document.documentElement;
  const name = document.querySelector("#hi")?.textContent ?? "";
  const tagline = document.querySelector(".tagline")?.textContent ?? "";
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.innerHTML = `<img class="stage-poster" src="/scene/poster-wide.jpg" alt="" decoding="async">
<canvas class="stage-canvas" role="img" aria-label="A trade show booth, still lit, alone in a dark exhibition hall. Its wall carries ${esc(name)}'s name in lit letters, a rail of badges from past jobs and a screen showing his talk. There is a counter with a small Joybeam display, a bell and a holder of cards, and a pile of Joybeam boxes on the floor."></canvas>
<div class="stage-grain" aria-hidden="true"></div>
<div class="intro">
  <p class="intro-kicker">The hall closed hours ago. One booth is still lit.</p>
  <p class="intro-name" role="heading" aria-level="1">${esc(name)}</p>
  <p class="intro-tag">${esc(tagline)}</p>
  <div class="intro-go">
    <div class="intro-progress" role="progressbar" aria-label="Loading the booth"><i></i></div>
    <button type="button" class="intro-enter">Walk up to the booth</button>
    <button type="button" class="intro-enter-sound">Walk up, with sound</button>
  </div>
</div>
<div class="hud" hidden>
  <button type="button" class="hud-back">&larr; Back to the aisle</button>
  <div class="hud-spots"></div>
  <section class="caption" aria-live="polite" aria-label="Selected item" hidden></section>
  <nav class="hud-stops" aria-label="Along the booth">
    <button type="button" class="stop-prev" aria-label="Previous part of the booth">&lsaquo;</button>
    <div><span class="stop-name" aria-live="polite"></span><span class="stop-dots" aria-hidden="true"></span></div>
    <button type="button" class="stop-next" aria-label="Next part of the booth">&rsaquo;</button>
  </nav>
  <p class="hud-hint">${matchMedia("(pointer: coarse)").matches ? (matchMedia("(max-aspect-ratio: 4/5)").matches ? "Swipe to move along the booth. Tap a dot." : "Drag to look around. Tap a dot.") : "Look around. Click anything that catches your eye."}</p>
</div>
<div class="stage-corner">
  <button type="button" class="hud-sound" aria-pressed="false">Sound off</button>
  <button type="button" class="hud-text">Text version</button>
</div>
<div class="stage-tip" aria-hidden="true" hidden></div>`;
  document.body.prepend(stage);
  root.classList.add("immersive");

  // The text version is the plain page underneath. Switching is instant and nothing is stored.
  const returnButton = document.createElement("button");
  returnButton.type = "button";
  returnButton.className = "return-booth";
  returnButton.textContent = "Back to the booth";
  returnButton.hidden = true;
  document.body.append(returnButton);
  let booth: { pause(paused: boolean): void } | undefined;
  function textVersion(on: boolean) {
    root.classList.toggle("immersive", !on);
    stage.hidden = on;
    returnButton.hidden = !on;
    booth?.pause(on);
    scrollTo(0, 0);
    if (on) document.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
    else stage.querySelector<HTMLElement>(".hud-text")?.focus({ preventScroll: true });
  }
  stage.querySelector(".hud-text")!.addEventListener("click", () => textVersion(true));
  returnButton.addEventListener("click", () => textVersion(false));

  import("./scene/main.ts")
    .then((m) => m.start(stage))
    .then((b) => {
      booth = b;
      stage.classList.add("is-ready");
    })
    .catch((err) => {
      console.error(err);
      textVersion(true); // the plain page has everything
      returnButton.remove();
    });
}
