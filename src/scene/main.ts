// The live booth. Loaded only after boot.ts has decided this visitor gets 3D
// and has already put the still image on screen.
import {
  AdditiveBlending,
  Box3,
  Color,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { content } from "../content.ts";
import { describe, sameItem } from "./items.ts";
import { badges } from "./objects/badges.ts";
import { boxes } from "./objects/boxes.ts";
import { display } from "./objects/display.ts";
import { screen } from "./objects/screen.ts";
import { createSound } from "./sound.ts";
import type { Ctx, Item, SceneEvents, SceneModule } from "./types.ts";

// Cameras, from blender/booth.py CAMS. Blender (x, y, z) is three (x, z, -y).
const SHOTS = {
  wide: { pos: new Vector3(-5.6, 1.55, 8.8), look: new Vector3(-1.5, 1.75, -1.5), lens: 27 },
  close: { pos: new Vector3(-2.9, 1.55, 4.6), look: new Vector3(0.1, 1.2, -0.5), lens: 30 },
};
const ZOOM_SECONDS = 2.2;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function start(stage: HTMLElement): Promise<void> {
  const canvas = stage.querySelector<HTMLCanvasElement>(".stage-canvas")!;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new Scene();
  scene.background = new Color(0x000000);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 80);

  const gltf = await new GLTFLoader().loadAsync("/scene/booth.glb");
  const root = gltf.scene;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    // Light is already in the textures: draw everything unlit.
    const old = o.material as MeshStandardMaterial;
    if (old.map) old.map.anisotropy = maxAniso;
    o.material = new MeshBasicMaterial({ map: old.map, color: old.map ? 0xffffff : old.color });
    old.dispose();
  });
  scene.add(root);

  // ----- modules: one per object on the booth -----
  const listeners: { [K in keyof SceneEvents]?: ((d: SceneEvents[K]) => void)[] } = {};
  const pickable: { object: Object3D; owner: SceneModule; label: string }[] = [];
  let mounting: SceneModule;
  const ctx: Ctx = {
    scene,
    camera,
    root,
    content,
    pick: (object, label) => pickable.push({ object, owner: mounting, label }),
    on: (event, fn) => ((listeners[event] ??= []) as unknown[]).push(fn),
    emit: (event, data) => listeners[event]?.forEach((fn) => fn(data)),
  };
  const modules: SceneModule[] = [screen(), badges(), boxes(), display()];
  for (const m of modules) {
    mounting = m;
    m.mount(ctx);
  }

  // A polished floor: the booth drawn again upside down and dim, with the floor's own light added on top.
  // Built after the modules mount so that it picks up the screens' live materials.
  const REFLECTIVITY = 0.08; // linear light, so this reads brighter than it sounds
  const FALLOFF = 2.6; // per metre above the floor: only what is near the ground reflects
  const floor = root.getObjectByName("floor") as Mesh;
  const floorMaterial = floor.material as MeshBasicMaterial;
  floorMaterial.blending = AdditiveBlending;
  floorMaterial.depthWrite = false;
  floor.renderOrder = 1;
  const mirror = root.clone(true);
  mirror.scale.y = -1;
  mirror.getObjectByName("floor")?.removeFromParent();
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

  // ----- camera -----
  let zoom = 0; // 0 wide, 1 close
  let zoomTarget = 0;
  const pointer = new Vector2(0, 0);
  const drift = new Vector2(0, 0);
  const pos = new Vector3();
  const look = new Vector3();
  const right = new Vector3();

  function placeCamera() {
    const k = ease(zoom);
    pos.lerpVectors(SHOTS.wide.pos, SHOTS.close.pos, k);
    look.lerpVectors(SHOTS.wide.look, SHOTS.close.look, k);
    const lens = SHOTS.wide.lens + (SHOTS.close.lens - SHOTS.wide.lens) * k;
    // Wide: match the still, a 16:9 image shown with object-fit: cover, so narrow windows crop the sides.
    // Close: never crop the booth; narrow windows see more floor and ceiling instead.
    const a = camera.aspect;
    const fitWidth = Math.atan(18 / lens / a);
    const cover = a >= 16 / 9 ? fitWidth : Math.atan(10.125 / lens);
    camera.fov = ((cover + (fitWidth - cover) * k) * 2 * 180) / Math.PI;
    // Close: slide the picture right to leave a column for the buttons on the left.
    const { clientWidth: w, clientHeight: h } = stage;
    camera.setViewOffset(w, h, -0.06 * w * k, 0, w, h);
    // a little parallax from the pointer
    right.subVectors(look, pos).cross(camera.up).normalize();
    const reach = 0.1 + 0.08 * k;
    camera.position.copy(pos).addScaledVector(right, drift.x * reach);
    camera.position.y += drift.y * reach * 0.5;
    camera.lookAt(look);
    camera.updateProjectionMatrix();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // ----- HUD: real buttons for everything, so the booth works without a mouse -----
  const hud = stage.querySelector<HTMLElement>(".stage-hud")!;
  const back = hud.querySelector<HTMLButtonElement>(".hud-back")!;
  const soundButton = hud.querySelector<HTMLButtonElement>(".hud-sound")!;
  const list = hud.querySelector<HTMLElement>(".hud-list")!;
  const panel = hud.querySelector<HTMLElement>(".hud-panel")!;
  const tip = stage.querySelector<HTMLElement>(".stage-tip")!;
  const enter = stage.querySelector<HTMLButtonElement>(".stage-enter")!;
  const sound = createSound();
  let soundOn = false;
  let current: Item | null = null;
  let opener: HTMLElement | null = null;

  const items: Item[] = [
    { kind: "talk" },
    ...content.jobs.map((_, index): Item => ({ kind: "job", index })),
    { kind: "venture", index: 0 },
  ];
  list.querySelector("ul")!.innerHTML = items
    .map((item, i) => {
      const name = item.kind === "talk" ? "The talk" : describe(item, content).title;
      return `<li><button type="button" data-item="${i}">${esc(name)}</button></li>`;
    })
    .join("");
  list.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-item]");
    if (!b) return;
    opener = b;
    ctx.emit("show", items[Number(b.dataset.item)]);
  });

  function setZoom(target: 0 | 1) {
    zoomTarget = target;
    stage.classList.toggle("is-close", target === 1);
    hud.hidden = target === 0;
    tip.hidden = true;
    if (target === 0) {
      if (current) ctx.emit("stop", undefined);
    } else back.focus({ preventScroll: true });
  }
  enter.addEventListener("click", () => setZoom(1));
  back.addEventListener("click", () => {
    setZoom(0);
    enter.focus({ preventScroll: true });
  });
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || zoomTarget === 0) return;
    if (current) ctx.emit("stop", undefined);
    else back.click();
  });

  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    soundButton.textContent = `Sound ${soundOn ? "on" : "off"}`;
    soundButton.setAttribute("aria-pressed", String(soundOn));
    sound.set(soundOn);
    ctx.emit("sound", { on: soundOn });
  });

  ctx.on("show", (item) => {
    current = item;
    sound.tick();
    const card = describe(item, content);
    const links = card.links
      .map((l) => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a> <span>${esc(l.handle)}</span></li>`)
      .join("");
    panel.innerHTML = `<p class="eyebrow">${esc(card.eyebrow)}</p>
<h2 tabindex="-1">${esc(card.title)}</h2>
${card.sub ? `<p class="hud-title">${esc(card.sub)}</p>` : ""}
<ul class="hud-lines">${card.lines.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
${card.clip ? `<p class="hud-now">Playing on the booth screen${soundOn ? "" : ", muted"}.</p>` : ""}
${links ? `<ul class="hud-links">${links}</ul>` : ""}
<p class="hud-buttons"><button type="button" data-close>&larr; Everything on the booth</button></p>`;
    panel.hidden = false;
    list.hidden = true;
    for (const b of list.querySelectorAll<HTMLButtonElement>("button")) {
      b.setAttribute("aria-current", String(sameItem(items[Number(b.dataset.item)], item)));
    }
    if (opener) panel.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
  });
  const closePanel = () => {
    current = null;
    panel.hidden = true;
    list.hidden = false;
    if (opener && zoomTarget === 1) opener.focus({ preventScroll: true });
    opener = null;
  };
  ctx.on("stop", closePanel);
  ctx.on("ended", closePanel);
  panel.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-close]")) ctx.emit("stop", undefined);
  });

  // ----- pointer -----
  const ray = new Raycaster();
  const ndc = new Vector2();
  let hovered: (typeof pickable)[number] | null = null;

  function hit(e: MouseEvent) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (zoom < 0.95) return null;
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
  canvas.addEventListener("pointermove", (e) => {
    const p = hit(e);
    if (e.pointerType !== "touch") pointer.copy(ndc);
    hover(p);
    canvas.style.cursor = p || zoomTarget === 0 ? "pointer" : "";
    tip.hidden = !p;
    if (p) {
      tip.textContent = p.label;
      const r = stage.getBoundingClientRect();
      tip.style.transform = `translate(${e.clientX - r.left + 16}px, ${e.clientY - r.top + 18}px)`;
    }
  });
  canvas.addEventListener("pointerleave", () => {
    pointer.set(0, 0);
    hover(null);
    tip.hidden = true;
  });
  canvas.addEventListener("click", (e) => {
    if (zoomTarget === 0) return setZoom(1);
    const p = hit(e);
    if (!p) return;
    opener = null; // pointer users keep their place; focus stays put
    p.owner.input({ type: "click", object: p.object });
  });

  // For the browser checks in scripts/: where each pickable is on screen right now.
  (stage as HTMLElement & { __pickables?: unknown }).__pickables = () => {
    const r = canvas.getBoundingClientRect();
    const box = new Box3();
    const c = new Vector3();
    return pickable.map((p) => {
      box.setFromObject(p.object).getCenter(c).project(camera);
      return { label: p.label, x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
    });
  };

  // ----- loop -----
  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(stage);
  const showFps = new URLSearchParams(location.search).has("fps");
  let last = performance.now();
  let frames = 0;
  let fpsFrames = 0;
  let fpsSince = last;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!visible || document.hidden) return;
    const dir = Math.sign(zoomTarget - zoom);
    zoom = Math.min(1, Math.max(0, zoom + (dir * dt) / ZOOM_SECONDS));
    drift.lerp(pointer, Math.min(1, dt * 3));
    placeCamera();
    for (const m of modules) m.frame(now / 1000, dt);
    renderer.render(scene, camera);
    if (++frames === 2) stage.classList.add("is-live"); // fade the canvas in over the still
    const shot = zoom === 0 ? "wide" : zoom === 1 ? "close" : "moving";
    if (stage.dataset.shot !== shot) stage.dataset.shot = shot;
    if (showFps && ++fpsFrames && now - fpsSince >= 1000) {
      stage.dataset.fps = String(Math.round((fpsFrames * 1000) / (now - fpsSince)));
      [fpsFrames, fpsSince] = [0, now];
    }
  });
}
