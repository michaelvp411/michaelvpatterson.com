// The booth screen. It plays whatever the visitor picks: a clip of the talk, or a card
// for a job or a venture. Idle, it shows the talk's title. Click it to play the talk.
//
// The talk clip is a vertical cut (slide on top, speaker and captions below), so each
// frame is re-laid out for a wide screen: speaker on the right, slide and title on the left.
import { CanvasTexture, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";
import { describe, type Card } from "../items.ts";
import type { Ctx, Item, SceneModule } from "../types.ts";

const W = 1024;
const H = 576; // the screen is 1.46 m by 0.82 m
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BLUE = "#2f61b6";
const AMBER = "#ffcf7a";
const WHITE = "#fff8ec";
// regions of the 540x960 clip
const SLIDE = { x: 0, y: 56, w: 540, h: 310 };
const SPEAKER = { x: 0, y: 495, w: 540, h: 465 };

export function screen(): SceneModule {
  let ctx: Ctx;
  let mesh: Mesh;
  let material: MeshBasicMaterial;
  let texture: CanvasTexture;
  let g: CanvasRenderingContext2D;
  let video: HTMLVideoElement | null = null;
  let playing = false;
  let tick = 0;
  let soundOn = false;
  let showing = false; // a card or a clip is up

  /** Draws wrapped text and returns the y of the last line. */
  function wrap(text: string, x: number, y: number, maxWidth: number, lineHeight: number): number {
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > maxWidth && line) {
        g.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else line = next;
    }
    g.fillText(line, x, y);
    return y;
  }

  function drawIdle(sweep = 0) {
    const { talk } = ctx.content;
    g.fillStyle = BLUE;
    g.fillRect(0, 0, W, H);
    g.fillStyle = AMBER;
    g.font = `600 30px ${FONT}`;
    g.fillText(talk.event.toUpperCase(), 84, 110);
    g.fillStyle = WHITE;
    g.font = `700 66px ${FONT}`;
    const y = wrap(talk.title.toUpperCase(), 84, 215, W - 300, 88);
    g.fillStyle = AMBER;
    g.fillRect(84, y + 50, 420, 10);
    g.font = `600 26px ${FONT}`;
    g.fillText("\u25B6  PLAY", W - 220, H - 60);
    // a slow sweep, so the idle screen is not a still picture
    const x = ((sweep * 0.12) % 1.4) * W - 200;
    const shine = g.createLinearGradient(x, 0, x + 200, 0);
    shine.addColorStop(0, "rgba(255,255,255,0)");
    shine.addColorStop(0.5, "rgba(255,255,255,0.07)");
    shine.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = shine;
    g.fillRect(x, 0, 200, H);
    texture.needsUpdate = true;
  }

  function drawCard(card: Card) {
    g.fillStyle = BLUE;
    g.fillRect(0, 0, W, H);
    g.fillStyle = AMBER;
    g.font = `600 32px ${FONT}`;
    g.fillText(card.eyebrow.toUpperCase(), 84, 110);
    g.fillStyle = WHITE;
    g.font = `700 92px ${FONT}`;
    let y = wrap(card.title, 84, 220, W - 168, 96);
    if (card.sub) {
      g.font = `500 40px ${FONT}`;
      y = wrap(card.sub, 84, y + 70, W - 168, 48);
    }
    g.fillStyle = AMBER;
    g.fillRect(84, y + 34, 300, 8);
    g.fillStyle = WHITE;
    g.font = `400 32px ${FONT}`;
    y += 96;
    for (const line of card.lines) y = wrap(line, 84, y, W - 168, 42) + 50;
    texture.needsUpdate = true;
  }

  function drawVideo(v: HTMLVideoElement) {
    const { talk } = ctx.content;
    g.fillStyle = "#0a0d16";
    g.fillRect(0, 0, W, H);
    const sw = Math.round((H * SPEAKER.w) / SPEAKER.h); // speaker fills the height on the right
    g.drawImage(v, SPEAKER.x, SPEAKER.y, SPEAKER.w, SPEAKER.h, W - sw, 0, sw, H);
    const lw = W - sw - 40; // slide and title share the left column
    const lh = Math.round((lw * SLIDE.h) / SLIDE.w);
    g.drawImage(v, SLIDE.x, SLIDE.y, SLIDE.w, SLIDE.h, 20, 40, lw, lh);
    g.fillStyle = AMBER;
    g.font = `600 17px ${FONT}`;
    g.fillText(talk.event.toUpperCase(), 20, lh + 100);
    g.fillStyle = WHITE;
    g.font = `700 30px ${FONT}`;
    wrap(talk.title, 20, lh + 145, lw, 38);
    texture.needsUpdate = true;
  }

  function idle() {
    playing = false;
    showing = false;
    video?.pause();
    drawIdle();
  }

  function play(src: string) {
    if (!video || video.getAttribute("src") !== src) {
      video?.pause();
      video = document.createElement("video");
      video.src = src;
      video.playsInline = true;
      video.preload = "auto";
      video.addEventListener("ended", () => {
        idle();
        ctx.emit("ended", undefined);
      });
    }
    video.muted = !soundOn; // sound is off unless the visitor turned it on
    video.currentTime = 0;
    playing = true;
    void video.play().catch(() => {
      idle();
      ctx.emit("ended", undefined);
    });
  }

  function show(item: Item) {
    const card = describe(item, ctx.content);
    showing = true;
    if (card.clip) return play(card.clip);
    playing = false;
    video?.pause();
    drawCard(card);
  }

  return {
    mount(c) {
      ctx = c;
      mesh = c.root.getObjectByName("booth_screen") as Mesh;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      g = canvas.getContext("2d")!;
      texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false; // glTF UVs run top-down
      drawIdle();
      material = new MeshBasicMaterial({ map: texture });
      mesh.material = material;
      c.pick(mesh, "The talk");
      c.on("show", show);
      c.on("stop", idle);
      c.on("sound", ({ on }) => {
        soundOn = on;
        if (video) video.muted = !on;
      });
    },
    frame(t) {
      if (playing && video && video.readyState >= 2) drawVideo(video);
      else if (!showing && Math.floor(t * 20) !== tick) {
        tick = Math.floor(t * 20);
        drawIdle(t);
      }
    },
    input(e) {
      if (e.type === "click") ctx.emit("show", { kind: "talk" });
    },
    stop() {
      video?.pause();
      video?.removeAttribute("src");
      video?.load();
      texture.dispose();
      material.dispose();
    },
  };
}
