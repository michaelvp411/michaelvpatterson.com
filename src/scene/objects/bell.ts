// The service bell on the counter. Nobody comes.
import type { Object3D } from "three";
import type { Ctx, SceneModule } from "../types.ts";

export function bell(): SceneModule {
  let ctx: Ctx;
  let object: Object3D | undefined;
  let press = 0; // 1 right after a ring, easing to 0
  let restY = 0;
  return {
    mount(c) {
      ctx = c;
      object = c.root.getObjectByName("bell");
      if (!object) return;
      restY = object.position.y;
      c.pick(object, "Ring for service");
    },
    frame(t, dt) {
      if (!object) return;
      press = Math.max(0, press - dt * 2.5);
      // a quick dip, then it shivers
      object.position.y = restY - 0.004 * press + Math.sin(t * 90) * 0.0006 * press;
    },
    input(e) {
      if (e.type !== "click") return;
      press = 1;
      ctx.emit("ring", undefined);
    },
    stop() {},
  };
}
