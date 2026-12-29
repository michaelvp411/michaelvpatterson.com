// The booth screen. Idle, it shows the talk's title card. On "play" it plays the talk clip.
// The clip is a vertical cut (slide on top, speaker and captions below), so each frame is
// re-laid out for a wide screen: speaker on the right, slide and title on the left.
import { CanvasTexture, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";
import type { Ctx, SceneModule } from "../types.ts";

const CLIP = "/media/talk-clip.mp4";
const W = 1024;
const H = 588; // the screen is 1.22 m by 0.70 m

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
// regions of the 540x960 clip
const SLIDE = { x: 0, y: 56, w: 540, h: 310 };
const SPEAKER = { x: 0, y: 495, w: 540, h: 465 };

export function screen(): SceneModule {
  let ctx: Ctx;
  let material: MeshBasicMaterial;
  let texture: CanvasTexture;
  let g: CanvasRenderingContext2D;
  let video: HTMLVideoElement | null = null;
  let playing = false;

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

  function drawCard() {
    const { talk } = ctx.content;
    g.fillStyle = "#2f61b6";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#ffcf7a";
    g.font = `600 30px ${FONT}`;
    g.fillText(talk.event.toUpperCase(), 84, 110);
    g.fillStyle = "#fff8ec";
    g.font = `700 66px ${FONT}`;
    const y = wrap(talk.title.toUpperCase(), 84, 215, W - 300, 88);
    g.fillStyle = "#ffcf7a";
    g.fillRect(84, y + 50, 420, 10);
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
    g.fillStyle = "#ffcf7a";
    g.font = `600 17px ${FONT}`;
    g.fillText(talk.event.toUpperCase(), 20, lh + 100);
    g.fillStyle = "#fff8ec";
    g.font = `700 30px ${FONT}`;
    wrap(talk.title, 20, lh + 145, lw, 38);
    texture.needsUpdate = true;
  }

  function idle() {
    playing = false;
    video?.pause();
    drawCard();
  }

  function play() {
    if (!video) {
      video = document.createElement("video");
      video.src = CLIP;
      video.muted = true; // sound is off by default
      video.playsInline = true;
      video.preload = "auto";
      video.addEventListener("ended", () => {
        idle();
        ctx.emit("ended", undefined);
      });
    }
    video.currentTime = 0;
    playing = true;
    void video.play().catch(() => {
      idle();
      ctx.emit("ended", undefined);
    });
  }

  return {
    mount(c) {
      ctx = c;
      const mesh = c.root.getObjectByName("booth_screen") as Mesh;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      g = canvas.getContext("2d")!;
      texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false; // glTF UVs run top-down
      drawCard();
      material = new MeshBasicMaterial({ map: texture });
      mesh.material = material;
      c.on("play", play);
      c.on("stop", idle);
      c.on("sound", ({ on }) => {
        if (video) video.muted = !on;
      });
    },
    frame() {
      if (playing && video && video.readyState >= 2) drawVideo(video);
    },
    input() {},
    stop() {
      video?.pause();
      video?.removeAttribute("src");
      video?.load();
      texture.dispose();
      material.dispose();
    },
  };
}
