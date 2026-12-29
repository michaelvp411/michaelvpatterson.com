import type { Object3D, PerspectiveCamera, Scene } from "three";
import type { Content } from "../content.ts";

/** Something on the booth a visitor can pick. Indexes point into content.jobs and content.ventures. */
export type Item = { kind: "talk" } | { kind: "job"; index: number } | { kind: "venture"; index: number };

export interface SceneEvents {
  /** An item was picked: the screen shows it and the panel describes it. */
  show: Item;
  /** Put the screen back to its idle card and close the panel. */
  stop: undefined;
  /** The screen went back to idle by itself (a clip ended). */
  ended: undefined;
  sound: { on: boolean };
}

export interface Ctx {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The loaded booth. Find parts with root.getObjectByName(). */
  root: Object3D;
  content: Content;
  /** Register an object as hoverable and clickable. The module that registers it receives its input. */
  pick(object: Object3D, label: string): void;
  on<K extends keyof SceneEvents>(event: K, fn: (data: SceneEvents[K]) => void): void;
  emit<K extends keyof SceneEvents>(event: K, data: SceneEvents[K]): void;
}

export interface SceneInput {
  type: "hover" | "leave" | "click";
  object: Object3D;
}

/** Every object on the booth is one of these. */
export interface SceneModule {
  mount(ctx: Ctx): void;
  /** t and dt are seconds. */
  frame(t: number, dt: number): void;
  input(event: SceneInput): void;
  stop(): void;
}
