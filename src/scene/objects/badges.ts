// Badges on the rail, one per past job, in the order of content.jobs.
// Each hangs from its peg and swings when touched. Phase 3: only the first is live.
import { Box3, BoxGeometry, Mesh, Vector3, type Object3D } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const LIVE = [0];
const STIFFNESS = 38; // spring pulling the badge back to rest
const DAMPING = 2.2;

interface Badge {
  object: Object3D;
  /** A fixed, invisible click area, so the badge cannot swing out from under the pointer. */
  target?: Mesh;
  angle: number;
  velocity: number;
  hovered: boolean;
}

export function badges(): SceneModule {
  let ctx: Ctx;
  const all: Badge[] = [];
  let playing = false;
  let nextNudge = 3;

  const indexOf = (o: Object3D) => all.findIndex((b) => b && b.target === o);

  return {
    mount(c) {
      ctx = c;
      c.content.jobs.forEach((_, i) => {
        const object = c.root.getObjectByName(`badge_${i}`);
        if (!object) return;
        all[i] = { object, angle: 0, velocity: 0, hovered: false };
        if (LIVE.includes(i)) {
          const box = new Box3().setFromObject(object).expandByScalar(0.025);
          const target = new Mesh(new BoxGeometry(...box.getSize(new Vector3()).toArray()));
          box.getCenter(target.position);
          target.visible = false; // still hit by the raycaster
          c.scene.add(target);
          all[i].target = target;
          c.pick(target);
        }
      });
      c.on("play", () => (playing = true));
      c.on("stop", () => (playing = false));
      c.on("ended", () => (playing = false));
    },

    frame(t, dt) {
      // now and then the live badge stirs, so people notice it
      if (!playing && t > nextNudge) {
        nextNudge = t + 5;
        for (const i of LIVE) if (all[i] && !all[i].hovered) all[i].velocity += 0.9;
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
      const i = indexOf(e.object);
      if (i < 0) return;
      const b = all[i];
      if (e.type === "hover") {
        b.hovered = true;
        b.velocity += 1.4;
      } else if (e.type === "leave") {
        b.hovered = false;
      } else if (e.type === "click") {
        b.velocity += 2.2;
        ctx.emit("play", { job: i });
      }
    },

    stop() {
      for (const b of all) {
        b?.target?.geometry.dispose();
        b?.target?.removeFromParent();
      }
      all.length = 0;
    },
  };
}
