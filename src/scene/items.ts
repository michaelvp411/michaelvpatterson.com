// One description of each pickable item, used by the caption and the booth screen.
import { Mesh, type Material, type Object3D } from "three";
import type { Content, Link } from "../content.ts";
import type { Item } from "./types.ts";

export interface Card {
  eyebrow: string;
  title: string;
  sub?: string;
  lines: string[];
  links: Link[];
  /** A video the booth screen plays. */
  clip?: string;
  /** Something still missing, shown as a visible TODO. */
  todo?: string;
  /** What the note in the opened carton says. */
  inside?: string;
}

export function describe(item: Item, c: Content): Card {
  const talkLink: Link = { label: "Watch the full talk", handle: "YouTube", url: c.talk.url };
  if (item.kind === "talk") {
    return { eyebrow: c.talk.event, title: c.talk.title, lines: [c.talk.summary], links: [talkLink], clip: c.talk.clip };
  }
  if (item.kind === "job") {
    const j = c.jobs[item.index];
    return { eyebrow: j.years, title: j.employer, sub: j.title, lines: j.notes, links: j.clip ? [talkLink] : [] };
  }
  if (item.kind === "contact") {
    return { eyebrow: "Take a card", title: c.person.name, sub: c.person.tagline, lines: [], links: c.links };
  }
  const v = c.ventures[item.index];
  return { eyebrow: v.status ?? "Venture", title: v.name, lines: v.summary ? [v.summary] : [], links: v.links, todo: v.todo, inside: v.inside };
}

export const sameItem = (a: Item, b: Item) =>
  a.kind === b.kind && (!("index" in a) || a.index === (b as { index: number }).index);

/** Every material under an object: a mesh with lettering on it loads as a group of meshes. */
export function materialsOf<T extends Material = Material>(object: Object3D): T[] {
  const out: T[] = [];
  object.traverse((o) => {
    if (o instanceof Mesh) out.push(...((Array.isArray(o.material) ? o.material : [o.material]) as T[]));
  });
  return out;
}
