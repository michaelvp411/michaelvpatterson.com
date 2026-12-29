// The small Joybeam display on the counter. It reacts to what the visitor does, in very
// few words. (The real one answers with memes; these stand-ins are drawn here as text so
// that every pixel on the site is ours to use.)
import { CanvasTexture, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const VENTURE = 0;
const SIZE = 256;
const IDLE = ["ha.", "lol.", "\u2026", "nice.", "sure.", "big if true."];
const POKED = ["ow.", "hi.", "yes?", "still here.", "that tickles."];

export function display(): SceneModule {
  let ctx: Ctx;
  let texture: CanvasTexture;
  let material: MeshBasicMaterial;
  let g: CanvasRenderingContext2D;
  let nextIdle = 7;
  let idleIndex = 0;
  let pokes = 0;
  let pop = 0; // 1 right after a new line, easing to 0

  function say(text: string) {
    g.fillStyle = "#ffb42e";
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = "#1a1206";
    g.textAlign = "center";
    g.textBaseline = "middle";
    let px = 96;
    do g.font = `700 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    while (g.measureText(text).width > SIZE - 36 && (px -= 6) > 20);
    g.fillText(text, SIZE / 2, SIZE / 2 + 4);
    texture.needsUpdate = true;
    pop = 1;
  }

  return {
    mount(c) {
      ctx = c;
      const mesh = c.root.getObjectByName("joy_screen") as Mesh;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SIZE;
      g = canvas.getContext("2d")!;
      texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      material = new MeshBasicMaterial({ map: texture });
      mesh.material = material;
      say(IDLE[0]);
      pop = 0;
      c.pick(mesh, `${c.content.ventures[VENTURE].name}, reacting`);
      c.on("show", (item) => {
        say(item.kind === "talk" ? "shh." : item.kind === "job" ? "hired." : "that's me.");
        nextIdle = Infinity;
      });
      const rest = () => {
        say("ok.");
        nextIdle = 0; // set on the next frame
      };
      c.on("stop", rest);
      c.on("ended", rest);
    },
    frame(t, dt) {
      if (nextIdle === 0) nextIdle = t + 6;
      if (t > nextIdle) {
        nextIdle = t + 7;
        say(IDLE[++idleIndex % IDLE.length]);
      }
      pop = Math.max(0, pop - dt * 3);
      material.color.setScalar(1 + pop * 0.5); // a brief flash on each new line
    },
    input(e) {
      if (e.type !== "click") return;
      ctx.emit("show", { kind: "venture", index: VENTURE });
      say(POKED[pokes++ % POKED.length]);
    },
    stop() {
      texture.dispose();
      material.dispose();
    },
  };
}
