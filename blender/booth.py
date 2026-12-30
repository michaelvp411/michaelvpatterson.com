"""The booth, built from code.

One scene, one lighting setup. `wide` is the opening shot from the aisle, `home` is
where the camera stands once the visitor has walked up; the rest are the close-ups
the camera flies to when something is picked.

Run headless:
    blender -b --factory-startup -P blender/booth.py -- [wide home ...] [--samples N] [--scale PCT]

Units are metres. The booth sits at the origin facing -Y on a low platform, under its
own truss. Neighbours to the right (+X), a cross-aisle to the left, the main aisle in
front. The only logo is Joybeam's own, on its packaging. Employer names are plain text.

Every object carries a "group"; bake.py exports one mesh per group. ANCHORS records
where the things the page needs are (screens, badges, lights), so the page never
hard-codes a position.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

GROUP = ["static"]
ANCHORS = {"badges": [], "lights": [], "exits": [], "joys": []}
sys.path.insert(0, HERE)

WARM = (1.0, 0.66, 0.36)
COOL = (0.55, 0.72, 1.0)
PZ = 0.06          # top of the platform
WALL_Y = 1.48      # front face of the slat wall
TRUSS_Z = 3.25     # centre line of the top truss

# Mirrors src/content.ts. Only the stills use these; the page draws the live badge faces.
JOBS = [
    ("CODER", "STAFF SOLUTIONS ENGINEER", "2025-2026"),
    ("DRATA", "PARTNER SOLUTIONS ENGINEER", "2023-2024"),
    ("DEQUE", "SOLUTIONS ENGINEERING MGR", "2022-2023"),
    ("OKTA", "SALES ENGINEER", "2020-2022"),
    ("BANK OF\nAMERICA", "DEVOPS ENGINEER", "2018-2020"),
]
LEDE = "I speak about AI agent\nsecurity, and I make\nJoybeam, a desk\ncompanion that answers\nthe room with memes."


# ---------- helpers ----------

def mat(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0, bump=0.0, bump_scale=200.0, rough_var=0.0,
        mottle=0.0, mottle_scale=3.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if bump or rough_var:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 6.0
        if bump:
            bn = nt.nodes.new("ShaderNodeBump")
            bn.inputs["Strength"].default_value = bump
            bn.inputs["Distance"].default_value = 0.002
            nt.links.new(noise.outputs[0], bn.inputs["Height"])
            nt.links.new(bn.outputs["Normal"], b.inputs["Normal"])
        if rough_var:
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["From Min"].default_value = 0.3
            mr.inputs["From Max"].default_value = 0.7
            mr.inputs["To Min"].default_value = max(0.02, rough - rough_var)
            mr.inputs["To Max"].default_value = rough + rough_var
            nt.links.new(noise.outputs[0], mr.inputs["Value"])
            nt.links.new(mr.outputs[0], b.inputs["Roughness"])
    if mottle:  # large soft patches of lighter and darker colour: wear, stains, pile
        n2 = nt.nodes.new("ShaderNodeTexNoise")
        n2.inputs["Scale"].default_value = mottle_scale
        n2.inputs["Detail"].default_value = 8.0
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.3
        ramp.color_ramp.elements[0].color = (*[c * (1 - mottle) for c in color], 1)
        ramp.color_ramp.elements[1].position = 0.7
        ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + mottle)) for c in color], 1)
        nt.links.new(n2.outputs[0], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    return m


def wood(name, dark, light, rough=0.45):
    """Straight-grained timber, grain along the object's Z. Each object gets its own stretch of grain."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    coord = nt.nodes.new("ShaderNodeTexCoord")
    info = nt.nodes.new("ShaderNodeObjectInfo")
    shift = nt.nodes.new("ShaderNodeVectorMath")
    shift.operation = "SCALE"
    shift.inputs["Scale"].default_value = 40.0
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    for i in range(3):
        nt.links.new(info.outputs["Random"], comb.inputs[i])
    nt.links.new(comb.outputs[0], shift.inputs[0])
    add = nt.nodes.new("ShaderNodeVectorMath")
    nt.links.new(coord.outputs["Object"], add.inputs[0])
    nt.links.new(shift.outputs[0], add.inputs[1])
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (22.0, 22.0, 1.1)
    nt.links.new(add.outputs[0], mapping.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4.0
    noise.inputs["Detail"].default_value = 9.0
    noise.inputs["Distortion"].default_value = 1.2
    nt.links.new(mapping.outputs[0], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.32
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = (*light, 1)
    nt.links.new(noise.outputs[0], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    bn = nt.nodes.new("ShaderNodeBump")
    bn.inputs["Strength"].default_value = 0.25
    bn.inputs["Distance"].default_value = 0.001
    nt.links.new(noise.outputs[0], bn.inputs["Height"])
    nt.links.new(bn.outputs["Normal"], b.inputs["Normal"])
    return m


def tag(o, name):
    o.name = name
    o["group"] = GROUP[0]
    return o


def box(name, size, loc, material, rot=(0, 0, 0), bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = tag(bpy.context.object, name)
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel and min(size) > bevel * 3:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel, 2
    o.data.materials.append(material)
    return o


def cyl(name, radius, depth, loc, material, rot=(0, 0, 0), verts=32, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=verts)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = tag(bpy.context.object, name)
    bpy.ops.object.shade_auto_smooth()
    o.data.materials.append(material)
    return o


def tube(name, a, b, radius, material, verts=8):
    """A round bar from a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=d.length, location=(a + b) / 2, vertices=verts)
    o = tag(bpy.context.object, name)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    bpy.ops.object.shade_auto_smooth()
    o.data.materials.append(material)
    return o


def strap(name, a, b, width, thick, material):
    """A flat strip from a to b, its wide face towards -Y."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cube_add(size=1, location=(a + b) / 2)
    o = tag(bpy.context.object, name)
    o.scale = (width, thick, d.length)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    o.data.materials.append(material)
    return o


def cable(name, points, radius, material):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.resolution_u = 8
    sp = cu.splines.new("NURBS")
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    sp.use_endpoint_u = True
    sp.order_u = 3
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    tag(o, name)
    cu.materials.append(material)
    return o


def text(name, body, size, loc, material, align="CENTER", rot=(math.radians(90), 0, 0), extrude=0.001, flat=None,
         spacing=1.0, bold=0.0, glow=False):
    """flat is the colour the lettering has in the browser, where it is drawn unlit."""
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = tag(bpy.context.object, name)
    o.data.body = body
    o.data.size = size
    o.data.align_x = align
    o.data.space_line = 0.9
    o.data.space_character = spacing
    o.data.extrude = extrude
    o.data.offset = bold
    o.data.materials.append(material)
    o["flat"] = list(flat or (0.02, 0.016, 0.012))
    o["glow"] = bool(glow)
    return o


def imgmat(name, path, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return m


def quad(name, verts, uv, material, parent=None):
    """A textured rectangle. verts run bottom-left, bottom-right, top-right, top-left seen from outside."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [(0, 1, 2, 3)])
    u0, v0, u1, v1 = uv
    layer = me.uv_layers.new()
    for loop, co in zip(layer.data, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
        loop.uv = co
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o["group"] = GROUP[0]
    o.parent = parent
    return o


# Joybeam mailer box, from the packaging dielines in media/: black outside with the logo on
# the lid, the colourful artwork inside. The real box is 25 x 17 x 9 cm (media/Joybeam/jb box
# dimensions.avif), a little bigger all round than the 22 x 14 x 6 cm device. UV rectangles are
# (u0, v0, u1, v1), each cut to the shape of the face it goes on.
BOX_W, BOX_D, BOX_H = 0.25, 0.17, 0.09
UV_LID = (0.2685, 0.5700, 0.7161, 0.8006)
UV_FRONT = (0.2685, 0.4305, 0.7161, 0.5525)
UV_SIDE = (0.3670, 0.1611, 0.6120, 0.2582)
UV_BASE = (0.2685, 0.2420, 0.7161, 0.4726)
UV_LOGO_LID = (0.2778, 0.5489, 0.7236, 0.7750)  # on the black dieline
UV_BLACK = (0.05, 0.05, 0.1, 0.1)  # a plain patch of the black dieline


def mailer(name, loc, rot, mats, lid_open=None):
    """lid_open is None for a closed box, else the lid angle in degrees."""
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    w, d, h = BOX_W / 2, BOX_D / 2, BOX_H
    V = Vector
    walls = [
        ("front", [V((-w, -d, 0)), V((w, -d, 0)), V((w, -d, h)), V((-w, -d, h))], UV_FRONT),
        ("back", [V((w, d, 0)), V((-w, d, 0)), V((-w, d, h)), V((w, d, h))], UV_FRONT),
        ("right", [V((w, -d, 0)), V((w, d, 0)), V((w, d, h)), V((w, -d, h))], UV_SIDE),
        ("left", [V((-w, d, 0)), V((-w, -d, 0)), V((-w, -d, h)), V((-w, d, h))], UV_SIDE),
    ]
    for wall, vs, uv in walls:
        quad(f"{name}_{wall}", vs, UV_BLACK, mats["black"], root)
    top = [V((-w, -d, h)), V((w, -d, h)), V((w, d, h)), V((-w, d, h))]
    if lid_open is None:
        quad(f"{name}_lid", top, UV_LOGO_LID, mats["black"], root)
    else:
        for wall, vs, uv in walls:  # artwork on the inside faces, 2 mm in
            n = (vs[1] - vs[0]).cross(vs[3] - vs[0]).normalized()
            quad(f"{name}_{wall}_in", [vs[1] - n * 0.002, vs[0] - n * 0.002, vs[3] - n * 0.002, vs[2] - n * 0.002],
                 uv, mats["art"], root)
        quad(f"{name}_floor", [v - V((0, 0, h - 0.003)) for v in top], UV_BASE, mats["art"], root)
        a = math.radians(lid_open)
        far = V((0, -math.cos(a), math.sin(a))) * BOX_D
        h0, h1 = V((-w, d, h)), V((w, d, h))
        f0, f1 = h0 + far, h1 + far
        quad(f"{name}_lid", [f0, f1, h1, h0], UV_LOGO_LID, mats["black"], root)
        n = (h1 - h0).cross(f0 - h0).normalized() * 0.002
        quad(f"{name}_lid_in", [h0 + n, h1 + n, f1 + n, f0 + n], UV_LID, mats["art"], root)
    root.location, root.rotation_euler = loc, rot
    return root


CASE = {}


def joybeam_device(index, base, a, material, M):
    """A Joybeam on its base at `base`, its screen facing the aisle, turned `a` radians towards the left.

    The case is a wedge: flat back, the screen on the sloping front, thick end down. In the print file
    the thick end is +Z and the screen is the +Y face, so it is turned over about Y to stand up.
    """
    import case
    if "mesh" not in CASE:
        src = case.load_case("joy_case_src")
        src.data.transform(Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Identity(4))
        src.data.transform(Matrix.Translation((0, 0, 0.068)))
        CASE["mesh"] = src.data
        bpy.data.objects.remove(src)
    rz = math.pi - a  # the screen (+Y in the case) turns to face -Y, then a little to the left
    o = bpy.data.objects.new(f"joy_case_{index}", CASE["mesh"].copy())
    bpy.context.collection.objects.link(o)
    o["group"] = f"joy_{index}"
    o.location, o.rotation_euler = base, (0, 0, rz)
    dec = o.modifiers.new("decimate", "DECIMATE")
    dec.ratio = 0.14
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    # the screen: on the sloping face, 150 x 81 mm
    rot = Matrix.Rotation(rz, 3, "Z")
    slope = 0.3118
    normal = rot @ Vector((0, 1, slope)).normalized()
    up = rot @ Vector((0, -slope, 1)).normalized()
    right = rot @ Vector((-1, 0, 0))
    centre = Vector(base) + rot @ Vector((0, 0.0128, 0.068)) + normal * 0.0008
    ANCHORS["joys"].append(dict(center=tuple(centre), right=tuple(right), up=tuple(up), hw=0.075, hh=0.0405))
    GROUP[0], keep = "joy_glow", GROUP[0]  # lights the bake; the page draws the live screen
    quad(f"joy_face_{index}", [centre - right * 0.075 - up * 0.0405, centre + right * 0.075 - up * 0.0405,
                               centre + right * 0.075 + up * 0.0405, centre - right * 0.075 + up * 0.0405],
         (0, 0, 1, 1), M["joy"])
    GROUP[0] = keep


def aim(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def spot(name, loc, target, watts, color, angle=70, blend=0.6, radius=0.05):
    d = bpy.data.lights.new(name, "SPOT")
    d.energy, d.color = watts, color
    d.spot_size, d.spot_blend, d.shadow_soft_size = math.radians(angle), blend, radius
    o = bpy.data.objects.new(name, d)
    o.location = loc
    bpy.context.collection.objects.link(o)
    aim(o, target)
    return o


def truss(name, a, b, material, side=0.24):
    """A square box truss from a to b: four chords and a zigzag of braces on each face."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    u = axis.cross(Vector((0, 0, 1)))
    if u.length < 0.1:
        u = Vector((1, 0, 0))
    u.normalize()
    v = axis.cross(u).normalized()
    h = side / 2
    corners = [u * h + v * h, u * h - v * h, -u * h - v * h, -u * h + v * h]
    for c in corners:
        tube(name, a + c, b + c, 0.022, material, verts=8)
    n = max(1, round((b - a).length / side))
    step = (b - a) / n
    for f in range(4):
        c0, c1 = corners[f], corners[(f + 1) % 4]
        for i in range(n):
            p, q = a + step * i, a + step * (i + 1)
            if (i + f) % 2:
                tube(name, p + c0, q + c1, 0.009, material, verts=4)
            else:
                tube(name, p + c1, q + c0, 0.009, material, verts=4)
    for end in (a, b):  # end frames
        for f in range(4):
            tube(name, end + corners[f], end + corners[(f + 1) % 4], 0.012, material, verts=4)


def par_can(pos, target, M, on, watts=0.0, color=WARM, angle=40, cone=True):
    """A stage light hanging from the truss. on: whether its lens glows and it casts light."""
    pos, target = Vector(pos), Vector(target)
    d = (target - pos).normalized()
    tube("can_body", pos - d * 0.11, pos + d * 0.11, 0.085, M["blackmetal"], verts=20)
    tube("can_back", pos - d * 0.15, pos - d * 0.11, 0.06, M["blackmetal"], verts=16)
    tube("can_lens", pos + d * 0.108, pos + d * 0.114, 0.076, M["lens_on"] if on else M["lens_off"], verts=20)
    hang = Vector((pos.x, pos.y, TRUSS_Z - 0.12))
    tube("can_stem", pos, hang, 0.012, M["blackmetal"], verts=8)
    box("can_clamp", (0.07, 0.05, 0.06), hang, M["blackmetal"], bevel=0.004)
    if on:
        spot("can_light", pos + d * 0.13, target, watts, color, angle=angle, blend=0.5, radius=0.04)
        if cone:
            ANCHORS["lights"].append(dict(pos=tuple(pos + d * 0.12), target=tuple(target), angle=angle, color=color))


# ---------- scene ----------

def build():
    random.seed(7)
    ANCHORS.clear()
    ANCHORS.update(badges=[], lights=[], exits=[], joys=[])
    CASE.clear()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    M = {
        "floor": mat("floor", (0.05, 0.048, 0.047), rough=0.24, rough_var=0.14, bump=0.12, bump_scale=3.0,
                     mottle=0.35, mottle_scale=0.6),
        "carpet": mat("carpet", (0.05, 0.058, 0.075), rough=1.0, bump=1.0, bump_scale=900, mottle=0.25, mottle_scale=2.0),
        "trim": mat("trim", (0.55, 0.55, 0.57), rough=0.35, metal=1.0),
        "felt": mat("felt", (0.012, 0.012, 0.013), rough=1.0),
        "oak": wood("oak", (0.23, 0.115, 0.045), (0.47, 0.27, 0.12)),
        "walnut": wood("walnut", (0.07, 0.035, 0.018), (0.17, 0.09, 0.045), rough=0.4),
        "ink": mat("ink", (0.03, 0.028, 0.025), rough=0.5),
        "metal": mat("metal", (0.6, 0.6, 0.62), rough=0.3, metal=1.0),
        "blackmetal": mat("blackmetal", (0.025, 0.025, 0.027), rough=0.45, metal=1.0),
        "truss": mat("truss_alu", (0.5, 0.5, 0.52), rough=0.38, metal=1.0),
        "brass": mat("brass", (0.83, 0.6, 0.25), rough=0.22, metal=1.0),
        "stone": mat("stone", (0.035, 0.033, 0.032), rough=0.2, rough_var=0.08, bump_scale=14, mottle=0.5, mottle_scale=9),
        "card": mat("cardboard", (0.42, 0.29, 0.17), rough=0.9, bump=0.5, bump_scale=60, mottle=0.12, mottle_scale=12),
        "tape": mat("tape", (0.62, 0.5, 0.33), rough=0.3),
        "gaffer": mat("gaffer", (0.02, 0.02, 0.02), rough=0.7),
        "hazard": mat("hazard", (0.75, 0.55, 0.03), rough=0.6),
        "paper": mat("paper", (0.88, 0.86, 0.81), rough=0.7),
        "plastic": mat("plastic", (0.03, 0.03, 0.033), rough=0.35),
        "rubber": mat("rubber", (0.015, 0.015, 0.015), rough=0.8),
        "orange": mat("cable_orange", (0.8, 0.22, 0.02), rough=0.5),
        "case": mat("case", (0.03, 0.03, 0.032), rough=0.55, bump=0.4, bump_scale=300),
        "drape": mat("drape", (0.035, 0.035, 0.045), rough=1.0, bump=0.6, bump_scale=6),
        "sheet": mat("sheet", (0.3, 0.3, 0.32), rough=1.0, bump=0.8, bump_scale=9),
        "sign": mat("sign", (0.03, 0.05, 0.11), rough=0.6),
        "screen": mat("screen", (0, 0, 0), rough=0.2, emit=(0.04, 0.10, 0.32), strength=1.6),
        "glyph": mat("glyph", (0, 0, 0), emit=(1.0, 0.95, 0.88), strength=5.0),
        "amber": mat("amber", (0, 0, 0), emit=(1.0, 0.7, 0.25), strength=5.0),
        "joy": mat("joybeam", (0, 0, 0), rough=0.2, emit=(0.75, 0.8, 1.0), strength=2.2),
        "jb_yellow": mat("jb_yellow", (0.9, 0.6, 0.01), rough=0.32),
        "jb_orange": mat("jb_orange", (1.0, 0.22, 0.015), rough=0.32),
        "jb_purple": mat("jb_purple", (0.3, 0.09, 0.75), rough=0.32),
        "letters": mat("letters", (0.9, 0.9, 0.9), emit=(1.0, 0.86, 0.66), strength=7.0),
        "letters_sub": mat("letters_sub", (0.9, 0.9, 0.9), emit=(1.0, 0.62, 0.22), strength=5.0),
        "lightbox": mat("lightbox", (0.9, 0.9, 0.9), emit=(1.0, 0.9, 0.76), strength=0.9),
        "led": mat("led", (0, 0, 0), emit=(1.0, 0.7, 0.36), strength=28.0),
        "lens_on": mat("lens_on", (0, 0, 0), emit=(1.0, 0.8, 0.55), strength=60.0),
        "lens_off": mat("lens_off", (0.02, 0.02, 0.025), rough=0.1),
        "exit": mat("exit", (0, 0, 0), emit=(0.05, 1.0, 0.3), strength=1.6),
        "standby": mat("standby", (0, 0, 0), emit=(1.0, 0.05, 0.03), strength=3.0),
        "hall": mat("hall", (0.04, 0.04, 0.045), rough=0.9),
    }
    lanyards = [mat(f"lanyard{i}", c, rough=0.8) for i, c in enumerate(
        [(0.75, 0.1, 0.08), (0.08, 0.3, 0.7), (0.1, 0.5, 0.25), (0.8, 0.5, 0.05), (0.4, 0.12, 0.55)])]
    ANCHORS["lanyards"] = [(0.75, 0.1, 0.08), (0.08, 0.3, 0.7), (0.1, 0.5, 0.25), (0.8, 0.5, 0.05), (0.4, 0.12, 0.55)]

    # ----- hall shell: only the stills need it -----
    GROUP[0] = "still"
    box("floor", (140, 140, 0.1), (0, 10, -0.05), M["floor"], bevel=0)
    box("far_wall", (140, 0.3, 14), (0, 48, 7), M["hall"], bevel=0)
    box("near_wall", (140, 0.3, 14), (0, -40, 7), M["hall"], bevel=0)
    box("left_wall", (0.3, 140, 14), (-42, 10, 7), M["hall"], bevel=0)
    box("right_wall", (0.3, 140, 14), (42, 10, 7), M["hall"], bevel=0)

    # ----- platform -----
    GROUP[0] = "static"
    box("platform", (4.6, 3.5, PZ), (0, 0, PZ / 2), M["carpet"], bevel=0.006)
    box("plat_trim_f", (4.62, 0.02, PZ + 0.004), (0, -1.76, PZ / 2), M["trim"], bevel=0.003)
    box("plat_trim_l", (0.02, 3.5, PZ + 0.004), (-2.31, 0, PZ / 2), M["trim"], bevel=0.003)
    box("plat_trim_r", (0.02, 3.5, PZ + 0.004), (2.31, 0, PZ / 2), M["trim"], bevel=0.003)

    # ----- back wall: oak slats on black felt, in an aluminium frame -----
    WZ0, WZ1 = PZ, 2.72
    box("wall_felt", (4.3, 0.03, WZ1 - WZ0), (0, 1.515, (WZ0 + WZ1) / 2), M["felt"], bevel=0)
    pitch = 0.043
    n = int(4.3 / pitch)
    for i in range(n):
        x = -2.15 + pitch * (i + 0.5)
        box("slat", (0.028, 0.02, WZ1 - WZ0 - 0.04), (x, 1.49, (WZ0 + WZ1) / 2), M["oak"], bevel=0)
    box("wall_cap", (4.36, 0.07, 0.035), (0, 1.5, WZ1 + 0.0175), M["blackmetal"], bevel=0.004)
    box("wall_base", (4.36, 0.07, 0.05), (0, 1.5, WZ0 + 0.025), M["blackmetal"], bevel=0.004)
    for x in (-2.165, 2.165):
        box("wall_post", (0.035, 0.07, WZ1 - WZ0), (x, 1.5, (WZ0 + WZ1) / 2), M["blackmetal"], bevel=0.004)

    # the name, in lit letters standing off the wall
    text("name", "MICHAEL V PATTERSON", 0.21, (-0.45, WALL_Y - 0.035, 2.2), M["letters"], extrude=0.012,
         flat=(1.0, 0.9, 0.74), spacing=1.04, glow=True)
    text("sub", "SALES ENGINEER  +  BUILDER", 0.078, (-0.45, WALL_Y - 0.025, 2.03), M["letters_sub"], extrude=0.006,
         flat=(1.0, 0.66, 0.26), spacing=1.25, glow=True)

    # ----- right return wall: a light box that says what he does -----
    box("return_felt", (0.05, 1.5, WZ1 - WZ0), (2.175, 0.75, (WZ0 + WZ1) / 2), M["felt"], bevel=0)
    box("return_post", (0.05, 0.05, WZ1 - WZ0), (2.175, -0.02, (WZ0 + WZ1) / 2), M["blackmetal"], bevel=0.004)
    box("return_cap", (0.07, 1.56, 0.035), (2.175, 0.75, WZ1 + 0.0175), M["blackmetal"], bevel=0.004)
    box("lightbox_frame", (0.07, 1.22, 2.3), (2.135, 0.74, 1.4), M["blackmetal"], bevel=0.006)
    box("lightbox_face", (0.01, 1.16, 2.24), (2.098, 0.74, 1.4), M["lightbox"], bevel=0)
    text("lede", LEDE, 0.108, (2.09, 1.27, 1.78), M["ink"], align="LEFT",
         rot=(math.radians(90), 0, math.radians(-90)), extrude=0.001, bold=0.0009, spacing=1.04)
    box("lede_rule", (0.004, 0.4, 0.014), (2.09, 1.07, 1.04), M["ink"], bevel=0)

    # ----- the screen: a big monitor on the slats -----
    SX, SZ, SW, SH = 0.92, 1.38, 1.46, 0.82
    box("screen_body", (SW + 0.03, 0.045, SH + 0.03), (SX, WALL_Y - 0.05, SZ), M["plastic"], bevel=0.008)
    box("screen_mount", (0.5, 0.03, 0.4), (SX, WALL_Y - 0.015, SZ), M["blackmetal"], bevel=0.004)
    box("screen_chin", (0.1, 0.01, 0.012), (SX, WALL_Y - 0.074, SZ - SH / 2 - 0.006), M["metal"], bevel=0)
    cable("screen_cable", [(SX + 0.2, WALL_Y - 0.03, SZ - 0.4), (SX + 0.22, WALL_Y - 0.02, 0.9), (SX + 0.18, WALL_Y - 0.03, 0.4),
                           (SX + 0.25, WALL_Y - 0.04, PZ + 0.02), (SX + 0.6, WALL_Y - 0.1, PZ + 0.012)], 0.006, M["rubber"])
    ANCHORS["screen"] = dict(center=(SX, WALL_Y - 0.0745, SZ), right=(1, 0, 0), up=(0, 0, 1), hw=SW / 2, hh=SH / 2)
    GROUP[0] = "screen_glow"
    box("screen", (SW, 0.004, SH), (SX, WALL_Y - 0.0735, SZ), M["screen"], bevel=0)
    tx, ty = SX - SW / 2 + 0.11, WALL_Y - 0.078
    text("screen_kicker", "AI ENGINEER WORLD'S FAIR", 0.042, (tx, ty, SZ + 0.25), M["amber"], align="LEFT")
    for i, line in enumerate(["THE LETHAL TRIFECTA", "IS ALREADY ON", "YOUR LAPTOPS"]):
        text("screen_text", line, 0.098, (tx, ty, SZ + 0.09 - i * 0.13), M["glyph"], align="LEFT")
    box("screen_bar", (0.58, 0.004, 0.014), (tx + 0.29, ty, SZ - 0.3), M["amber"], bevel=0)

    # ----- badge rail: one hook and one badge per past job -----
    GROUP[0] = "static"
    RX, RZ, RY = -1.12, 1.76, WALL_Y - 0.05
    box("rail", (1.26, 0.012, 0.035), (RX, RY, RZ), M["blackmetal"], bevel=0.003)
    for dx in (-0.55, 0.55):
        tube("rail_standoff", (RX + dx, WALL_Y, RZ), (RX + dx, RY, RZ), 0.009, M["blackmetal"])
    BW, BH = 0.155, 0.215
    for i, (employer, title, years) in enumerate(JOBS):
        x = RX + (i - 2) * 0.235
        drop = 0.3 + random.uniform(0.0, 0.14)
        hook = Vector((x, RY - 0.03, RZ - 0.01))
        GROUP[0] = "static"
        tube("hook", (x, RY, RZ - 0.01), hook, 0.004, M["metal"], verts=8)
        tube("hook_tip", hook, hook + Vector((0, 0, 0.02)), 0.004, M["metal"], verts=8)
        GROUP[0] = f"badge_{i}"
        clip_z = RZ - 0.01 - drop
        by = RY - 0.034
        strap("lanyard", (x - 0.022, by, hook.z + 0.004), (x - 0.004, by, clip_z + 0.01), 0.014, 0.0025, lanyards[i])
        strap("lanyard", (x + 0.022, by + 0.003, hook.z + 0.004), (x + 0.004, by + 0.003, clip_z + 0.01), 0.014, 0.0025, lanyards[i])
        box("lanyard_top", (0.05, 0.004, 0.012), (x, by, hook.z + 0.008), lanyards[i], bevel=0)
        box("badge_clip", (0.022, 0.008, 0.032), (x, by, clip_z), M["metal"], bevel=0.002)
        cz = clip_z - 0.012 - BH / 2
        box("badge_sleeve", (BW + 0.012, 0.003, BH + 0.02), (x, by + 0.002, cz + 0.004), M["plastic"], bevel=0.001)
        box("badge_card", (BW, 0.003, BH), (x, by, cz), M["paper"], bevel=0.001)
        ANCHORS["badges"].append(dict(peg=(x, by, hook.z), center=(x, by - 0.0022, cz), right=(1, 0, 0), up=(0, 0, 1),
                                      hw=BW / 2, hh=BH / 2))
        GROUP[0] = "still"
        fy = by - 0.0025
        box("badge_stripe", (BW, 0.002, 0.04), (x, fy + 0.0005, cz + BH / 2 - 0.02), lanyards[i], bevel=0)
        two = "\n" in employer
        text("badge_name", employer, 0.02 if two else 0.027, (x, fy, cz + (0.035 if two else 0.02)), M["ink"])
        text("badge_title", title, 0.0072, (x, fy, cz - 0.03), M["ink"])
        text("badge_years", years, 0.011, (x, fy, cz - 0.06), M["ink"])

    # ----- truss: the booth's own rig, with the lights nobody switched off -----
    GROUP[0] = "truss"
    TX, TYF, TYB = 2.36, -1.62, 1.86
    for x in (-TX, TX):
        for y in (TYF, TYB):
            truss("truss_leg", (x, y, 0.02), (x, y, TRUSS_Z - 0.12), M["truss"])
            box("truss_foot", (0.42, 0.42, 0.02), (x, y, 0.01), M["truss"], bevel=0.004)
    truss("truss_front", (-TX, TYF, TRUSS_Z), (TX, TYF, TRUSS_Z), M["truss"])
    truss("truss_back", (-TX, TYB, TRUSS_Z), (TX, TYB, TRUSS_Z), M["truss"])
    truss("truss_left", (-TX, TYF + 0.12, TRUSS_Z), (-TX, TYB - 0.12, TRUSS_Z), M["truss"])
    truss("truss_right", (TX, TYF + 0.12, TRUSS_Z), (TX, TYB - 0.12, TRUSS_Z), M["truss"])
    LZ = TRUSS_Z - 0.3
    par_can((-1.5, TYF, LZ), (-1.12, WALL_Y, 1.5), M, True, 520, WARM, 36)        # badges
    par_can((-0.35, TYF, LZ), (-0.3, WALL_Y, 2.0), M, False)
    par_can((0.55, TYF, LZ), (0.6, WALL_Y, 0.9), M, True, 380, WARM, 50)          # wall and screen surround
    par_can((1.55, TYF, LZ), (1.1, -0.95, 1.0), M, True, 300, WARM, 42)           # counter
    par_can((-TX, -0.5, LZ), (-0.85, -0.75, 0.2), M, True, 420, WARM, 40)         # boxes
    par_can((-TX, 0.7, LZ), (-1.0, 0.6, 0.0), M, False)
    par_can((TX, -0.7, LZ), (0.2, -0.6, 0.3), M, True, 140, COOL, 46, cone=False)  # cool rim from the right
    cable("truss_cable", [(-1.5, TYF + 0.1, TRUSS_Z - 0.1), (-1.9, TYF + 0.12, TRUSS_Z - 0.16), (-2.3, TYF + 0.1, TRUSS_Z - 0.1),
                          (-TX - 0.1, TYF + 0.05, 2.6), (-TX - 0.12, TYF + 0.02, 1.2), (-TX - 0.13, TYF, 0.05)], 0.008, M["rubber"])

    # ----- counter, front right: oak slats, stone top, a strip of light under the lip -----
    GROUP[0] = "static"
    CX, CY, CW, CD, CH = 1.12, -0.98, 1.6, 0.56, 1.02
    box("counter_core", (CW, CD, CH - 0.04), (CX, CY, PZ + (CH - 0.04) / 2), M["felt"], bevel=0.004)
    for i in range(int(CW / pitch)):
        x = CX - CW / 2 + pitch * (i + 0.5)
        box("counter_slat", (0.028, 0.018, CH - 0.14), (x, CY - CD / 2 - 0.008, PZ + 0.1 + (CH - 0.14) / 2), M["oak"], bevel=0)
    for i in range(int(CD / pitch)):
        y = CY - CD / 2 + pitch * (i + 0.5)
        box("counter_slat_side", (0.018, 0.028, CH - 0.14), (CX - CW / 2 - 0.008, y, PZ + 0.1 + (CH - 0.14) / 2), M["oak"], bevel=0)
    box("counter_kick", (CW - 0.04, CD - 0.04, 0.1), (CX, CY + 0.01, PZ + 0.05), M["blackmetal"], bevel=0)
    top_z = PZ + CH
    box("counter_top", (CW + 0.1, CD + 0.1, 0.04), (CX, CY, top_z - 0.02), M["stone"], bevel=0.006)
    box("counter_led", (CW, 0.008, 0.008), (CX, CY - CD / 2 - 0.03, top_z - 0.046), M["led"], bevel=0)
    box("counter_led_side", (0.008, CD, 0.008), (CX - CW / 2 - 0.03, CY, top_z - 0.046), M["led"], bevel=0)
    ANCHORS["counter"] = dict(center=(CX, CY, top_z))

    GROUP[0] = "props"
    # Joybeam devices: the real case, from the print file. One on the counter, two among the boxes.
    joybeam_device(0, (0.62, -1.0, top_z), 0.4, M["jb_yellow"], M)
    cable("joy_cable", [(0.66, -0.94, top_z + 0.03), (0.7, -0.8, top_z + 0.008),
                        (0.82, -0.7, top_z + 0.006), (0.87, -0.64, top_z - 0.2)], 0.004, M["rubber"])
    joybeam_device(1, (-1.3, -0.25, PZ + 0.001 + 5 * (BOX_H + 0.001)), 0.25, M["jb_orange"], M)
    PURPLE_AT = (-0.02, -0.62)  # on its own three boxes, built with the others below
    joybeam_device(2, (*PURPLE_AT, PZ + 0.001 + 3 * (BOX_H + 0.001)), 0.2, M["jb_purple"], M)

    GROUP[0] = "props"
    # tent card
    tcx = 1.05
    box("tent", (0.26, 0.003, 0.15), (tcx, -0.86, top_z + 0.07), M["paper"], rot=(math.radians(-18), 0, 0.1), bevel=0)
    box("tent_back", (0.26, 0.003, 0.15), (tcx + 0.005, -0.80, top_z + 0.07), M["paper"], rot=(math.radians(18), 0, 0.1), bevel=0)
    text("tent_text", "BACK IN\n5 MINUTES", 0.034, (tcx, -0.8592, top_z + 0.0823), M["ink"], rot=(math.radians(72), 0, 0.1))
    # a holder of business cards: the way to get in touch
    kx, ky, kr = 1.12, -1.13, -0.12
    box("card_stand_base", (0.115, 0.07, 0.008), (kx, ky, top_z + 0.004), M["blackmetal"], rot=(0, 0, kr), bevel=0.002)
    box("card_stand_back", (0.115, 0.006, 0.05), (kx - 0.003, ky + 0.028, top_z + 0.03), M["blackmetal"], rot=(math.radians(-14), 0, kr), bevel=0.002)
    box("card_stand_lip", (0.115, 0.005, 0.014), (kx + 0.003, ky - 0.03, top_z + 0.012), M["blackmetal"], rot=(0, 0, kr), bevel=0.001)
    for i in range(7):
        box("card", (0.092, 0.0009, 0.056), (kx + random.uniform(-0.002, 0.002), ky + 0.02 - i * 0.0045, top_z + 0.037 - i * 0.0003),
            M["paper"], rot=(math.radians(-14), 0, kr + random.uniform(-0.02, 0.02)), bevel=0)
    text("card_name", "MICHAEL PATTERSON", 0.0068, (kx + 0.001, ky - 0.0088, top_z + 0.044), M["ink"],
         rot=(math.radians(76), 0, kr))
    text("card_mail", "mike@mikevp.xyz", 0.0055, (kx + 0.001, ky - 0.0062, top_z + 0.0335), M["ink"],
         rot=(math.radians(76), 0, kr))
    ANCHORS["cards"] = dict(center=(kx, ky, top_z + 0.035))
    # paper cup, long cold
    cyl("cup", 0.034, 0.1, (1.74, -0.84, top_z + 0.05), M["paper"], r2=0.042)
    cyl("cup_lid", 0.044, 0.012, (1.74, -0.84, top_z + 0.106), M["plastic"])
    cyl("cup_sleeve", 0.039, 0.045, (1.74, -0.84, top_z + 0.052), M["card"], r2=0.042)
    # a pen, a closed laptop and a roll of gaffer tape
    tube("pen", (0.78, -1.17, top_z + 0.006), (0.92, -1.2, top_z + 0.006), 0.005, M["ink"], verts=10)
    box("laptop", (0.33, 0.23, 0.016), (1.52, -0.86, top_z + 0.008), M["metal"], rot=(0, 0, 0.2), bevel=0.005)
    cyl("gaffer_roll", 0.055, 0.05, (0.72, -0.8, top_z + 0.025), M["gaffer"])
    cyl("gaffer_core", 0.037, 0.052, (0.72, -0.8, top_z + 0.025), M["card"])

    GROUP[0] = "bell"
    # a service bell, for the attention of nobody
    bx, by_ = 1.47, -1.14
    cyl("bell_base", 0.05, 0.012, (bx, by_, top_z + 0.006), M["blackmetal"])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, location=(bx, by_, top_z + 0.012), segments=32, ring_count=16)
    dome = tag(bpy.context.object, "bell_dome")
    dome.scale = (1, 1, 0.72)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_auto_smooth()
    dome.data.materials.append(M["brass"])
    cyl("bell_button", 0.008, 0.02, (bx, by_, top_z + 0.052), M["brass"])
    ANCHORS["bell"] = dict(center=(bx, by_, top_z + 0.03))

    GROUP[0] = "static"
    # stool behind the counter
    sx, sy = 1.25, -0.3
    cyl("stool_seat", 0.17, 0.04, (sx, sy, PZ + 0.74), M["walnut"])
    for k in range(4):
        ang = math.pi / 4 + k * math.pi / 2
        tube("stool_leg", (sx + math.cos(ang) * 0.11, sy + math.sin(ang) * 0.11, PZ + 0.72),
             (sx + math.cos(ang) * 0.2, sy + math.sin(ang) * 0.2, PZ), 0.012, M["blackmetal"])
    bpy.ops.mesh.primitive_torus_add(major_radius=0.165, minor_radius=0.008, location=(sx, sy, PZ + 0.28))
    ring = tag(bpy.context.object, "stool_ring")
    bpy.ops.object.shade_auto_smooth()
    ring.data.materials.append(M["blackmetal"])

    # an extension lead across the platform, taped down
    cable("lead", [(1.9, 1.38, PZ + 0.008), (1.6, 0.9, PZ + 0.008), (1.75, 0.3, PZ + 0.008), (1.45, -0.2, PZ + 0.008),
                   (1.6, -0.62, PZ + 0.008), (1.5, -0.7, PZ + 0.008)], 0.007, M["orange"])
    for (x, y, r) in [(1.67, 0.6, 0.3), (1.6, 0.05, -0.5)]:
        box("lead_tape", (0.16, 0.05, 0.0165), (x, y, PZ + 0.008), M["gaffer"], rot=(0, 0, r), bevel=0.002)
    box("power_strip", (0.3, 0.055, 0.04), (1.85, 1.3, PZ + 0.02), M["paper"], rot=(0, 0, 0.3), bevel=0.006)

    # ----- Joybeam boxes, front left: a stack, one propped up to show its lid, one open -----
    GROUP[0] = "boxes"
    media = os.path.join(HERE, "..", "media")
    jb = {"art": imgmat("joybeam_box_art", os.path.join(media, "15bf66013356b65f44ca9ce3856956d5.jpg"), rough=0.45),
          "black": imgmat("joybeam_box_black", os.path.join(media, "1ab359bca03828aa964c6d0157e4a11b.jpg"), rough=0.5)}
    fz = PZ + 0.001
    step = BOX_H + 0.001

    def stack(tag_, x, y, turns, open_top=None):
        for i, rz in enumerate(turns):
            last = i == len(turns) - 1
            mailer(f"jb_{tag_}{i}", (x, y, fz + i * step), (0, 0, rz), jb, lid_open=open_top if last else None)

    stack("a", -1.3, -0.25, (0.12, -0.2, 0.33, 0.05, -0.25))  # the orange device stands on this one
    stack("a2", -0.98, -0.2, (-0.1, 0.22, -0.3))
    stack("b", -0.7, -0.5, (-0.4, -0.15, -0.3), open_top=96)
    stack("c", *PURPLE_AT, (0.3, 0.12, -0.2))  # and the purple one on this
    # one leant against another to show its lid
    lean, prz, px, py = math.radians(66), -0.5, -1.18, -0.92
    d = BOX_D / 2
    mailer("jb_propped", (px, py, fz + d * math.sin(lean)), (lean, 0, prz), jb)
    off = d - d * math.cos(lean) + BOX_H / math.tan(lean)
    mailer("jb_prop", (px - math.sin(prz) * off, py + math.cos(prz) * off, fz), (0, 0, prz), jb)
    mailer("jb_open", (-0.42, -1.14, fz), (0, 0, 0.35), jb, lid_open=108)
    mailer("jb_loose", (-0.78, -0.98, fz), (0, 0, -0.9), jb)
    yl = -BOX_H * math.sin(lean)  # the middle of the propped box's lid: where the marker and the click go
    ANCHORS["boxes"] = dict(center=(px - yl * math.sin(prz), py + yl * math.cos(prz),
                                    fz + d * math.sin(lean) + BOX_H * math.cos(lean)))

    # a shipping carton they came in, flaps open, more inside
    def carton(name, loc, size, rz, material, open_=True):
        w, d, h = size
        root_rot = (0, 0, rz)
        o = box(name, size, (loc[0], loc[1], loc[2] + h / 2), material, rot=root_rot, bevel=0.003)
        c, s = math.cos(rz), math.sin(rz)
        if open_:
            for sign, ang in ((-1, 0.5), (1, -0.7)):
                fx, fy = loc[0] + c * sign * (w / 2 + w / 4 * math.cos(ang)), loc[1] + s * sign * (w / 2 + w / 4 * math.cos(ang))
                box(name + "_flap", (w / 2, d, 0.004), (fx, fy, loc[2] + h + abs(math.sin(ang)) * w / 4 * (1 if ang > 0 else -1)),
                    material, rot=(0, -sign * ang, rz), bevel=0)
        else:
            box(name + "_tape", (w + 0.002, 0.05, h + 0.002), (loc[0], loc[1], loc[2] + h / 2), M["tape"], rot=root_rot, bevel=0)
        return o

    carton("jb_carton", (-1.75, 0.45, fz), (0.5, 0.46, 0.34), 0.25, M["card"])
    for sign, tip in ((-1, 0.0), (1, 0.1)):  # the top layer, just proud of the rim
        mailer("jb_in_carton", (-1.75 + sign * 0.126, 0.45 + sign * 0.032, fz + 0.265), (tip, 0, 0.25 + math.pi / 2), jb)

    # ----- the other venture: a taped carton. The page opens its flaps; there is a note inside. -----
    GROUP[0] = "todo"
    qx, qy, qr = -1.72, -0.62, -0.35
    qw, qd, qh, qt = 0.44, 0.36, 0.32, 0.005  # qt: the thickness of the card
    c, s = math.cos(qr), math.sin(qr)
    at = lambda x, y, z=0.0: (qx + c * x - s * y, qy + s * x + c * y, fz + z)  # carton coordinates to the scene's
    R = (0, 0, qr)
    box("todo_floor", (qw, qd, qt), at(0, 0, qt / 2), M["card"], rot=R, bevel=0)
    for sg in (-1, 1):
        box("todo_wall", (qw, qt, qh), at(0, sg * (qd - qt) / 2, qh / 2), M["card"], rot=R, bevel=0)
        box("todo_wall", (qt, qd - 2 * qt, qh), at(sg * (qw - qt) / 2, 0, qh / 2), M["card"], rot=R, bevel=0)
        box("todo_tape", (0.001, 0.05, 0.09), at(sg * (qw / 2 + 0.0005), 0, qh - 0.045), M["tape"], rot=R, bevel=0)
    fill_z = qh - 0.11  # packing up to here, the note lying on it
    box("todo_fill", (qw - 2 * qt, qd - 2 * qt, 0.01), at(0, 0, fill_z), M["card"], rot=R, bevel=0)
    tilt, nrz = math.radians(14), qr + 0.1
    nrot = Matrix.Rotation(nrz, 3, "Z") @ Matrix.Rotation(tilt, 3, "X")
    nc = Vector(at(0.01, 0, fill_z + 0.03))
    box("todo_note", (0.24, 0.15, 0.001), tuple(nc), M["paper"], rot=(tilt, 0, nrz), bevel=0)
    on = lambda u, v: tuple(nc + nrot @ Vector((u, v, 0.0012)))
    text("todo_note_a", "shhhh", 0.05, on(0, 0.008), M["ink"], rot=(tilt, 0, nrz))
    text("todo_note_b", "top secret", 0.03, on(0, -0.042), M["ink"], rot=(tilt, 0, nrz))
    # the label, on the face towards the aisle
    fx, fy = qx + s * 0.181, qy - c * 0.181
    box("todo_label", (0.26, 0.002, 0.15), (fx, fy, fz + 0.17), M["paper"], rot=(0, 0, qr), bevel=0)
    lx, ly = fx + s * 0.0015, fy - c * 0.0015
    text("todo_text", "TRADING BOT", 0.03, (lx, ly, fz + 0.19), M["ink"], rot=(math.radians(90), 0, qr))
    text("todo_text2", "CONTENTS: TO DO", 0.016, (lx, ly, fz + 0.15), M["ink"], rot=(math.radians(90), 0, qr))
    text("todo_text3", "THIS WAY UP", 0.011, (lx, ly, fz + 0.118), M["ink"], rot=(math.radians(90), 0, qr))
    # Two top flaps, each its own mesh so the page can swing it on its hinge. They are baked shut but let
    # light through, so the inside is lit as it is when they are open.
    flaps = []
    for i, (sg, swing) in enumerate(((-1, 122), (1, 104))):
        GROUP[0] = f"todo_flap_{i}"
        parts = [box("todo_flap", (qw, qd / 2 - 0.001, qt), at(0, sg * qd / 4, qh + qt / 2), M["card"], rot=R, bevel=0),
                 box("todo_flap_tape", (qw + 0.002, 0.025, 0.001), at(0, sg * 0.0125, qh + qt + 0.0005), M["tape"], rot=R, bevel=0)]
        for o in parts:
            o.visible_shadow = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
        flaps.append(dict(peg=at(0, sg * qd / 2, qh), axis=(c, s, 0.0), open=-sg * math.radians(swing)))
    ANCHORS["todo"] = dict(center=(qx, qy, fz + 0.2), note=dict(center=tuple(nc)), flaps=flaps)

    # ----- on the hall floor around the booth -----
    GROUP[0] = "hallprops"
    # flight cases the booth came in
    def flight_case(loc, size, rz):
        w, d, h = size
        box("case", size, (loc[0], loc[1], loc[2] + h / 2 + 0.08), M["case"], rot=(0, 0, rz), bevel=0.006)
        c, s = math.cos(rz), math.sin(rz)
        for dz in (0.08 + 0.012, 0.08 + h - 0.012, 0.08 + h * 0.55):
            box("case_band", (w + 0.012, d + 0.012, 0.024), (loc[0], loc[1], loc[2] + dz), M["trim"], rot=(0, 0, rz), bevel=0.003)
        for sx_ in (-1, 1):
            for sy_ in (-1, 1):
                px, py = sx_ * (w / 2 - 0.07), sy_ * (d / 2 - 0.07)
                cyl("case_wheel", 0.04, 0.03, (loc[0] + c * px - s * py, loc[1] + s * px + c * py, loc[2] + 0.04), M["rubber"],
                    rot=(math.radians(90), 0, rz), verts=16)
                box("case_edge", (0.03, 0.03, h), (loc[0] + c * sx_ * w / 2 - s * sy_ * d / 2, loc[1] + s * sx_ * w / 2 + c * sy_ * d / 2,
                                                    loc[2] + 0.08 + h / 2), M["trim"], rot=(0, 0, rz), bevel=0.004)
        for k in (-0.25, 0.25):
            box("case_latch", (0.07, 0.012, 0.09), (loc[0] + c * k * w + s * (d / 2 + 0.006), loc[1] + s * k * w - c * (d / 2 + 0.006),
                                                    loc[2] + 0.08 + h * 0.55), M["metal"], rot=(0, 0, rz), bevel=0.003)

    flight_case((-3.25, 1.0, 0), (1.1, 0.6, 0.62), 0.12)
    flight_case((-3.35, 0.15, 0), (0.6, 0.6, 0.9), -0.2)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.03, location=(-3.2, 1.0, 0.735))
    coil = tag(bpy.context.object, "coil")
    bpy.ops.object.shade_auto_smooth()
    coil.data.materials.append(M["orange"])
    # a step ladder left by the neighbour's wall
    lx0, ly0 = 3.15, -0.9
    for sy_ in (-0.22, 0.22):
        tube("ladder_rail", (lx0 - 0.35, ly0 + sy_, 0), (lx0, ly0 + sy_ * 0.8, 1.7), 0.02, M["truss"], verts=8)
        tube("ladder_back", (lx0 + 0.45, ly0 + sy_, 0), (lx0, ly0 + sy_ * 0.8, 1.7), 0.016, M["truss"], verts=8)
    for k in range(1, 6):
        f = k / 6
        box("ladder_step", (0.1, 0.44 - f * 0.08, 0.02), (lx0 - 0.35 + 0.35 * f, ly0, 1.7 * f), M["truss"], bevel=0.003)
    box("ladder_top", (0.14, 0.4, 0.03), (lx0, ly0, 1.71), M["hazard"], bevel=0.004)

    GROUP[0] = "floor"
    # tape on the concrete marking the plot
    for (x, y, w, d) in [(-2.5, -1.95, 0.5, 0.05), (-2.725, -1.725, 0.05, 0.5), (2.5, -1.95, 0.5, 0.05), (2.725, -1.725, 0.05, 0.5)]:
        box("plot_tape", (w, d, 0.0015), (x, y, 0.00075), M["hazard"], bevel=0)
    text("plot_no", "B-411", 0.2, (0.0, -2.35, 0.001), M["hazard"], rot=(0, 0, 0), extrude=0.0002, flat=(0.16, 0.115, 0.012))

    # ----- the dark hall: neighbours under dust sheets -----
    GROUP[0] = "hall"

    def neighbour(x, y, facing):
        """A 3 m pipe-and-drape plot centred on x, its back drape at y, open towards -facing."""
        box("n_drape", (3.0, 0.04, 2.4), (x, y, 1.2), M["drape"], bevel=0)
        for px in (-1.5, 1.5):
            cyl("n_post", 0.02, 2.45, (x + px, y, 1.225), M["metal"], verts=8)
            box("n_side", (0.03, 2.2, 0.95), (x + px, y - facing * 1.1, 0.475), M["drape"], bevel=0)
        tube("n_rail", (x - 1.5, y, 2.44), (x + 1.5, y, 2.44), 0.02, M["metal"])
        ty = y - facing * 1.5
        kind = random.random()
        box("n_table", (1.8, 0.75, 0.76), (x + random.uniform(-0.4, 0.4), ty, 0.38),
            M["sheet"] if kind < 0.65 else M["drape"], rot=(0, 0, random.uniform(-0.06, 0.06)), bevel=0.04)
        if random.random() < 0.6:
            bx_ = x + random.choice((-1, 1)) * 0.95
            box("n_banner", (0.85, 0.03, 2.0), (bx_, y - facing * 0.35, 1.0), M["sheet"], rot=(0, 0, random.uniform(-0.2, 0.2)), bevel=0)
            box("n_banner_foot", (0.9, 0.2, 0.05), (bx_, y - facing * 0.35, 0.025), M["metal"], bevel=0.004)
        if random.random() < 0.5:
            for k in range(4):  # a stack of chairs
                box("n_chair", (0.45, 0.45, 0.04), (x + 1.0, ty + facing * 0.9, 0.45 + k * 0.07), M["drape"], bevel=0.01)
            for lx_ in (-0.2, 0.2):
                for ly_ in (-0.2, 0.2):
                    tube("n_chair_leg", (x + 1.0 + lx_, ty + facing * 0.9 + ly_, 0), (x + 1.0 + lx_, ty + facing * 0.9 + ly_, 0.45), 0.012, M["metal"], verts=6)

    for k in range(0, 5):       # our row, to the right
        neighbour(4.1 + 3.1 * k, 1.6, 1)
    for k in range(0, 5):       # across the aisle, facing us
        neighbour(4.3 + 3.1 * k, -8.4, -1)
    for k in range(0, 4):       # beyond the cross-aisle on the left, both rows
        neighbour(-11.2 - 3.1 * k, 1.6, 1)
        neighbour(-11.2 - 3.1 * k, -8.4, -1)
    for k in range(-4, 6):      # the row behind ours, seen over the wall
        neighbour(0.9 + 3.1 * k, 8.6, 1)

    # hanging aisle signs
    for x, y, label in [(7.5, -3.3, "200"), (16.5, -3.3, "300")]:
        box("aisle_sign", (1.5, 0.04, 0.6), (x, y, 4.6), M["sign"], bevel=0)
        text("aisle_no", label, 0.34, (x, y - 0.025, 4.47), M["hall"], flat=(0.035, 0.04, 0.05))
        for dx in (-0.6, 0.6):
            tube("aisle_wire", (x + dx, y, 4.9), (x + dx, y, 9.0), 0.004, M["blackmetal"], verts=4)
    # exits, far off
    for (x, y, rz) in [(-24, 14.0, 0), (20, 14.0, 0), (-30.0, -6, math.radians(90)), (9, 14.0, 0)]:
        box("exit_sign", (0.9, 0.06, 0.32), (x, y, 3.0), M["exit"], rot=(0, 0, rz), bevel=0)
        ANCHORS["exits"].append(dict(center=(x, y, 3.0)))
    # one standby light on a neighbour's kit
    box("standby", (0.012, 0.012, 0.012), (4.6, 0.2, 0.9), M["standby"], bevel=0)
    box("standby_kit", (0.5, 0.4, 0.9), (4.6, 0.45, 0.45), M["case"], bevel=0.01)

    # thin haze so light has something to fall through (stills only)
    GROUP[0] = "still"
    hz = box("haze", (80, 86, 13.5), (0, 4, 6.9), M["hall"], bevel=0)
    v = bpy.data.materials.new("haze")
    v.use_nodes = True
    nt = v.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.006
    vol.inputs["Anisotropy"].default_value = 0.4
    nt.links.new(vol.outputs["Volume"], nt.nodes["Material Output"].inputs["Volume"])
    hz.data.materials.clear()
    hz.data.materials.append(v)
    GROUP[0] = "static"


def light():
    # One house light nobody switched off, high over the aisle. The booth's own lights are built with its truss.
    spot("house_key", (-1.6, -5.2, 7.5), (0.0, -0.3, 0.6), 3000, WARM, angle=36, blend=0.5, radius=0.15)
    ANCHORS["lights"].append(dict(pos=(-1.6, -5.2, 7.5), target=(0.0, -0.3, 0.6), angle=36, color=WARM, house=True))
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.45, 0.6, 1.0, 1)
    bg.inputs["Strength"].default_value = 0.003


CAMS = {
    # The opening shot, from the cross-aisle: the booth alone in the dark.
    "wide": dict(cam=(-2.29, -9.48, 1.62), look=(0.0, 0.2, 1.75), lens=30),
    # Where the walk ends: everything on the booth can be read.
    "home": dict(cam=(-2.02, -4.38, 1.58), look=(0.05, 0.2, 1.25), lens=27),
    # Close-ups the camera flies to.
    "screen": dict(cam=(0.78, -0.6, 1.42), look=(0.92, 1.4, 1.38), lens=25),
    "badges": dict(cam=(-1.0, -0.25, 1.55), look=(-1.12, 1.43, 1.5), lens=30),
    "boxes": dict(cam=(-1.55, -2.25, 0.95), look=(-0.98, -0.6, 0.22), lens=30),
    "counter": dict(cam=(0.5, -2.35, 1.5), look=(1.1, -1.0, 1.12), lens=32),
}


def render(name, samples, scale):
    c = CAMS[name]
    scene = bpy.context.scene
    for o in [o for o in scene.objects if o.type == "CAMERA"]:
        bpy.data.objects.remove(o, do_unlink=True)
    cd = bpy.data.cameras.new("cam")
    cd.lens = c["lens"]
    cd.clip_start = 0.05
    cam = bpy.data.objects.new("cam", cd)
    cam.location = c["cam"]
    scene.collection.objects.link(cam)
    aim(cam, c["look"])
    scene.camera = cam

    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
        except Exception as e:  # no GPU: Cycles stays on CPU
            print("gpu setup:", kind, e)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.volume_bounces = 1
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.render.resolution_percentage = scale
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(OUT, f"still_{name}.png")
    bpy.ops.render.render(write_still=True)
    print("wrote", scene.render.filepath)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    samples, scale, names = 256, 100, []
    it = iter(args)
    for a in it:
        if a == "--samples":
            samples = int(next(it))
        elif a == "--scale":
            scale = int(next(it))
        else:
            names.append(a)
    os.makedirs(OUT, exist_ok=True)
    build()
    light()
    for name in names or ["wide", "home"]:
        render(name, samples, scale)


if __name__ == "__main__":
    main()
