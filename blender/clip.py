"""Cut a short, small, web-ready clip of the talk for the booth screen.

    blender -b --factory-startup -P blender/clip.py -- <source.mp4> <start_s> <length_s> [--probe]

Writes public/media/talk-clip.mp4 (H.264 + AAC, half the source size). With --probe it only
prints the source's size and length and saves five frames to blender/out/clip/.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index("--") + 1:]
src, start_s, length_s = args[0], float(args[1]), float(args[2])
probe = "--probe" in args

scene = bpy.context.scene
se = scene.sequence_editor_create()
movie = se.strips.new_movie("v", src, 1, 1)
sound = se.strips.new_sound("a", src, 2, 1)
el = movie.elements[0]
fps = movie.fps
scene.render.fps = round(fps)
scene.render.fps_base = round(fps) / fps
total = movie.frame_final_duration
print(f"[clip] {el.orig_width}x{el.orig_height} {fps:.3f} fps {total / fps:.1f} s", flush=True)

# half size: the source clips are 1080x1920 vertical cuts with burned-in captions
scene.render.resolution_x, scene.render.resolution_y = el.orig_width // 2, el.orig_height // 2
movie.transform.scale_x = movie.transform.scale_y = 0.5
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"

if probe:
    scene.render.resolution_x, scene.render.resolution_y = el.orig_width // 3, el.orig_height // 3
    movie.transform.scale_x = movie.transform.scale_y = 1 / 3
    scene.render.image_settings.file_format = "JPEG"
    for i in range(5):
        scene.frame_set(1 + int(total * (i + 0.5) / 5))
        scene.render.filepath = os.path.join(HERE, "out", "clip", f"probe_{i}.jpg")
        bpy.ops.render.render(write_still=True)
else:
    scene.frame_start = 1 + int(start_s * fps)
    scene.frame_end = scene.frame_start + int(length_s * fps)
    im = scene.render.image_settings
    try:
        im.media_type = "VIDEO"
    except (AttributeError, TypeError):
        pass
    im.file_format = "FFMPEG"
    ff = scene.render.ffmpeg
    ff.format = "MPEG4"
    ff.codec = "H264"
    ff.constant_rate_factor = "MEDIUM"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = 48
    ff.audio_codec = "AAC"
    ff.audio_bitrate = 96
    ff.audio_channels = "MONO"
    out = os.path.join(os.path.dirname(HERE), "public", "media", "talk-clip.mp4")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    scene.render.filepath = out
    scene.render.use_file_extension = False
    bpy.ops.render.render(animation=True)
    print("[clip] wrote", out, os.path.getsize(out), "bytes", flush=True)
