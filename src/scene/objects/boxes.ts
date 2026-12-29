// The pile of Joybeam boxes on the floor. Clicking it shows the venture.
import { Mesh, type MeshBasicMaterial } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const VENTURE = 0; // content.ventures[0] is Joybeam

export function boxes(): SceneModule {
  let ctx: Ctx;
  let material: MeshBasicMaterial;
  let glow = 1;
  let target = 1;

  return {
    mount(c) {
      ctx = c;
      const mesh = c.root.getObjectByName("boxes") as Mesh;
      material = mesh.material as MeshBasicMaterial;
      c.pick(mesh, c.content.ventures[VENTURE].name);
    },
    frame(_t, dt) {
      glow += (target - glow) * Math.min(1, dt * 10);
      material.color.setScalar(glow); // above 1 lifts the baked light a little
    },
    input(e) {
      if (e.type === "hover") target = 1.35;
      else if (e.type === "leave") target = 1;
      else ctx.emit("show", { kind: "venture", index: VENTURE });
    },
    stop() {},
  };
}
