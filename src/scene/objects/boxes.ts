// The cartons on the floor, one per venture, in the order of content.ventures:
// the pile of Joybeam boxes, and a taped carton whose flaps open onto a note when it is picked.
import { Vector3, type MeshBasicMaterial, type Object3D } from "three";
import { materialsOf } from "../items.ts";
import type { Ctx, SceneModule } from "../types.ts";

const MESHES = ["boxes", "todo"]; // content.ventures[0], content.ventures[1]

export function boxes(): SceneModule {
  let ctx: Ctx;
  const piles: { name: string; materials: MeshBasicMaterial[]; glow: number; target: number }[] = [];
  const flaps: { mesh: Object3D; axis: Vector3; open: number }[] = [];
  let open = false;
  let wait = 0; // seconds before the flaps move, so the camera gets there first
  let swing = 0; // 0 shut, 1 open

  return {
    mount(c) {
      ctx = c;
      MESHES.forEach((name, i) => {
        const object = c.root.getObjectByName(name);
        const venture = c.content.ventures[i];
        if (!object || !venture) return;
        if (name === "todo") {
          c.anchors.todo.flaps.forEach((f, k) => {
            const mesh = c.root.getObjectByName(`todo_flap_${k}`);
            if (!mesh) return;
            object.attach(mesh); // part of the carton for clicks and the hover glow
            flaps.push({ mesh, axis: new Vector3().fromArray(f.axis), open: f.open });
          });
        }
        // only the baked surfaces brighten; the lettering stays as it is
        piles[i] = { name, materials: materialsOf<MeshBasicMaterial>(object).filter((m) => m.map), glow: 1, target: 1 };
        c.pick(object, venture.name, [c.anchors.boxes.center, c.anchors.todo.center][i]);
      });
      c.on("show", (item) => {
        open = item.kind === "venture" && item.index === MESHES.indexOf("todo") && item.device === undefined;
        wait = open ? 0.9 : 0;
      });
      c.on("stop", () => ((open = false), (wait = 0)));
    },
    frame(_t, dt) {
      wait -= dt;
      if (wait <= 0 && swing !== +open) {
        swing = Math.max(0, Math.min(1, swing + (open ? dt : -dt) / 0.8));
        const ease = swing * swing * (3 - 2 * swing);
        for (const f of flaps) f.mesh.quaternion.setFromAxisAngle(f.axis, f.open * ease);
      }
      for (const p of piles) {
        if (!p) continue;
        p.glow += (p.target - p.glow) * Math.min(1, dt * 10);
        for (const m of p.materials) m.color.setScalar(p.glow); // above 1 lifts the baked light a little
      }
    },
    input(e) {
      let o: typeof e.object | null = e.object;
      let index = -1;
      for (; o && index < 0; o = o.parent) index = MESHES.indexOf(o.name);
      const p = piles[index];
      if (!p) return;
      if (e.type === "hover") p.target = 1.35;
      else if (e.type === "leave") p.target = 1;
      else ctx.emit("show", { kind: "venture", index });
    },
    stop() {},
  };
}
