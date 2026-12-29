// Badges on the rail, one per past job, in the order of content.jobs.
// Each hangs from its peg and swings when touched. Clicking one shows that job.
import { Box3, BoxGeometry, Mesh, Vector3, type Object3D } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const STIFFNESS = 38; // spring pulling the badge back to rest
const DAMPING = 2.2;

interface Badge {
  object: Object3D;
  /** A fixed, invisible click area, so the badge cannot swing out from under the pointer. */
  target: Mesh;
  angle: number;
  velocity: number;
  hovered: boolean;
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
        if (!object) return;
        const box = new Box3().setFromObject(object).expandByScalar(0.02);
        const target = new Mesh(new BoxGeometry(...box.getSize(new Vector3()).toArray()));
        box.getCenter(target.position);
        target.visible = false; // still hit by the raycaster
        c.scene.add(target);
        all[i] = { object, target, angle: 0, velocity: 0, hovered: false };
        c.pick(target, `${job.employer} \u00B7 ${job.years}`);
      });
      c.on("show", (item) => {
        busy = true;
        if (item.kind === "job" && all[item.index]) all[item.index].velocity += 2.2;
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
        b.object.rotation.z = b.angle; // swing in the plane of the wall, about the peg
        const s = b.hovered ? 1.06 : 1;
        b.object.scale.x += (s - b.object.scale.x) * Math.min(1, dt * 12);
        b.object.scale.y = b.object.scale.x;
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
