// The live booth. Loaded only after boot.ts has decided this visitor gets 3D
// and has already put the still image on screen.
import {
  AdditiveBlending,
  Box3,
  Color,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { content } from "../content.ts";
import anchorData from "./anchors.json";
import { describe, materialsOf } from "./items.ts";
import { air } from "./objects/air.ts";
import { badges } from "./objects/badges.ts";
import { bell } from "./objects/bell.ts";
import { boxes } from "./objects/boxes.ts";
import { cards } from "./objects/cards.ts";
import { display } from "./objects/display.ts";
import { screen } from "./objects/screen.ts";
import { createSound } from "./sound.ts";
import type { Anchors, Ctx, Item, SceneEvents, SceneModule } from "./types.ts";

const anchors = anchorData as unknown as Anchors;

interface Pose {
  pos: Vector3;
  look: Vector3;
  lens: number;
}
const pose = (s: { cam: number[]; look: number[]; lens: number }): Pose => ({
  pos: new Vector3().fromArray(s.cam),
  look: new Vector3().fromArray(s.look),
  lens: s.lens,
});
// Cameras come from blender/booth.py CAMS by way of anchors.json.
const SHOTS = Object.fromEntries(Object.entries(anchors.shots).map(([k, v]) => [k, pose(v)])) as Record<string, Pose>;

/** Where the camera goes for an item. */
function shotFor(item: Item): Pose {
  if (item.kind === "talk") return SHOTS.screen;
  if (item.kind === "contact") return SHOTS.counter;
  if (item.kind === "job") {
    const b = anchors.badges[item.index];
    const look = new Vector3().fromArray(b.center);
    return { pos: look.clone().add(new Vector3(0.04, 0.02, 0.68)), look, lens: 34 };
  }
  if (item.device !== undefined) {
    // right up to the device, square on to its screen
    const j = anchors.joys[item.device];
    const look = new Vector3().fromArray(j.center);
    const normal = new Vector3().fromArray(j.right).cross(new Vector3().fromArray(j.up));
    return { pos: look.clone().addScaledVector(normal, 0.5).add(new Vector3(0, 0.04, 0)), look, lens: 32 };
  }
  if (item.index === 0) return SHOTS.boxes;
  // over the carton, looking down into it at the note
  const look = new Vector3().fromArray(anchors.todo.note.center);
  return { pos: look.clone().add(new Vector3(-0.1, 0.8, 0.72)), look, lens: 32 };
}

// On an upright phone the whole booth does not fit at a readable size, so the booth is seen from a row of
// stops instead: swipe (or use the arrows) to move along it. In three.js axes.
const STOPS: { name: string; pose: Pose }[] = [
  { name: "The booth", pose: SHOTS.home },
  { name: "Badges", pose: { pos: new Vector3(-1.12, 1.6, 0.85), look: new Vector3(-1.12, 1.62, -1.43), lens: 30 } },
  { name: "The talk", pose: { pos: new Vector3(-0.15, 1.5, 1.45), look: new Vector3(0.95, 1.42, -1.4), lens: 30 } }, // from beside the counter, not over it
  { name: "Counter", pose: { pos: new Vector3(0.6, 1.6, 2.75), look: new Vector3(1.08, 1.18, 1.0), lens: 30 } },
  { name: "Joybeam", pose: { pos: new Vector3(-1.45, 1.3, 3.0), look: new Vector3(-0.92, 0.3, 0.6), lens: 30 } },
];

type Level = "aisle" | "booth" | "focus";
/** How far the view turns with the pointer, in radians: [yaw, pitch]. */
const LOOK: Record<Level, [number, number]> = { aisle: [0.035, 0.02], booth: [0.2, 0.09], focus: [0.05, 0.03] };

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Booth {
  /** Stop drawing (the visitor switched to the text version) or start again. */
  pause(paused: boolean): void;
}

export async function start(stage: HTMLElement): Promise<Booth> {
  const params = new URLSearchParams(location.search);
  const canvas = stage.querySelector<HTMLCanvasElement>(".stage-canvas")!;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  scene.background = new Color(0x000000);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.15, 90);

  const progress = stage.querySelector<HTMLElement>(".intro-progress i");
  const gltf = await new GLTFLoader().loadAsync("/scene/booth.glb", (e) => {
    if (progress && e.total) progress.style.transform = `scaleX(${Math.min(1, e.loaded / e.total)})`;
  });
  const root = gltf.scene;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const glowing: MeshBasicMaterial[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    // Light is already in the textures: draw everything unlit.
    const old = o.material as MeshStandardMaterial;
    if (old.map) old.map.anisotropy = maxAniso;
    const m = new MeshBasicMaterial({ map: old.map, color: old.map ? 0xffffff : old.color });
    if (!old.map) {
      // lettering sits a hair in front of what it is printed on
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -2;
    }
    if (old.name.startsWith("glow_")) {
      m.color.multiplyScalar(1.3); // lit letters: brighter than white, so they bloom
      m.userData.base = m.color.clone();
      glowing.push(m);
    }
    o.material = m;
    old.dispose();
  });
  scene.add(root);

  // ----- modules: one per object on the booth -----
  const listeners: { [K in keyof SceneEvents]?: ((d: SceneEvents[K]) => void)[] } = {};
  const pickable: { object: Object3D; owner: SceneModule; label: string; center: Vector3; button?: HTMLButtonElement }[] = [];
  let mounting: SceneModule;
  const ctx: Ctx = {
    scene,
    camera,
    root,
    content,
    anchors,
    pick: (object, label, center) =>
      pickable.push({
        object, owner: mounting, label,
        center: center ? new Vector3().fromArray(center) : new Box3().setFromObject(object).getCenter(new Vector3()),
      }),
    on: (event, fn) => ((listeners[event] ??= []) as unknown[]).push(fn),
    emit: (event, data) => listeners[event]?.forEach((fn) => fn(data)),
  };
  const modules: SceneModule[] = [screen(), badges(), boxes(), cards(), bell(), display(), air()];
  for (const m of modules) {
    mounting = m;
    m.mount(ctx);
  }

  // A polished floor: the booth drawn again upside down and dim, with the floor's own light added on top.
  // Built after the modules mount so that it picks up the screens' live materials.
  const REFLECTIVITY = 0.07; // linear light, so this reads brighter than it sounds
  const FALLOFF = 2.4; // per metre above the floor: only what is near the ground reflects
  for (const name of ["floor", "floor_far"]) {
    const floor = root.getObjectByName(name);
    if (!floor) continue;
    for (const m of materialsOf<MeshBasicMaterial>(floor)) {
      if (!m.map) continue;
      m.blending = AdditiveBlending;
      m.depthWrite = false;
    }
    floor.traverse((o) => (o.renderOrder = 1));
  }
  const mirror = root.clone(true);
  mirror.scale.y = -1;
  for (const name of ["floor", "floor_far", "hall"]) mirror.getObjectByName(name)?.removeFromParent();
  mirror.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = (o.material as MeshBasicMaterial).clone(); // shares the texture, so a playing screen reflects too
    m.color.multiplyScalar(REFLECTIVITY);
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vDepth;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvDepth = -(modelMatrix * vec4(transformed, 1.0)).y;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vDepth;")
        .replace("#include <opaque_fragment>", `#include <opaque_fragment>\ngl_FragColor.rgb *= exp(-vDepth * ${FALLOFF.toFixed(2)});`);
    };
    o.material = m;
  });
  scene.add(mirror);

  // ----- picture: bloom on what glows; dropped if the machine cannot keep up -----
  let fx = !params.has("nofx");
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.55, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // ----- camera -----
  let level: Level = "aisle";
  const from: Pose = { pos: SHOTS.wide.pos.clone(), look: SHOTS.wide.look.clone(), lens: SHOTS.wide.lens };
  let to: Pose = SHOTS.wide;
  let travel = 1; // 0 at the start of a move, 1 when the camera has arrived
  let duration = 1;
  let walking = false; // the move in from the aisle bobs like footsteps
  const now: Pose = { pos: new Vector3(), look: new Vector3(), lens: 30 };
  const pointer = new Vector2(0, 0);
  const drift = new Vector2(0, 0);
  const reach = new Vector2(...LOOK.aisle);
  const dir = new Vector3();
  const right = new Vector3();
  const UP = new Vector3(0, 1, 0);
  const LIFT = 0.13; // share of the window height
  let lift = 0;
  let idle = 1;
  let pull = 1;
  const lookTarget = new Vector2();
  const MAX_HALF_V = (38 * Math.PI) / 180;
  const STEP_BACK: Record<Level, number> = { aisle: 0.78, booth: 1.12, focus: 1.8 }; // at most this many times further
  let stop = 0; // which of STOPS, on an upright phone
  const tall = () => camera.aspect < 0.8;
  const home = () => (tall() ? STOPS[stop].pose : SHOTS.home);
  let narrowSubject = false; // a badge fits an upright phone as it is

  function go(next: Pose, seconds: number, walk = false) {
    from.pos.copy(now.pos);
    from.look.copy(now.look);
    from.lens = now.lens;
    to = next;
    travel = 0;
    duration = seconds;
    walking = walk;
  }

  function placeCamera(t: number, dt: number) {
    travel = Math.min(1, travel + dt / duration);
    const k = ease(travel);
    now.pos.lerpVectors(from.pos, to.pos, k);
    now.look.lerpVectors(from.look, to.look, k);
    now.lens = from.lens + (to.lens - from.lens) * k;
    // Fit: wide windows see more at the sides, narrow ones more above and below.
    // A tall window (a phone held upright) would need an absurdly wide angle to fit the whole width, so the
    // angle is capped and the camera steps back instead: all the way in the aisle, part of the way at the
    // booth, where dragging looks left and right.
    const a = camera.aspect;
    const design = 18 / now.lens; // tan of half the horizontal angle the shot was framed for
    let halfV = Math.atan(a >= 16 / 9 ? 10.125 / now.lens : design / a);
    let back = 1;
    if (halfV > MAX_HALF_V) {
      halfV = MAX_HALF_V;
      back = Math.min(
        design / (Math.tan(halfV) * a),
        level === "focus" && narrowSubject ? 1.1 : level === "booth" && stop > 0 ? 1 : STEP_BACK[level],
      );
    }
    pull += (back - pull) * Math.min(1, dt * 3);
    camera.fov = (halfV * 2 * 180) / Math.PI;
    now.pos.sub(now.look).multiplyScalar(pull).add(now.look);

    // the view turns a little with the pointer, more once you are standing at the booth
    reach.lerp(lookTarget.set(...LOOK[level]).multiplyScalar(touching && !tall() && level === "booth" ? 2.4 : 1), Math.min(1, dt * 2));
    dir.subVectors(now.look, now.pos);
    const distance = dir.length();
    dir.normalize();
    right.crossVectors(dir, UP).normalize();
    dir.applyAxisAngle(UP, -drift.x * reach.x);
    dir.applyAxisAngle(right, drift.y * reach.y);
    camera.position.copy(now.pos).addScaledVector(right, drift.x * 0.12);
    camera.position.y += drift.y * 0.04;
    // never quite still: a held breath, and footsteps on the way in
    camera.position.y += Math.sin(t * 0.9) * 0.004;
    camera.position.x += Math.sin(t * 0.53) * 0.004;
    idle += ((level === "aisle" ? 1 : 0) - idle) * Math.min(1, dt * 1.2);
    camera.position.addScaledVector(dir, (0.35 + Math.sin(t * 0.11) * 0.35) * idle); // in the aisle: drifting closer and back
    if (walking && travel < 1) camera.position.y += Math.abs(Math.sin(k * Math.PI * 5)) * 0.022 * Math.sin(travel * Math.PI);
    camera.lookAt(dir.multiplyScalar(distance).add(camera.position));
    // with a caption up, the subject sits a little higher in the frame, clear of the words
    lift += ((level === "focus" ? (a < 1 ? LIFT * 1.5 : LIFT) : 0) - lift) * Math.min(1, dt * 2.5);
    const { clientWidth: w, clientHeight: h } = stage;
    camera.setViewOffset(w, h, 0, Math.round(lift * h), w, h);
    camera.updateProjectionMatrix();
  }
  now.pos.copy(SHOTS.wide.pos);
  now.look.copy(SHOTS.wide.look);

  // ----- what the page shows on top: very little -----
  const intro = stage.querySelector<HTMLElement>(".intro")!;
  const hud = stage.querySelector<HTMLElement>(".hud")!;
  const back = hud.querySelector<HTMLButtonElement>(".hud-back")!;
  const soundButton = stage.querySelector<HTMLButtonElement>(".hud-sound")!;
  const spots = hud.querySelector<HTMLElement>(".hud-spots")!;
  const caption = hud.querySelector<HTMLElement>(".caption")!;
  const tip = stage.querySelector<HTMLElement>(".stage-tip")!;
  const sound = createSound();
  let soundOn = false;
  let opener: HTMLElement | null = null; // set when the keyboard opened something, so focus can return

  // Every pickable has a real button, placed over the object. It shows as a small marker until the
  // visitor has picked something, and it is how keyboard and screen-reader users reach the object.
  for (const p of pickable) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "spot";
    b.setAttribute("aria-label", p.label);
    b.innerHTML = `<span>${esc(p.label)}</span>`;
    b.addEventListener("click", (e) => {
      opener = e.detail === 0 ? b : null; // detail 0: the keyboard, not a pointer
      p.owner.input({ type: "click", object: p.object });
    });
    spots.append(b);
    p.button = b;
  }
  const projected = new Vector3();
  function placeSpots() {
    const { clientWidth: w, clientHeight: h } = stage;
    camera.updateMatrixWorld();
    for (const p of pickable) {
      projected.copy(p.center).project(camera);
      const visible = projected.z < 1 && Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1;
      p.button!.style.transform = `translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px)`;
      p.button!.classList.toggle("is-off", !visible);
    }
  }

  function setSound(on: boolean) {
    soundOn = on;
    soundButton.setAttribute("aria-pressed", String(on));
    soundButton.textContent = `Sound ${on ? "on" : "off"}`;
    sound.set(on);
    ctx.emit("sound", { on });
  }
  soundButton.addEventListener("click", () => setSound(!soundOn));

  function setLevel(next: Level) {
    level = next;
    stage.dataset.level = next;
    intro.hidden = next !== "aisle";
    hud.hidden = next === "aisle";
    back.innerHTML = `\u2190 Back<span> to the ${next === "focus" ? "booth" : "aisle"}</span>`;
    tip.hidden = true;
  }

  // the row of stops, for upright phones
  const stops = hud.querySelector<HTMLElement>(".hud-stops")!;
  const stopName = stops.querySelector<HTMLElement>(".stop-name")!;
  const stopDots = stops.querySelector<HTMLElement>(".stop-dots")!;
  stopDots.innerHTML = STOPS.map(() => "<i></i>").join("");
  function setStop(next: number, move = true) {
    stop = Math.max(0, Math.min(STOPS.length - 1, next));
    stage.dataset.stop = String(stop);
    stopName.textContent = STOPS[stop].name;
    [...stopDots.children].forEach((d, i) => d.classList.toggle("is-on", i === stop));
    stops.querySelector<HTMLButtonElement>(".stop-prev")!.disabled = stop === 0;
    stops.querySelector<HTMLButtonElement>(".stop-next")!.disabled = stop === STOPS.length - 1;
    if (move && level === "booth") go(home(), 1.1);
  }
  stops.querySelector(".stop-prev")!.addEventListener("click", () => setStop(stop - 1));
  stops.querySelector(".stop-next")!.addEventListener("click", () => setStop(stop + 1));

  function enter(withSound = false) {
    if (level !== "aisle") return;
    if (withSound) setSound(true);
    setLevel("booth");
    setStop(0, false);
    go(home(), 4.2, true);
    for (let i = 0; i < 6; i++) sound.step(0.35 + i * 0.6);
    back.focus({ preventScroll: true });
  }
  function leave() {
    setLevel("aisle");
    go(SHOTS.wide, 3.2);
    intro.querySelector<HTMLButtonElement>(".intro-enter")!.focus({ preventScroll: true });
  }
  function stepBack() {
    if (level === "focus") ctx.emit("stop", undefined);
    else if (level === "booth") leave();
  }
  intro.querySelector(".intro-enter")!.addEventListener("click", () => enter(false));
  intro.querySelector(".intro-enter-sound")!.addEventListener("click", () => enter(true));
  back.addEventListener("click", stepBack);
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !stage.hidden) stepBack();
  });
  let wheelAt = 0;
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (performance.now() - wheelAt < 900 || Math.abs(e.deltaY) < 8) return;
      wheelAt = performance.now();
      if (e.deltaY < 0) enter();
      else stepBack();
    },
    { passive: false },
  );

  ctx.on("show", (item) => {
    hud.classList.add("is-picked");
    sound.tick();
    setLevel("focus");
    narrowSubject = item.kind === "job" || (item.kind === "venture" && (item.device !== undefined || item.index > 0)); // one device, or the carton
    go(shotFor(item), 1.5);
    const card = describe(item, content);
    const links = card.links
      .map((l, i) => {
        const primary = item.kind === "contact" && i === 0 ? ' class="is-primary"' : "";
        return `<li><a href="${esc(l.url)}"${primary} rel="noopener"${l.url.startsWith("http") ? ' target="_blank"' : ""}>${esc(l.label)} <span>${esc(l.handle)}</span></a></li>`;
      })
      .join("");
    caption.innerHTML = `<p class="eyebrow">${esc(card.eyebrow)}</p>
<h2 tabindex="-1">${esc(card.title)}</h2>
${card.sub ? `<p class="cap-sub">${esc(card.sub)}</p>` : ""}
${card.lines.map((n) => `<p class="cap-line">${esc(n)}</p>`).join("")}
${card.todo ? `<p class="cap-todo"><strong>TODO</strong> ${esc(card.todo)}</p>` : ""}
${card.inside ? `<p class="cap-now">In the box, a note: \u201C${esc(card.inside)}\u201D</p>` : ""}
${card.clip ? `<p class="cap-now">Playing on the screen${soundOn ? "" : ", muted. Turn the sound on to hear it"}.</p>` : ""}
${item.kind === "venture" && item.device !== undefined ? `<p class="cap-now">Tap the screen for the next meme.</p>` : ""}
${links ? `<ul class="cap-links">${links}</ul>` : ""}`;
    caption.hidden = false;
    if (opener) caption.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
  });
  const closeCaption = () => {
    caption.hidden = true;
    if (level === "focus") {
      setLevel("booth");
      go(home(), 1.4);
    }
    opener?.focus({ preventScroll: true });
    opener = null;
  };
  ctx.on("stop", closeCaption);
  // a clip that ends leaves the visitor where they are, with the caption still up
  ctx.on("ring", () => sound.bell());

  // ----- pointer -----
  const ray = new Raycaster();
  const ndc = new Vector2();
  let hovered: (typeof pickable)[number] | null = null;

  function hit(e: MouseEvent) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (level === "aisle") return null;
    ray.setFromCamera(ndc, camera);
    let best: (typeof pickable)[number] | null = null;
    let nearest = Infinity;
    for (const p of pickable) {
      const d = ray.intersectObject(p.object, true)[0]?.distance ?? Infinity;
      if (d < nearest) [best, nearest] = [p, d];
    }
    return best;
  }
  function hover(p: typeof hovered) {
    if (p === hovered) return;
    if (hovered) hovered.owner.input({ type: "leave", object: hovered.object });
    if (p) p.owner.input({ type: "hover", object: p.object });
    hovered = p;
  }
  // Touch: drag to look around. The view stays where it was left; a drag is not a tap.
  // An upright phone: a swipe moves one stop along the booth, and the view leans with the finger meanwhile.
  let down: { x: number; y: number; lastX: number; lastY: number } | null = null;
  let dragged = false;
  let touching = false; // the last pointer was a finger
  canvas.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY };
    dragged = false;
    touching = e.pointerType === "touch";
  });
  const release = (e: PointerEvent) => {
    if (down && e.pointerType === "touch" && tall()) {
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (level === "booth" && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) setStop(stop + (dx < 0 ? 1 : -1));
      pointer.set(0, 0); // the view settles back
    }
    down = null;
  };
  addEventListener("pointerup", release);
  addEventListener("pointercancel", release);
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") {
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) dragged = true;
      // movementX is not reliable for fingers on every phone: keep our own last position
      const mx = e.clientX - down.lastX;
      const my = e.clientY - down.lastY;
      down.lastX = e.clientX;
      down.lastY = e.clientY;
      pointer.x = Math.max(-1, Math.min(1, pointer.x - (mx / stage.clientWidth) * 2.4));
      pointer.y = Math.max(-1, Math.min(1, pointer.y + (my / stage.clientHeight) * 2));
      return;
    }
    const p = hit(e);
    pointer.copy(ndc);
    hover(p);
    canvas.style.cursor = p || level === "aisle" ? "pointer" : "";
    tip.hidden = !p;
    if (p) {
      tip.textContent = p.label;
      const r = stage.getBoundingClientRect();
      tip.style.transform = `translate(${e.clientX - r.left + 16}px, ${e.clientY - r.top + 18}px)`;
    }
  });
  canvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    pointer.set(0, 0);
    hover(null);
    tip.hidden = true;
  });
  canvas.addEventListener("click", (e) => {
    if (dragged) return;
    if (level === "aisle") return enter();
    let p = hit(e);
    if (touching) {
      // A finger is blunt: a tap near a marker means that marker, whatever is exactly under the finger.
      const r = canvas.getBoundingClientRect();
      let nearest = 44; // CSS pixels
      for (const q of pickable) {
        projected.copy(q.center).project(camera);
        if (projected.z > 1) continue;
        const d = Math.hypot(r.left + ((projected.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - projected.y) / 2) * r.height - e.clientY);
        if (d < nearest) [p, nearest] = [q, d];
      }
    }
    opener = null; // pointer users keep their place; focus stays put
    if (p) p.owner.input({ type: "click", object: p.object });
    // a mouse click on nothing steps back; a stray tap does not, the Back button is for that
    else if (level === "focus" && !touching) ctx.emit("stop", undefined);
  });

  // For the browser checks in scripts/: where each pickable is on screen right now.
  (stage as HTMLElement & { __pickables?: unknown }).__pickables = () => {
    const r = canvas.getBoundingClientRect();
    const c = new Vector3();
    return pickable.map((p) => {
      c.copy(p.center).project(camera);
      return { label: p.label, x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
    });
  };

  // ----- loop -----
  let paused = false;
  const showFps = params.has("fps");
  let last = performance.now();
  let frames = 0;
  let fpsFrames = 0;
  let fpsSince = last;
  let slow = 0;
  setLevel("aisle");
  renderer.setAnimationLoop((time) => {
    const dt = Math.min((time - last) / 1000, 0.1);
    last = time;
    if (paused || document.hidden) return;
    const t = time / 1000;
    drift.lerp(pointer, Math.min(1, dt * 2.5));
    placeCamera(t, dt);
    for (const m of modules) m.frame(t, dt);
    // the sign hums: mostly steady, now and then a dip
    const dip = Math.sin(t * 0.7) > 0.995 ? 0.75 + 0.25 * Math.sin(t * 60) : 1;
    for (const m of glowing) m.color.copy(m.userData.base as Color).multiplyScalar(dip);
    if (level !== "aisle") placeSpots();
    if (fx) composer.render(dt);
    else renderer.render(scene, camera);
    if (++frames === 2) stage.classList.add("is-live"); // fade the canvas in over the still
    const shot = travel < 1 ? "moving" : level;
    if (stage.dataset.shot !== shot) stage.dataset.shot = shot;
    if (++fpsFrames && time - fpsSince >= 1000) {
      const fps = (fpsFrames * 1000) / (time - fpsSince);
      if (showFps) stage.dataset.fps = String(Math.round(fps));
      [fpsFrames, fpsSince] = [0, time];
      // three slow seconds in a row: drop the bloom and keep the frame rate
      slow = fps < 40 ? slow + 1 : 0;
      if (fx && slow >= 3 && !params.has("fx")) fx = false;
    }
  });

  return {
    pause(value) {
      paused = value;
      if (value) setSound(false);
      else last = performance.now();
    },
  };
}
