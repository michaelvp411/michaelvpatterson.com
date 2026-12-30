"""The Joybeam case, from the 3MF print file in media/. A 3MF is a zip of XML: read it directly.

    load_case() returns a mesh object in metres, as printed (not yet oriented).
Run directly to render inspection views into blender/out/jb/.
"""
import glob
import os
import re
import sys
import zipfile

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.join(HERE, "..", "media", "Joybeam")


def find_case():
    hits = glob.glob(os.path.join(MEDIA, "**", "maybe naster*.3mf"), recursive=True)
    if not hits:
        raise FileNotFoundError("the Joybeam case 3MF is not in media/Joybeam")
    return hits[0]


def load_case(name="joy_case"):
    z = zipfile.ZipFile(find_case())
    xml = z.read("3D/Objects/object_1.model").decode("utf8")
    verts = [(float(a) / 1000, float(b) / 1000, float(c) / 1000)
             for a, b, c in re.findall(r'<vertex x="([-\d.e]+)" y="([-\d.e]+)" z="([-\d.e]+)"', xml)]
    tris = [(int(a), int(b), int(c)) for a, b, c in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', xml)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], tris)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


if __name__ == "__main__":
    import math
    from mathutils import Vector
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    o = load_case()
    print("[case] verts", len(o.data.vertices), "dims", tuple(round(d, 4) for d in o.dimensions))
    m = bpy.data.materials.new("y")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.9, 0.6, 0.05, 1)
    o.data.materials.append(m)
    s = bpy.context.scene
    s.render.engine = "BLENDER_WORKBENCH"
    s.display.shading.light = "STUDIO"
    s.display.shading.show_cavity = True
    s.render.resolution_x, s.render.resolution_y = 800, 600
    cd = bpy.data.cameras.new("c")
    cam = bpy.data.objects.new("c", cd)
    s.collection.objects.link(cam)
    s.camera = cam
    for name, pos in [("px", (0.5, 0, 0)), ("nx", (-0.5, 0, 0)), ("py", (0, 0.5, 0)), ("ny", (0, -0.5, 0)), ("pz", (0, 0, 0.5)), ("nz", (0, 0, -0.5)), ("iso", (0.3, -0.35, 0.25))]:
        cam.location = pos
        cam.rotation_euler = (Vector((0, 0, 0)) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(HERE, "out", "jb", f"case_{name}.png")
        bpy.ops.render.render(write_still=True)
