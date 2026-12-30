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
- three.js add-ons that ship inside the `three` package (GLTFLoader, EffectComposer, UnrealBloomPass) are not new dependencies.
- The plain site must work with JavaScript off. The 3D scene is an enhancement on top of it.
- Respect `prefers-reduced-motion`. Sound is off by default.

## Assets

- Use only assets Michael owns, CC0 assets, or ones made for this project. Log every asset in `CREDITS.md` with source and licence.
- `media/` is Michael's raw source material (résumé, photos, talk videos). Never commit it: keep it in `.gitignore`. Copy an approved, resized file into the site's own assets folder when it is cleared for use.

## Commands

- `npm run dev` / `npm run build` / `npm run preview`: the site. `preview` serves `dist/` on port 4173.
- Browser checks need a Chromium and two libraries that are not installed system-wide here. `. ./.pwenv` sets them up for the current shell (the file is local and not committed).
- `node scripts/shots.mjs`: plain-page screenshots at desktop and phone sizes into `.shots/`.
- `node scripts/scene-shots.mjs`: the full check. Drives the 3D booth by mouse, keyboard and touch, goes back to the aisle and in again, switches to the text version and back, confirms phones, reduced motion and `?plain` get the plain page, and exits non-zero on any failure. Run it before saying anything is done.
- `node scripts/look.mjs [url] [labels]`: one screenshot per camera stop, for looking at the picture. Add `?fx` to the URL to keep the bloom on in the test browser, which otherwise drops it for being slow.
- `node scripts/poster.mjs`: screenshots the live booth from the aisle into `public/scene/poster-wide.jpg`, so the opening still matches the scene it fades into.
- Blender runs from WSL as the Windows program. Pass scripts as Windows paths: `blender.exe -b --factory-startup -P "$(wslpath -w blender/bake.py)"`.
  - `blender/booth.py`: builds the scene and renders stills into `blender/out/` (`-- wide home screen badges boxes counter`).
  - `blender/bake.py`: bakes lighting into eight textures, writes `public/scene/booth.glb` and `src/scene/anchors.json`. About three minutes with `-- --quick` (half-size textures, for trying things), much longer without.
  - `blender/clip.py`: cuts the talk clip for the booth screen into `public/media/talk-clip.mp4`.
  - `blender/case.py`: reads the real Joybeam case from the 3MF print file in `media/Joybeam/` (`booth.py` uses it; needs `media/` present to bake).
  - `blender/memes.py`: turns the Joybeam GIFs in `media/` into small silent clips in `blender/out/memes/`. Look at every one before copying it to `public/media/memes/`; the device screens shuffle `1.mp4` to `10.mp4` (`CLIPS` in `display.ts`).
  - `blender/poster.py`: turns a rendered still into a web JPEG (`booth-960.jpg`, the plain page's picture, from the `home` still).
- After changing `blender/booth.py`: re-run `bake.py`, build, run `poster.mjs`, build again, run the full check. Re-render the `home` still and `booth-960.jpg` if the booth looks different.

## How the 3D fits together

- `src/boot.ts` decides who gets 3D: WebGL 2, no reduced-motion preference, no data saver. Phones get it too (Michael, 2026-12-29: the reference works on a phone, so must this). Everyone else gets the plain page with nothing extra downloaded. `?plain` forces the plain page for that one load.
- Phones (Michael, 2026-12-29: "really far", "hard to move around with gestures", "tapping takes me away or on the wrong things"): on an upright screen the view angle is capped, the opening shot moves closer, and the booth is seen from a row of five close stops (`STOPS` in `main.ts`) reached by swiping or the arrow buttons, instead of free dragging. A tap within 44 px of a marker means that marker; the markers stay visible on touch screens; a stray tap never steps back (the Back button does). A drag is never a tap. Finger movement is tracked from positions, not `movementX`, which phones do not report reliably. Phone styles are the `max-width: 700px` and `max-aspect-ratio: 4/5` blocks in `style.css`; rules there need the `.stage` prefix to beat `.stage button`.
- Nothing is stored between visits: no cookie, no localStorage. An earlier version remembered "plain" and people got stuck in it. The booth has a "Text version" button and the text version has a "Back to the booth" button; both are instant.
- With 3D, the booth fills the window (`.stage`, fixed) and the plain page underneath is hidden. On top of the picture there is only: one line and two buttons in the aisle, a back button, sound and text-version buttons, and a caption for the picked item. Keep it that way; Michael's note on the first version was "too much like a web page".
- Three levels: `aisle` (title card), `booth` (look around, pick things), `focus` (the camera has gone to one item, caption up). Escape, the back button, the wheel and a click on nothing all step back one level. `stage.dataset.shot` is the level once the camera has arrived, `moving` before.
- The booth is unlit in the browser. All light is baked into the textures in Blender with the same AgX look as the stills. Lettering is real geometry in a flat colour (`flat_*` materials; `glow_*` ones are the lit sign and are drawn brighter than white so they bloom).
- One mesh per group in the GLB: `static`, `truss`, `props`, `bell`, `badge_0` to `badge_4` (same order as `content.jobs`), `boxes`, `todo`, `todo_flap_0` and `todo_flap_1` (the carton's flaps, with their origins on the hinges), `floor`, `floor_far`, `hall`, `hallprops`, and bare rectangles the page draws on: `booth_screen`, `joy_screen_0` to `joy_screen_2`, `badge_face_0` to `badge_face_4`. The Joybeam devices are `joy_0` to `joy_2`. A group with lettering loads as a group of meshes, so use `materialsOf()` from `items.ts`, never `mesh.material`.
- `src/scene/anchors.json` is written by `bake.py`: camera stops (`CAMS` in `booth.py`), where the screens and badges are, where the lights are. The page reads positions from it and hard-codes none.
- One module per object in `src/scene/objects/`: `screen`, `badges`, `boxes` (the Joybeam boxes, and the trading bot carton, which opens its flaps onto a note when picked; `anchors.todo` has the hinges and the note), `cards`, `bell`, `display` (the three Joybeam devices), and `air` (light beams and dust; nothing to pick). They talk through events (`show`, `stop`, `ended`, `sound`, `ring`) and never import each other. `src/scene/items.ts` describes each item once, for the caption and the booth screen.
- Every pickable gets a real button placed over it (`.spot`). It is a small pulsing dot until the visitor has picked something, and it is how keyboard and screen-reader users reach the object. `ctx.pick()` makes it; add nothing by hand.
- Bloom (`UnrealBloomPass`) turns itself off after three seconds under 40 fps. `?fx` keeps it on, `?nofx` starts without it, `?fps` shows a frame counter.

## Hosting

- GitHub Pages, built by `.github/workflows/deploy.yml` on every push to `main`. `public/CNAME` sets the domain. DNS stays at GoDaddy.
- So a push to `main` is a deploy. Ask Michael before pushing, as before.

## Joybeam devices: where this is going

- Sizes are the real ones (Michael, 2026-12-30, `media/Joybeam/jb box dimensions.avif`): device 22 x 14 x 6 cm, box 25 x 17 x 9 cm. `BOX_W/D/H` in `booth.py`.
- Now: the three devices shuffle the clips in `public/media/memes/`, loaded only after the booth is up. Click one for the next meme.
- Goal (Michael, 2026-12-29): a visitor turns on the mic and a device reacts the way joybeam.ai does. Not built. What was learned from the joybeam.ai code (`C:\Users\Nerdy\workspace\joybeam.ai`, read-only from here): there is no guest mode, the API only accepts its own origins, and memes arrive over a socket tied to an account's device. So this site cannot do it alone; it needs a change on the joybeam.ai side first (a guest/demo endpoint with its own caps, or an embeddable page). Do not ship anything that spends a real account's quota or puts a device id in this public repo.
