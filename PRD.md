# PRD: michaelvpatterson.com

Status: all four phases built and live at michaelvpatterson.com (GitHub Pages) on 2026-12-29. A second, more immersive version of the booth was built the same day on the local `immersive` branch and is waiting for Michael's approval before it is pushed. Sources: interview (2026-12-29), `media/2027Michael Patterson Resume.docx`, getjoybeam.com, joybeam.ai, the talk's YouTube page.

## Problem

Michael Patterson has no personal site. A stranger who hears his name (after the talk, on LinkedIn, from a Joybeam page) has nowhere to learn in one place who he is and what he has built, and nothing that makes him memorable.

## Audience and action

- **Audience:** everyone, written for a stranger who has never heard of him.
- **The one action:** connect on socials. LinkedIn is the primary button (assumed, see open questions); GitHub and `mike@mikevp.xyz` are secondary.

## Success criteria

1. Within 10 seconds, without interacting, a visitor can read his name, a one-line description, and see the talk and Joybeam. In the booth the name and description are the lit sign on the wall, and they are also one small line of HTML under the picture.
2. A visitor can describe the site the next day ("the dark trade show hall with one booth still lit").
3. The plain site stands alone: all content reachable with no WebGL, no JavaScript, reduced motion, and by search engines. Phones get the booth, with the text version one tap away.
4. Budgets: plain page under 200 KB; 3D scene under 8 MB before interactive; 60 fps on a normal laptop.
5. Every fact on the site traces to a source Michael supplied. Anything missing shows as a visible TODO.

## Concept

A trade show floor after closing time: a dark, open hall with one demo booth still lit. An open hall, not an enclosed room or a desk. The booth fills the window with almost nothing on top of it: the visitor walks up from the aisle, looks around, and the camera goes to whatever they pick. The words for each thing are on the thing itself (badge faces, the screen, the light box), with a short caption under the picture. Mood is quiet, warm booth light against the dark, dry humor. The dark, single-spotlight look is an aesthetic only; stand-up comedy is not mentioned anywhere.

| Object | Content | Priority |
|---|---|---|
| Booth screen | Plays what the visitor picks. Default: the talk | Core |
| Badges on a hook | Past jobs | Core |
| Joybeam devices (the real case, in three colours: one on the counter, two on the boxes) | Joybeam. Screens shuffle Joybeam's own meme clips; the counter one also reacts to what the visitor does. Goal: turn on the mic and it reacts like joybeam.ai | Core |
| Joybeam boxes on the floor | Joybeam | Core |
| Taped carton beside them | The trading bot: a visible TODO. Picking it opens the flaps onto a note, "shhhh top secret" (Michael, 2026-12-30) | Core |
| Card holder on the counter | The one action: connect on socials | Core |
| Lit name sign and light box | Name, one-line description, the lede | Core |
| Service bell | Nothing. Nobody comes | Delight |

## Content in scope

**Talk.** "The Lethal Trifecta Is Already on Your Laptops", AI Engineer World's Fair, https://youtu.be/abw_m-DRi1k. No view count is shown. The ten MP4s in `media/` are clips of this talk and may play on the booth screen. How coding agents that read private data, take in untrusted content and reach the internet create an exfiltration risk on developer machines.

**Past jobs (badges).** Titles and years from the résumé.

| Employer | Title | Years |
|---|---|---|
| Coder | Staff Solutions Engineer | 2025–2026 |
| Drata | Partner Solutions Engineer | 2023–2024 |
| Deque | Solutions Engineering Manager | 2022–2023 |
| Okta | Sales Engineer | 2020–2022 |
| Bank of America | DevOps Engineer | 2018–2020 |

Awards that may be shown: SE of the Year 2025 (Coder), President's Club (Okta), built Deque's sales engineering department, created Drata's first product certification program.

**Ventures (swag boxes).** Start with two; more are added later.

- **Joybeam.** Draft, needs approval: "A small AI desk companion that listens to the room and reacts with memes and GIFs. No prompts." Links: getjoybeam.com (the device, pre-order beta), joybeam.ai (free browser version).
- **Trading bot.** Filler for now: shown as a visible TODO card with no details.

**Links.** linkedin.com/in/morevalueplz, github.com/michaelvp411, x.com/morevalueplease, instagram.com/morevalueplz, getjoybeam.com, joybeam.ai, mike@mikevp.xyz.

## Non-goals

- No copy of felixrieseberg.com: not its room, desk, TV, tapes, code or assets.
- No blog, CMS, newsletter, analytics or contact form in this build.
- No stand-up content.
- No current employer, location, personal email, phone number, revenue, deal sizes, quotas or customer names.
- No real company logos, and no photos showing other people, until Michael approves each one.
- No push, deploy, purchase or DNS change without asking.

## Open questions

1. **Coder.** The résumé ends Coder in 10/2026, so it is treated as a past job and gets a badge. Not yet confirmed.
2. **Primary social.** LinkedIn assumed. Any others (X, YouTube, Bluesky)?
3. **Joybeam on the counter.** Reactions must be assets Michael owns or that are drawn for the site. Does Joybeam have its own reaction art to use?
4. **Other talks.** The résumé lists KubeCon 2025, HumanX and agentic AI meetups. Left off until confirmed.
5. **Earlier career.** The résumé says 13 years but starts in 12/2018. Anything before Bank of America to show?
6. **Photos.** Which may be used: the headshot, the caricature?
7. **Branding.** Use the More Value Please brand, or let the booth set its own look?
8. **Education and languages.** Left off until confirmed.

## Resolved

- 2026-12-29: Michael on the first live version: "too much like a web page", "models look a little weak", and going back to the aisle left him unable to get back in. The booth was rebuilt: it fills the window, the page text is gone from on top of it, the camera flies to each object, the booth has its own truss and lights, and no choice is stored between visits. The text version is one button away.
- 2026-12-29: phones get the 3D booth too. The generic display cube is replaced by the real Joybeam case from Michael's print file, and the screens shuffle his GIFs. Mic-driven memes are the goal but need work on joybeam.ai first (no guest access exists there today).
- 2026-12-29: no stage and no lit hall. The booth stands alone in darkness; the opening shot is wide from the aisle and the camera zooms in to the booth.
- 2026-12-29: the cardboard swag stack is replaced by Joybeam mailer boxes, textured from the packaging dielines Michael supplied in `media/`.
- 2026-12-30: the boxes are the real size, 25 x 17 x 9 cm, from the dimensions sheet Michael added to `media/Joybeam/`. The trading bot carton opens; the note inside says "shhhh top secret".
- Trading bot is filler for now. No other ventures are listed yet.
- No talk view count.
- The MP4s are clips of the talk.
