// The Joybeam devices: one on the counter, two among the boxes. Each screen shuffles through
// short clips made from Joybeam's own GIFs (blender/memes.py). The real device picks its meme
// from what it hears in the room; these just take turns for now. The one on the counter also
// reacts, in very few words, to what the visitor does. Click one and the camera goes right up
// to it; click it again for the next meme.
import { CanvasTexture, Mesh, MeshBasicMaterial, SRGBColorSpace, type Object3D } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const W = 320;
const H = 176;
const CLIPS = 10; // public/media/memes/1.mp4 to 10.mp4
const HOLD = 7; // seconds each meme stays up
const COLOURS = ["yellow", "orange", "purple"];
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const RUNG = ["nobody's here.", "ding.", "they left.", "try the cards.", "stop that."];

interface Device {
  mesh: Object3D;
  g: CanvasRenderingContext2D;
  texture: CanvasTexture;
  material: MeshBasicMaterial;
  video: HTMLVideoElement | null;
  /** When to move on, in scene seconds. 0 means: on the next frame. */
  next: number;
  /** A few words over the picture, and when they go away. */
  words: string;
  wordsUntil: number;
  drawn: number;
  pop: number;
}

export function display(): SceneModule {
  const devices: Device[] = [];
  let deck: number[] = [];
  let live = false; // clips start loading a moment after the booth is up, never before
  let rings = 0;
  let focused = -1; // the device the camera is at, if any
  let ctx: Ctx;
  let now = 0;

  function draw() {
    if (deck.length === 0) {
      deck = Array.from({ length: CLIPS }, (_, i) => i + 1);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop()!;
  }

  function advance(d: Device) {
    d.next = now + HOLD + Math.random() * 3;
    d.pop = 1;
    if (!live) return;
    if (!d.video) {
      d.video = document.createElement("video");
      d.video.muted = true;
      d.video.loop = true;
      d.video.playsInline = true;
      d.video.preload = "auto";
    }
    d.video.src = `/media/memes/${draw()}.mp4`;
    void d.video.play().catch(() => {}); // refused: the idle card stays
  }

  function paint(d: Device) {
    const { g } = d;
    if (d.video && d.video.readyState >= 2) g.drawImage(d.video, 0, 0, W, H);
    else {
      // before the first clip arrives: the device's own yellow, saying very little
      g.fillStyle = "#ffcc1f";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#1a1206";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `800 64px ${FONT}`;
      g.fillText("ha.", W / 2, H / 2 + 4);
    }
    if (d.words && now < d.wordsUntil) {
      g.font = `800 30px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const w = Math.min(W - 16, g.measureText(d.words).width + 28);
      g.fillStyle = "rgba(10,8,4,0.85)";
      g.beginPath();
      g.roundRect((W - w) / 2, H - 58, w, 44, 10);
      g.fill();
      g.fillStyle = "#ffcc1f";
      g.fillText(d.words, W / 2, H - 35, W - 30);
    }
    d.texture.needsUpdate = true;
  }

  function say(text: string) {
    const d = devices[0];
    if (!d) return;
    d.words = text;
    d.wordsUntil = now + 3;
    d.pop = 1;
  }

  return {
    mount(c) {
      ctx = c;
      c.anchors.joys.forEach((_, i) => {
        const mesh = c.root.getObjectByName(`joy_screen_${i}`) as Mesh | undefined;
        if (!mesh) return;
        const canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.flipY = false;
        const material = new MeshBasicMaterial({ map: texture });
        mesh.material = material;
        const d: Device = {
          mesh, g: canvas.getContext("2d")!, texture, material, video: null,
          next: 3 + i * 2.3, words: "", wordsUntil: 0, drawn: -1, pop: 0,
        };
        devices.push(d);
        paint(d);
        c.pick(mesh, `${c.content.ventures[0].name}, ${COLOURS[i % COLOURS.length]}`);
      });
      setTimeout(() => (live = true), 2500);
      c.on("show", (item) =>
        say(
          item.kind === "talk" ? "shh." : item.kind === "job" ? "hired." : item.kind === "contact" ? "call him." :
          item.index === 0 ? "that's me." : "soon.",
        ),
      );
      c.on("show", (item) => (focused = item.kind === "venture" && item.device !== undefined ? item.device : -1));
      c.on("stop", () => {
        focused = -1;
        say("ok.");
      });
      c.on("ring", () => say(RUNG[rings++ % RUNG.length]));
    },
    frame(t, dt) {
      now = t;
      for (const d of devices) {
        if (t > d.next) advance(d);
        const tick = Math.floor(t * 15); // the clips are 24 fps; 15 is plenty at this size
        if (tick !== d.drawn) {
          d.drawn = tick;
          paint(d);
        }
        d.pop = Math.max(0, d.pop - dt * 3);
        d.material.color.setScalar(1 + d.pop * 0.5); // a brief flash on each change
      }
    },
    input(e) {
      if (e.type !== "click") return;
      const i = devices.findIndex((x) => x.mesh === e.object);
      if (i < 0) return;
      // first click: the camera comes up close. Once there, each click is the next meme.
      if (focused === i) advance(devices[i]);
      else ctx.emit("show", { kind: "venture", index: 0, device: i });
    },
    stop() {
      for (const d of devices) {
        d.video?.pause();
        d.video?.removeAttribute("src");
        d.texture.dispose();
        d.material.dispose();
      }
    },
  };
}
