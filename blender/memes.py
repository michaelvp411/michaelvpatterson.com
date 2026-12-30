"""Turn the Joybeam GIFs in media/ into tiny silent clips for the device screens in the booth.

    blender -b --factory-startup -P blender/memes.py

Each GIF (7 to 37 MB) becomes blender/out/memes/<n>.mp4, 320x176, at most 4 seconds, cropped to
fill the device's wide screen, plus a <n>.jpg frame for looking at. Copy the ones that are
cleared for the site into public/media/memes/ as 1.mp4, 2.mp4 and so on.
"""
import glob
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "media", "Joybeam")
OUT = os.path.join(HERE, "out", "memes")
W, H, SECONDS = 320, 176, 4.0
os.makedirs(OUT, exist_ok=True)

files = sorted(f for f in glob.glob(os.path.join(SRC, "**", "GIFS", "**", "*.*"), recursive=True)
               if f.lower().endswith((".gif", ".mp4")))
scene = bpy.context.scene
se = scene.sequence_editor_create()
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100
scene.view_settings.view_transform = "Standard"
for n, f in enumerate(files, 1):
    for s in list(se.strips):
        se.strips.remove(s)
    try:
        movie = se.strips.new_movie("v", f, 1, 1)
    except Exception as e:
        print(f"[memes] {n} FAILED {os.path.basename(f)}: {e}", flush=True)
        continue
    el = movie.elements[0]
    fps = movie.fps or 24
    scene.render.fps = max(1, round(fps))
    scene.render.fps_base = scene.render.fps / fps
    total = movie.frame_final_duration
    k = max(W / el.orig_width, H / el.orig_height)  # fill, cropping the overflow
    movie.transform.scale_x = movie.transform.scale_y = k
    scene.frame_start, scene.frame_end = 1, max(1, min(total, int(SECONDS * fps)))
    im = scene.render.image_settings
    try:
        im.media_type = "IMAGE"
    except (AttributeError, TypeError):
        pass
    im.file_format = "JPEG"
    im.quality = 80
    scene.frame_set(max(1, scene.frame_end // 2))
    scene.render.filepath = os.path.join(OUT, f"{n}.jpg")
    scene.render.use_file_extension = False
    bpy.ops.render.render(write_still=True)
    try:
        im.media_type = "VIDEO"
    except (AttributeError, TypeError):
        pass
    im.file_format = "FFMPEG"
    ff = scene.render.ffmpeg
    ff.format, ff.codec = "MPEG4", "H264"
    ff.constant_rate_factor = "LOW"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = 24
    ff.audio_codec = "NONE"
    out = os.path.join(OUT, f"{n}.mp4")
    scene.render.filepath = out
    bpy.ops.render.render(animation=True)
    print(f"[memes] {n} {os.path.basename(f)[:50]} {el.orig_width}x{el.orig_height} {total / fps:.1f}s -> {os.path.getsize(out)} bytes", flush=True)
