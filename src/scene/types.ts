import type { Object3D, PerspectiveCamera, Scene } from "three";
import type { Content } from "../content.ts";

export interface SceneEvents {
  /** A job's badge was chosen; the screen plays for it. */
  play: { job: number };
  /** Stop whatever the screen is playing and return to its idle card. */
  stop: undefined;
  /** The screen went back to idle by itself (the clip ended). */
  ended: undefined;
  sound: { on: boolean };
}

export interface Ctx {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The loaded booth. Find parts with root.getObjectByName(). */
  root: Object3D;
  content: Content;
  /** Register an object as hoverable and clickable. The owner module receives its input. */
  pick(object: Object3D): void;
  on<K extends keyof SceneEvents>(event: K, fn: (data: SceneEvents[K]) => void): void;
  emit<K extends keyof SceneEvents>(event: K, data: SceneEvents[K]): void;
}

export interface SceneInput {
  type: "hover" | "leave" | "click";
  object: Object3D;
}

/** Every object in the booth is one of these. */
export interface SceneModule {
  mount(ctx: Ctx): void;
  /** t and dt are seconds. */
  frame(t: number, dt: number): void;
  input(event: SceneInput): void;
  stop(): void;
}
