"""Turn a rendered still into a web JPEG.

    blender -b --factory-startup -P blender/poster.py -- <still.png> <out.jpg> [width]
"""
import os
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[0], args[1]
s = bpy.context.scene
s.view_settings.view_transform = "Standard"  # the still already has its look
s.render.image_settings.file_format = "JPEG"
s.render.image_settings.quality = 80
img = bpy.data.images.load(src)
if len(args) > 2:
    w = int(args[2])
    img.scale(w, round(w * img.size[1] / img.size[0]))
img.save_render(dst, scene=s)
print("[poster]", dst, os.path.getsize(dst), flush=True)
