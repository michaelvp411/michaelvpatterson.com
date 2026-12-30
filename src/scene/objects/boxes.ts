// The cartons on the floor, one per venture, in the order of content.ventures:
// the pile of Joybeam boxes, and a sealed carton whose contents are still to come.
import type { MeshBasicMaterial } from "three";
import { materialsOf } from "../items.ts";
import type { Ctx, SceneModule } from "../types.ts";

const MESHES = ["boxes", "todo"]; // content.ventures[0], content.ventures[1]

export function boxes(): SceneModule {
  let ctx: Ctx;
  const piles: { name: string; materials: MeshBasicMaterial[]; glow: number; target: number }[] = [];

  return {
    mount(c) {
      ctx = c;
      MESHES.forEach((name, i) => {
        const object = c.root.getObjectByName(name);
        const venture = c.content.ventures[i];
        if (!object || !venture) return;
        // only the baked surfaces brighten; the lettering stays as it is
        piles[i] = { name, materials: materialsOf<MeshBasicMaterial>(object).filter((m) => m.map), glow: 1, target: 1 };
        c.pick(object, venture.name, [c.anchors.boxes.center, c.anchors.todo.center][i]);
      });
    },
    frame(_t, dt) {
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
