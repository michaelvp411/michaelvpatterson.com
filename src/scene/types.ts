import type { Object3D, PerspectiveCamera, Scene } from "three";
import type { Content } from "../content.ts";

/** Something on the booth a visitor can pick. Indexes point into content.jobs and content.ventures. */
export type Item =
  | { kind: "talk" }
  | { kind: "job"; index: number }
  | { kind: "venture"; index: number; /** picked on this Joybeam device: the camera goes to it */ device?: number }
  | { kind: "contact" };

export interface SceneEvents {
  /** An item was picked: the camera goes to it and the caption describes it. */
  show: Item;
  /** Step back from the item to the whole booth. */
  stop: undefined;
  /** The screen went back to idle by itself (a clip ended). */
  ended: undefined;
  sound: { on: boolean };
  /** Someone rang the bell. */
  ring: undefined;
}

/** A rectangle in the scene, as bake.py wrote it. */
export interface Rect {
  center: number[];
  right: number[];
  up: number[];
  hw: number;
  hh: number;
}

export interface Anchors {
  badges: (Rect & { peg: number[] })[];
  lights: { pos: number[]; target: number[]; angle: number; color: number[]; house?: boolean }[];
  exits: { center: number[] }[];
  lanyards: number[][];
  screen: Rect;
  joys: Rect[];
  counter: { center: number[] };
  cards: { center: number[] };
  bell: { center: number[] };
  boxes: { center: number[] };
  /** The taped carton: the note inside it, and the hinge each flap swings on (open is radians about axis). */
  todo: { center: number[]; note: { center: number[] }; flaps: { peg: number[]; axis: number[]; open: number }[] };
  shots: Record<string, { cam: number[]; look: number[]; lens: number }>;
}

export interface Ctx {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The loaded booth. Find parts with root.getObjectByName(). */
  root: Object3D;
  content: Content;
  anchors: Anchors;
  /** Register an object as hoverable and clickable. The module that registers it receives its input.
   * center is where its marker goes, if the middle of the object is not on the object. */
  pick(object: Object3D, label: string, center?: number[]): void;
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
