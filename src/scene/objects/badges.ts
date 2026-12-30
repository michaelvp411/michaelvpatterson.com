// Badges on the rail, one per past job, in the order of content.jobs.
// Each hangs from its hook and swings when touched. Its face is drawn here, so it stays
// sharp when the camera comes right up to it. Clicking one shows that job.
import { Box3, BoxGeometry, CanvasTexture, Color, Mesh, MeshBasicMaterial, SRGBColorSpace, Vector3, type Object3D } from "three";
import type { Job } from "../../content.ts";
import type { Ctx, SceneModule } from "../types.ts";

const STIFFNESS = 38; // spring pulling the badge back to rest
const DAMPING = 2.2;
const W = 512;
const H = 710;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PAPER = new Color(0xcbb99c); // paper under warm light
const tint = new Color();
const MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace';

interface Badge {
  object: Object3D;
  /** A fixed, invisible click area, so the badge cannot swing out from under the pointer. */
  target: Mesh;
  face: MeshBasicMaterial;
  angle: number;
  velocity: number;
  hovered: boolean;
}

function drawFace(job: Job, rgb: number[], name: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const band = `rgb(${rgb.map((c) => Math.round(Math.pow(c, 1 / 2.2) * 255)).join(",")})`;
  g.fillStyle = "#f3eee4";
  g.fillRect(0, 0, W, H);
  g.fillStyle = band;
  g.fillRect(0, 0, W, 150);
  // the slot the clip goes through
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.beginPath();
  g.roundRect(W / 2 - 46, 22, 92, 20, 10);
  g.fill();
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.font = `700 44px ${MONO}`;
  g.fillText(job.years, W / 2, 112);

  g.fillStyle = "#17130d";
  let px = 96;
  do g.font = `800 ${px}px ${FONT}`;
  while (g.measureText(job.employer).width > W - 56 && (px -= 4) > 30);
  g.fillText(job.employer, W / 2, 268);
  g.fillStyle = "#4c4439";
  px = 34;
  do g.font = `600 ${px}px ${FONT}`;
  while (g.measureText(job.title).width > W - 56 && (px -= 2) > 18);
  g.fillText(job.title, W / 2, 326);

  g.fillStyle = band;
  g.fillRect(56, 366, W - 112, 6);
  g.fillStyle = "#17130d";
  g.font = `500 30px ${FONT}`;
  let y = 430;
  for (const note of job.notes) {
    let line = "";
    for (const word of note.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > W - 80 && line) {
        g.fillText(line, W / 2, y);
        y += 40;
        line = word;
      } else line = next;
    }
    g.fillText(line, W / 2, y);
    y += 58;
  }
  g.fillStyle = "#8a8072";
  g.font = `600 22px ${MONO}`;
  g.fillText(name.toUpperCase(), W / 2, H - 36);
  return canvas;
}

export function badges(): SceneModule {
  let ctx: Ctx;
  const all: Badge[] = [];
  let busy = false;
  let nextNudge = 3;

  return {
    mount(c) {
      ctx = c;
      c.content.jobs.forEach((job, i) => {
        const object = c.root.getObjectByName(`badge_${i}`);
        const faceMesh = c.root.getObjectByName(`badge_face_${i}`) as Mesh | undefined;
        if (!object || !faceMesh) return;
        const texture = new CanvasTexture(drawFace(job, c.anchors.lanyards[i % c.anchors.lanyards.length], c.content.person.name));
        texture.colorSpace = SRGBColorSpace;
        texture.flipY = false;
        texture.anisotropy = 8;
        const face = new MeshBasicMaterial({ map: texture, color: PAPER });
        faceMesh.material = face;
        object.attach(faceMesh); // swings with the badge
        const box = new Box3().setFromObject(object).expandByScalar(0.02);
        const target = new Mesh(new BoxGeometry(...box.getSize(new Vector3()).toArray()));
        box.getCenter(target.position);
        target.visible = false; // still hit by the raycaster
        c.scene.add(target);
        all[i] = { object, target, face, angle: 0, velocity: 0, hovered: false };
        c.pick(target, `${job.employer} \u00B7 ${job.years}`);
      });
      c.on("show", (item) => {
        busy = true;
        if (item.kind === "job" && all[item.index]) all[item.index].velocity += 0.45;
      });
      c.on("stop", () => (busy = false));
      c.on("ended", () => (busy = false));
    },

    frame(t, dt) {
      // now and then one badge stirs, so people notice they can be touched
      if (!busy && t > nextNudge) {
        nextNudge = t + 5;
        const b = all[Math.floor(t / 5) % all.length];
        if (b && !b.hovered) b.velocity += 0.9;
      }
      const step = Math.min(dt, 1 / 30);
      for (const b of all) {
        if (!b) continue;
        b.velocity += (-STIFFNESS * b.angle - DAMPING * b.velocity) * step;
        b.angle += b.velocity * step;
        b.object.rotation.z = b.angle; // swing in the plane of the wall, about the hook
        const lift = b.hovered ? 1.18 : 1;
        b.face.color.lerp(tint.copy(PAPER).multiplyScalar(lift), Math.min(1, dt * 10));
      }
    },

    input(e) {
      const index = all.findIndex((b) => b && b.target === e.object);
      if (index < 0) return;
      const b = all[index];
      if (e.type === "hover") {
        b.hovered = true;
        b.velocity += 1.4;
      } else if (e.type === "leave") {
        b.hovered = false;
      } else {
        ctx.emit("show", { kind: "job", index });
      }
    },

    stop() {
      for (const b of all) {
        b?.target.geometry.dispose();
        b?.target.removeFromParent();
      }
      all.length = 0;
    },
  };
}
