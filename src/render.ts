// Renders content.ts to static HTML at build time, so the page works with
// JavaScript off. Called from the Vite plugin in vite.config.ts.
import type { Content, Job, Link, Venture } from "./content.ts";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ext = (url: string) => (url.startsWith("mailto:") ? "" : ' rel="noopener me"');

const todo = (text: string) => `<p class="todo"><strong>TODO</strong> ${esc(text)}</p>`;

function job(j: Job): string {
  return `<li class="badge" id="job-${esc(j.id)}">
  <p class="badge-years">${esc(j.years)}</p>
  <h3>${esc(j.employer)}</h3>
  <p class="badge-title">${esc(j.title)}</p>
  <ul>${j.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
</li>`;
}

function venture(v: Venture): string {
  const links = v.links
    .map((l) => `<li><a href="${esc(l.url)}"${ext(l.url)}>${esc(l.handle)}</a> <span>${esc(l.label)}</span></li>`)
    .join("");
  return `<li class="box" id="venture-${esc(v.id)}">
  <h3>${esc(v.name)}${v.status ? ` <span class="status">${esc(v.status)}</span>` : ""}</h3>
  ${v.summary ? `<p>${esc(v.summary)}</p>` : ""}
  ${v.todo ? todo(v.todo) : ""}
  ${links ? `<ul class="box-links">${links}</ul>` : ""}
</li>`;
}

function link(l: Link): string {
  return `<li><a href="${esc(l.url)}"${ext(l.url)}><span class="l">${esc(l.label)}</span><span class="h">${esc(l.handle)}</span></a></li>`;
}

export function renderBody(c: Content): string {
  const primary = c.links[0];
  return `<a class="skip" href="#main">Skip to content</a>
<header class="site">
  <a class="name" href="/">${esc(c.person.name)}</a>
  <nav aria-label="Site"><a href="#talk">Talk</a><a href="#work">Work</a><a href="#ventures">Ventures</a><a href="#links">Links</a></nav>
</header>
<main id="main" tabindex="-1">
  <section class="hero" aria-labelledby="hi">
    <p class="eyebrow">The hall closed hours ago. One booth is still lit.</p>
    <h1 id="hi">${esc(c.person.name)}</h1>
    <p class="tagline">${esc(c.person.tagline)}</p>
    <p class="lede">${esc(c.person.lede)}</p>
    <p class="cta"><a class="btn" href="${esc(primary.url)}"${ext(primary.url)}>Connect on ${esc(primary.label)}</a><a class="more" href="#links">Other ways to reach me</a></p>
    <figure class="hero-figure"><img src="/scene/booth-960.jpg" width="960" height="540" loading="lazy" decoding="async" alt="A trade show booth under its own lights in a dark hall. The slatted wall carries Michael Patterson's name in lit letters, five badges from past jobs and a screen showing his talk. Joybeam boxes are piled by the counter."></figure>
  </section>

  <section id="talk" aria-labelledby="talk-h">
    <p class="eyebrow">On the booth screen</p>
    <h2 id="talk-h">Talk</h2>
    <a class="screen" href="${esc(c.talk.url)}" rel="noopener">
      <span class="screen-event">${esc(c.talk.event)}</span>
      <span class="screen-title">${esc(c.talk.title)}</span>
      <span class="screen-go"><span aria-hidden="true">&#9654;&#xFE0E;</span> Watch on YouTube</span>
    </a>
    <p>${esc(c.talk.summary)}</p>
  </section>

  <section id="about" aria-labelledby="about-h">
    <p class="eyebrow">Behind the counter</p>
    <h2 id="about-h">About</h2>
    ${c.person.about.map((p) => `<p>${esc(p)}</p>`).join("\n    ")}
  </section>

  <section id="work" aria-labelledby="work-h">
    <p class="eyebrow">Badges on the hook</p>
    <h2 id="work-h">Work</h2>
    <ol class="badges">
${c.jobs.map(job).join("\n")}
    </ol>
  </section>

  <section id="ventures" aria-labelledby="ventures-h">
    <p class="eyebrow">Boxes on the floor</p>
    <h2 id="ventures-h">Ventures</h2>
    <ul class="boxes">
${c.ventures.map(venture).join("\n")}
    </ul>
  </section>

  <section id="links" aria-labelledby="links-h">
    <p class="eyebrow">Take a card</p>
    <h2 id="links-h">Links</h2>
    <ul class="links">
${c.links.map(link).join("\n")}
    </ul>
  </section>
</main>
<footer class="site">
  <p>${esc(c.person.name)}. Please take your lanyard with you.</p>
</footer>`;
}

export function renderHead(c: Content): string {
  const ld = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: c.person.name,
    url: c.site.url,
    description: c.site.description,
    sameAs: c.links.filter((l) => l.url.startsWith("https://")).map((l) => l.url),
  };
  return `<title>${esc(c.site.title)}</title>
<meta name="description" content="${esc(c.site.description)}">
<link rel="canonical" href="${esc(c.site.url)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(c.site.title)}">
<meta property="og:description" content="${esc(c.site.description)}">
<meta property="og:url" content="${esc(c.site.url)}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
}
