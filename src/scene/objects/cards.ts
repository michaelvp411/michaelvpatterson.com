// The holder of business cards on the counter: how to get in touch.
import { BoxGeometry, Mesh } from "three";
import type { Ctx, SceneModule } from "../types.ts";

export function cards(): SceneModule {
  let ctx: Ctx;
  let target: Mesh;
  return {
    mount(c) {
      ctx = c;
      target = new Mesh(new BoxGeometry(0.16, 0.12, 0.12));
      target.position.fromArray(c.anchors.cards.center);
      target.visible = false; // still hit by the raycaster
      c.scene.add(target);
      c.pick(target, "Take a card");
    },
    frame() {},
    input(e) {
      if (e.type === "click") ctx.emit("show", { kind: "contact" });
    },
    stop() {
      target.geometry.dispose();
      target.removeFromParent();
    },
  };
}
