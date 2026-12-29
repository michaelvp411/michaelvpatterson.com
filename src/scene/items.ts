// One description of each pickable item, used by both the booth screen and the HTML panel.
import type { Content, Link } from "../content.ts";
import type { Item } from "./types.ts";

export interface Card {
  eyebrow: string;
  title: string;
  sub?: string;
  lines: string[];
  links: Link[];
  /** A video the screen plays instead of drawing the card. */
  clip?: string;
}

export function describe(item: Item, c: Content): Card {
  const talkLink: Link = { label: "Watch the full talk", handle: "YouTube", url: c.talk.url };
  if (item.kind === "talk") {
    return { eyebrow: c.talk.event, title: c.talk.title, lines: [c.talk.summary], links: [talkLink], clip: c.talk.clip };
  }
  if (item.kind === "job") {
    const j = c.jobs[item.index];
    return { eyebrow: j.years, title: j.employer, sub: j.title, lines: j.notes, links: j.clip ? [talkLink] : [], clip: j.clip };
  }
  const v = c.ventures[item.index];
  return {
    eyebrow: v.status ?? "Venture",
    title: v.name,
    lines: [v.summary ?? v.todo ?? ""].filter(Boolean),
    links: v.links,
  };
}

export const sameItem = (a: Item, b: Item) =>
  a.kind === b.kind && (a.kind === "talk" || a.index === (b as { index: number }).index);
