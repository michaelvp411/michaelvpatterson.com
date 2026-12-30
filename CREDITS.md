# Credits

Every asset used on the site is logged here with its source and licence.

| Asset | Used for | Source | Licence |
|---|---|---|---|
| Favicon (inline SVG badge) | Browser tab icon | Made for this project | Owned by Michael Patterson |
| Joybeam box artwork (two packaging dielines) | Textures on the Joybeam boxes in the 3D scene | Supplied by Michael Patterson in `media/` | Owned by Michael Patterson / Joybeam |
| Bfont (Blender's built-in font) | Lettering inside the 3D scene | Bundled with Blender | Free to use in rendered output |
| Talk clip (`public/media/talk-clip.mp4`, 32 s) | Plays on the booth screen | Cut down from a clip Michael supplied of his AI Engineer World's Fair talk; the recording was published by AI Engineer | Supplied and approved by Michael Patterson. Shows the event's lectern branding |
| Booth images (`public/scene/poster-wide.jpg`, `booth-960.jpg`) and the 3D scene (`booth.glb`) | The opening still, the plain page's picture, the live booth | Modelled, rendered and baked from `blender/booth.py`. Every model (truss, lights, wall, counter, cartons, cases, bell) is built by that script; no downloaded models or textures. The opening still is a screenshot of the live booth | Made for this project |
| Sound (hall air, hum, footsteps, tick, bell) | Plays only after the visitor turns sound on | Synthesised in `src/scene/sound.ts`; no audio files | Made for this project |
| Badge faces | The front of each badge in the 3D scene | Drawn in the browser by `src/scene/objects/badges.ts` from `src/content.ts` | Made for this project |
| Counter display reactions ("ha.", "lol." and so on) | The Joybeam display on the counter | Text drawn in `src/scene/objects/display.ts`, standing in for real memes | Made for this project |

No photos, logos, fonts or third-party files are used on the plain page. Text is set in the visitor's system fonts.
