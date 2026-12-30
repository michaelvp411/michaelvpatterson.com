// The single source of content. The plain site renders it to HTML at build
// time (src/render.ts); the 3D scene will read the same object.
// Rules: nothing here is invented. A missing fact is `todo: "..."`, which the
// page shows as a visible TODO. See CLAUDE.md for what must never appear.

export interface Link {
  label: string;
  handle: string;
  url: string;
}

export interface Job {
  id: string;
  employer: string;
  title: string;
  years: string;
  notes: string[];
  /** A video the booth screen plays for this job. */
  clip?: string;
}

export interface Venture {
  id: string;
  name: string;
  status?: string;
  summary?: string;
  links: Link[];
  todo?: string;
  /** What the booth shows when its carton is opened. */
  inside?: string;
}

export const content = {
  site: {
    url: "https://michaelvpatterson.com/",
    title: "Michael Patterson",
    description:
      "Michael Patterson is a sales engineer and builder. He speaks about AI agent security and makes Joybeam.",
  },

  person: {
    name: "Michael Patterson",
    tagline: "Sales engineer and builder.",
    lede: "I speak about AI agent security, and I make Joybeam, a desk companion that answers the room with memes.",
    about: [
      "Thirteen years across software engineering, DevOps and sales engineering. I have spent a lot of them standing at a booth explaining software to strangers, which is why this site looks the way it does.",
    ],
  },

  talk: {
    title: "The Lethal Trifecta Is Already on Your Laptops",
    event: "AI Engineer World's Fair",
    url: "https://youtu.be/abw_m-DRi1k",
    /** A short cut of the talk for the booth screen. Made by blender/clip.py. */
    clip: "/media/talk-clip.mp4",
    summary:
      "Coding agents that read private data, take in untrusted content and reach the internet create an exfiltration risk on developer machines. This talk shows how.",
  },

  jobs: [
    {
      id: "coder",
      employer: "Coder",
      title: "Staff Solutions Engineer",
      years: "2025–2026",
      notes: ["SE of the Year 2025", "AI Engineer World's Fair speaker"],
      clip: "/media/talk-clip.mp4",
    },
    {
      id: "drata",
      employer: "Drata",
      title: "Partner Solutions Engineer",
      years: "2023–2024",
      notes: ["Created Drata's first product certification program"],
    },
    {
      id: "deque",
      employer: "Deque",
      title: "Solutions Engineering Manager",
      years: "2022–2023",
      notes: ["Built the sales engineering department from scratch"],
    },
    {
      id: "okta",
      employer: "Okta",
      title: "Sales Engineer",
      years: "2020–2022",
      notes: ["President's Club"],
    },
    {
      id: "bofa",
      employer: "Bank of America",
      title: "DevOps Engineer",
      years: "2018–2020",
      notes: ["Build and pipeline support for internal software teams"],
    },
  ] satisfies Job[] as Job[],

  ventures: [
    {
      id: "joybeam",
      name: "Joybeam",
      status: "Pre-order beta",
      summary:
        "A small AI desk companion that listens to the room and reacts with memes and GIFs. No prompts.",
      links: [
        { label: "The device", handle: "getjoybeam.com", url: "https://getjoybeam.com" },
        { label: "Free in your browser", handle: "joybeam.ai", url: "https://joybeam.ai" },
      ],
    },
    {
      id: "trading-bot",
      name: "Trading bot",
      links: [],
      todo: "Name, description and link to come.",
      inside: "shhhh top secret",
    },
  ] satisfies Venture[] as Venture[],

  // First entry is the primary action.
  links: [
    { label: "LinkedIn", handle: "in/morevalueplz", url: "https://www.linkedin.com/in/morevalueplz" },
    { label: "GitHub", handle: "michaelvp411", url: "https://github.com/michaelvp411" },
    { label: "X", handle: "@morevalueplease", url: "https://x.com/morevalueplease" },
    { label: "Instagram", handle: "@morevalueplz", url: "https://www.instagram.com/morevalueplz/" },
    { label: "Email", handle: "mike@mikevp.xyz", url: "mailto:mike@mikevp.xyz" },
  ] satisfies Link[] as Link[],
};

export type Content = typeof content;
