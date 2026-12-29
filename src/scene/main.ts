// The live booth. Loaded only after boot.ts has decided this visitor gets 3D
// and has already put the still image on screen.
import {
  AdditiveBlending,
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
import { badges } from "./objects/badges.ts";
import { screen } from "./objects/screen.ts";
import type { Ctx, SceneEvents, SceneModule } from "./types.ts";

// Cameras, from blender/booth.py CAMS. Blender (x, y, z) is three (x, z, -y).
const SHOTS = {
  wide: { pos: new Vector3(-5.6, 1.55, 8.8), look: new Vector3(-1.5, 1.75, -1.5), lens: 27 },
  close: { pos: new Vector3(-2.9, 1.55, 4.6), look: new Vector3(0.1, 1.2, -0.5), lens: 30 },
};
const ZOOM_SECONDS = 2.2;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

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

  // ----- modules -----
  const listeners: { [K in keyof SceneEvents]?: ((d: SceneEvents[K]) => void)[] } = {};
  const pickable: { object: Object3D; owner: SceneModule }[] = [];
  let mounting: SceneModule;
  const ctx: Ctx = {
    scene,
    camera,
    root,
    content,
    pick: (object) => pickable.push({ object, owner: mounting }),
    on: (event, fn) => ((listeners[event] ??= []) as unknown[]).push(fn),
    emit: (event, data) => listeners[event]?.forEach((fn) => fn(data)),
  };
  const modules: SceneModule[] = [screen(), badges()];
  for (const m of modules) {
    mounting = m;
    m.mount(ctx);
  }

  // A polished floor: the booth drawn again upside down and dim, with the floor's own light added on top.
  // Built after the modules mount so that it picks up the screen's live material.
  const REFLECTIVITY = 0.08; // linear light, so this reads brighter than it sounds
  const FALLOFF = 2.6; // per metre above the floor: only what is near the ground reflects
  const floor = root.getObjectByName("floor") as Mesh;
  const floorMaterial = floor.material as MeshBasicMaterial;
  floorMaterial.blending = AdditiveBlending;
  floorMaterial.depthWrite = false;
  floor.renderOrder = 1;
  floor.visible = false;
  const mirror = root.clone(true);
  floor.visible = true;
  mirror.scale.y = -1;
  mirror.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = (o.material as MeshBasicMaterial).clone(); // shares the texture, so the screen's reflection plays too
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
  mirror.getObjectByName("floor")?.removeFromParent();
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
    // Match the still, which is a 16:9 image shown with object-fit: cover.
    const a = camera.aspect;
    const half = a >= 16 / 9 ? Math.atan(18 / lens / a) : Math.atan(10.125 / lens);
    camera.fov = (half * 2 * 180) / Math.PI;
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

  // ----- HUD -----
  const hud = stage.querySelector<HTMLElement>(".stage-hud")!;
  const back = hud.querySelector<HTMLButtonElement>(".hud-back")!;
  const hint = hud.querySelector<HTMLElement>(".hud-hint")!;
  const panel = hud.querySelector<HTMLElement>(".hud-panel")!;
  const enter = stage.querySelector<HTMLButtonElement>(".stage-enter")!;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  let soundOn = false;

  function setZoom(target: 0 | 1) {
    zoomTarget = target;
    stage.classList.toggle("is-close", target === 1);
    hud.hidden = target === 0;
    if (target === 0) ctx.emit("stop", undefined);
    else back.focus({ preventScroll: true });
  }
  enter.addEventListener("click", () => setZoom(1));
  back.addEventListener("click", () => {
    setZoom(0);
    enter.focus({ preventScroll: true });
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && zoomTarget === 1) back.click();
  });

  ctx.on("play", ({ job }) => {
    const j = content.jobs[job];
    hint.hidden = true;
    panel.hidden = false;
    panel.innerHTML = `<p class="eyebrow">${esc(j.years)}</p>
<h2>${esc(j.employer)}</h2>
<p class="hud-title">${esc(j.title)}</p>
<ul>${j.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
<p class="hud-now">On the screen: a clip from <a href="${esc(content.talk.url)}" rel="noopener">${esc(content.talk.title)}</a></p>
<p class="hud-buttons"><button type="button" data-sound aria-pressed="${soundOn}">Sound ${soundOn ? "on" : "off"}</button><button type="button" data-stop>Stop</button></p>`;
    ctx.emit("sound", { on: soundOn });
  });
  const closePanel = () => {
    panel.hidden = true;
    hint.hidden = false;
  };
  ctx.on("stop", closePanel);
  ctx.on("ended", closePanel);
  panel.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.hasAttribute("data-stop")) ctx.emit("stop", undefined);
    else {
      soundOn = !soundOn;
      b.textContent = `Sound ${soundOn ? "on" : "off"}`;
      b.setAttribute("aria-pressed", String(soundOn));
      ctx.emit("sound", { on: soundOn });
    }
  });

  // ----- pointer -----
  const ray = new Raycaster();
  const ndc = new Vector2();
  let hovered: (typeof pickable)[number] | null = null;

  function hit(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointer.copy(ndc);
    if (zoom < 0.95) return null;
    ray.setFromCamera(ndc, camera);
    for (const p of pickable) if (ray.intersectObject(p.object, true).length) return p;
    return null;
  }
  canvas.addEventListener("pointermove", (e) => {
    const p = hit(e);
    if (p !== hovered) {
      if (hovered) hovered.owner.input({ type: "leave", object: hovered.object });
      if (p) p.owner.input({ type: "hover", object: p.object });
      hovered = p;
    }
    canvas.style.cursor = p || zoomTarget === 0 ? "pointer" : "";
  });
  canvas.addEventListener("pointerleave", () => {
    pointer.set(0, 0);
    if (hovered) hovered.owner.input({ type: "leave", object: hovered.object });
    hovered = null;
  });
  canvas.addEventListener("click", (e) => {
    if (zoomTarget === 0) return setZoom(1);
    const p = hit(e as PointerEvent);
    if (p) p.owner.input({ type: "click", object: p.object });
  });

  // ----- loop -----
  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(stage);
  let last = performance.now();
  let frames = 0;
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
  });
  (stage as HTMLElement & { __scene?: unknown }).__scene = { renderer, setZoom, modules }; // for tests
}
