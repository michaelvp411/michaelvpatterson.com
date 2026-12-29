# michaelvpatterson.com

Personal site for Michael Patterson. Concept, scope and open questions are in `PRD.md`; read it first.

## Process

- Work in phases (see below). Stop for Michael's approval at the end of each one. Do not start the next phase unasked.
- Commit locally after each approved phase. Never push, deploy, buy anything or touch DNS without asking first.
- Before saying something is done, take Playwright screenshots at desktop and phone sizes and look at them.

## Phases

0. PRD (this file and `PRD.md`).
1. Plain static site with all real content. It is also the fallback for phones, no WebGL, reduced motion and search engines.
2. One still image of the booth, modelled by Python scripts driving Blender and rendered in Cycles. Three rough compositions first, then refine the chosen one. List each render's three biggest flaws before showing it. Go/no-go gate for the 3D. Ask before installing Blender or anything else.
3. One working object: baked lighting, GLB, Three.js, one clickable badge that plays on the booth screen. Show the still first and fade to the live scene once loaded.
4. The rest, one object at a time, then sound (off by default), keyboard access and phone testing.

## Content rules

- Never invent employers, dates, metrics, quotes or ventures. Anything missing gets a visible `TODO` on the page.
- All content lives in one data file that both the plain site and the 3D scene read.
- Never publish: current employer, location, the personal Gmail address, phone number, revenue, deal sizes, quotas, customer names or customer counts. The résumé in `media/` contains several of these; take only titles, employers, years and awards from it.
- The only email shown is `mike@mikevp.xyz`.
- No stand-up comedy content. The dark hall is an aesthetic only.
- No real company logos until Michael approves each one. Employer names as plain text are fine.
- No photo that shows another person until Michael approves that photo.
- felixrieseberg.com is a quality bar only. Do not copy its room, desk, TV, tapes, code or assets. The scene is an open hall with one booth, not an enclosed room.

## Tech rules

- Vite, TypeScript and plain Three.js. Justify any other dependency to Michael before adding it.
- Budgets: plain page under 200 KB. 3D scene under 8 MB before it is interactive. 60 fps on a normal laptop.
- Each 3D object is its own module with `mount`, `frame`, `input` and `stop` hooks.
- The plain site must work with JavaScript off. The 3D scene is an enhancement on top of it.
- Respect `prefers-reduced-motion`. Sound is off by default.

## Assets

- Use only assets Michael owns, CC0 assets, or ones made for this project. Log every asset in `CREDITS.md` with source and licence.
- `media/` is Michael's raw source material (résumé, photos, talk videos). Never commit it: keep it in `.gitignore`. Copy an approved, resized file into the site's own assets folder when it is cleared for use.

## Commands

- `npm run dev` / `npm run build` / `npm run preview`: the site. `preview` serves `dist/` on port 4173.
- `node scripts/shots.mjs`: plain-page screenshots at desktop and phone sizes into `.shots/`.
- `node scripts/scene-shots.mjs`: drives the 3D booth (load, zoom, badge click, back) and screenshots each state.
- Blender runs from WSL as the Windows program. Pass scripts as Windows paths: `blender.exe -b --factory-startup -P "$(wslpath -w blender/bake.py)"`.
  - `blender/booth.py`: builds the scene and renders the stills into `blender/out/`.
  - `blender/bake.py`: bakes lighting into three textures and writes `public/scene/booth.glb`. Add `-- --quick` for a fast test.
  - `blender/clip.py`: cuts the talk clip for the booth screen into `public/media/talk-clip.mp4`.

## How the 3D fits together

- `src/boot.ts` decides who gets 3D: WebGL 2, a window at least 900 px wide, no reduced-motion preference, no data saver. Everyone else gets the plain page with nothing extra downloaded. `?plain` and `?booth` switch by hand.
- The booth is unlit in the browser. All light is baked into the textures in Blender with the same AgX look as the stills. Lettering is real geometry in a flat colour.
- One mesh per group in the GLB: `static`, `badge_0` to `badge_4` (same order as `content.jobs`), `boxes`, `floor`, `booth_screen`.
- Cameras in `src/scene/main.ts` (`SHOTS`) must match `CAMS` in `blender/booth.py`, and the poster image must be re-rendered if either changes.
