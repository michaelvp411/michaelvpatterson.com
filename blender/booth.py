"""The booth, built from code.

One scene, one lighting setup, two cameras: `wide` is the opening shot from
the aisle, `close` is where the camera lands after it zooms in.

Run headless:
    blender -b --factory-startup -P blender/booth.py -- [wide close] [--samples N] [--scale PCT]

Units are metres. The booth sits at the origin facing -Y. It is a corner
booth: neighbours to the right (+X), an open cross-aisle to the left that
and darkness beyond it. The only logo is Joybeam's own, on its packaging.
Employer names are plain text.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
random.seed(7)

# Every object is tagged with the group it belongs to; bake.py exports one mesh per group.
GROUP = ["static"]

WARM = (1.0, 0.62, 0.30)
COOL = (0.55, 0.72, 1.0)

# Mirrors src/content.ts. Phase 3 will read the data file instead.
JOBS = [
    ("CODER", "STAFF SOLUTIONS ENGINEER", "2025-2026"),
    ("DRATA", "PARTNER SOLUTIONS ENGINEER", "2023-2024"),
    ("DEQUE", "SOLUTIONS ENGINEERING MGR", "2022-2023"),
    ("OKTA", "SALES ENGINEER", "2020-2022"),
    ("BANK OF\nAMERICA", "DEVOPS ENGINEER", "2018-2020"),
]


# ---------- helpers ----------

def mat(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0, bump=0.0, bump_scale=200.0, rough_var=0.0):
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
    return m


def box(name, size, loc, material, rot=(0, 0, 0), bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o["group"] = GROUP[0]
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel and min(size) > bevel * 3:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel, 2
    o.data.materials.append(material)
    return o


def cyl(name, radius, depth, loc, material, rot=(0, 0, 0), verts=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object
    o.name = name
    o["group"] = GROUP[0]
    bpy.ops.object.shade_auto_smooth()
    o.data.materials.append(material)
    return o


def text(name, body, size, loc, material, align="CENTER", rot=(math.radians(90), 0, 0), extrude=0.001):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o["group"] = GROUP[0]
    o.data.body = body
    o.data.size = size
    o.data.align_x = align
    o.data.space_line = 0.9
    o.data.extrude = extrude
    o.data.materials.append(material)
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


def quad(name, verts, uv, material, parent):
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
# the lid, the colourful artwork inside. UV rectangles are (u0, v0, u1, v1).
BOX_W, BOX_D, BOX_H = 0.42, 0.42, 0.13
UV_LID = (0.2685, 0.5525, 0.7161, 0.8891)
UV_FRONT = (0.2685, 0.4490, 0.7161, 0.5525)
UV_SIDE = (0.2797, 0.1611, 0.6993, 0.2582)
UV_BASE = (0.2685, 0.2201, 0.7161, 0.4945)
UV_LOGO_LID = (0.2778, 0.4971, 0.7236, 0.8267)  # on the black dieline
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


# ---------- scene ----------

def build():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    M = {
        "floor": mat("floor", (0.04, 0.04, 0.045), rough=0.3, rough_var=0.12, bump=0.15, bump_scale=3.0),
        "carpet": mat("carpet", (0.03, 0.055, 0.08), rough=1.0, bump=1.0, bump_scale=900),
        "wall": mat("wall", (0.78, 0.74, 0.66), rough=0.9, bump=0.5, bump_scale=700),
        "ink": mat("ink", (0.03, 0.028, 0.025), rough=0.5),
        "metal": mat("metal", (0.6, 0.6, 0.62), rough=0.28, metal=1.0),
        "blackmetal": mat("blackmetal", (0.02, 0.02, 0.02), rough=0.4, metal=1.0),
        "laminate": mat("laminate", (0.82, 0.80, 0.75), rough=0.3, rough_var=0.05, bump_scale=8),
        "top": mat("top", (0.05, 0.045, 0.04), rough=0.22, rough_var=0.06, bump_scale=10),
        "card": mat("cardboard", (0.42, 0.29, 0.17), rough=0.9, bump=0.6, bump_scale=60),
        "card_in": mat("cardboard_inside", (0.2, 0.14, 0.085), rough=0.95),
        "tape": mat("tape", (0.62, 0.5, 0.33), rough=0.35),
        "paper": mat("paper", (0.9, 0.88, 0.83), rough=0.7),
        "shirt": mat("shirt", (0.08, 0.08, 0.09), rough=1.0, bump=0.8, bump_scale=500),
        "drape": mat("drape", (0.05, 0.05, 0.06), rough=1.0),
        "sheet": mat("sheet", (0.25, 0.25, 0.27), rough=1.0, bump=0.6, bump_scale=12),
        "curtain": mat("curtain", (0.32, 0.03, 0.04), rough=1.0, bump=1.0, bump_scale=4),
        "stage": mat("stage", (0.035, 0.03, 0.03), rough=0.45),
        "sign": mat("sign", (0.03, 0.05, 0.11), rough=0.6),
        "signtext": mat("signtext", (0.7, 0.7, 0.7), rough=0.6),
        "screen": mat("screen", (0, 0, 0), rough=0.2, emit=(0.04, 0.10, 0.32), strength=1.6),
        "glyph": mat("glyph", (0, 0, 0), emit=(1.0, 0.95, 0.88), strength=5.0),
        "amber": mat("amber", (0, 0, 0), emit=(1.0, 0.7, 0.25), strength=5.0),
        "joy": mat("joybeam", (0, 0, 0), rough=0.2, emit=(1.0, 0.72, 0.18), strength=4.0),
        "exit": mat("exit", (0, 0, 0), emit=(0.1, 1.0, 0.35), strength=10.0),
        "hall": mat("hall", (0.04, 0.04, 0.045), rough=0.9),
    }
    lanyards = [mat(f"lanyard{i}", c, rough=0.8) for i, c in enumerate(
        [(0.75, 0.1, 0.08), (0.08, 0.3, 0.7), (0.1, 0.5, 0.25), (0.8, 0.5, 0.05), (0.4, 0.12, 0.55)])]

    GROUP[0] = "hall"
    # hall shell (no ceiling: a faint sky stands in for house lights on standby)
    box("floor", (140, 140, 0.1), (0, 10, -0.05), M["floor"], bevel=0)
    box("far_wall", (140, 0.3, 14), (0, 48, 7), M["hall"], bevel=0)
    box("left_wall", (0.3, 140, 14), (-42, 10, 7), M["hall"], bevel=0)
    box("right_wall", (0.3, 140, 14), (42, 10, 7), M["hall"], bevel=0)
    for x in (-30, -16, 14, 30):
        box("exit_sign", (0.8, 0.05, 0.28), (x, 47.8, 3.2), M["exit"], bevel=0)

    GROUP[0] = "static"
    # ----- the booth -----
    box("carpet", (3, 3, 0.03), (0, 0, 0.015), M["carpet"], bevel=0.008)
    for i in (-1, 0, 1):
        box("back_panel", (0.975, 0.04, 2.44), (i * 1.0, 1.5, 1.25), M["wall"], bevel=0.002)
    for x in (-1.5, -0.5, 0.5, 1.5):
        box("upright", (0.03, 0.05, 2.5), (x, 1.5, 1.25), M["metal"], bevel=0.003)
    box("top_rail", (3.03, 0.05, 0.03), (0, 1.5, 2.5), M["metal"], bevel=0.003)
    box("base_rail", (3.03, 0.05, 0.03), (0, 1.5, 0.045), M["metal"], bevel=0.003)
    box("side_panel", (0.04, 0.975, 2.44), (1.5, 0.99, 1.25), M["wall"], bevel=0.002)
    box("side_upright", (0.05, 0.03, 2.5), (1.5, 0.49, 1.25), M["metal"], bevel=0.003)
    box("side_rail", (0.05, 1.0, 0.03), (1.5, 0.99, 2.5), M["metal"], bevel=0.003)
    text("name", "MICHAEL PATTERSON", 0.2, (-0.25, 1.466, 2.12), M["ink"], extrude=0.004)
    text("sub", "SALES ENGINEER  +  BUILDER", 0.075, (-0.25, 1.468, 1.97), M["ink"], extrude=0.002)

    # screen on the back wall, right of centre, showing the talk
    box("screen_body", (1.3, 0.05, 0.78), (0.72, 1.45, 1.35), M["ink"], bevel=0.008)
    GROUP[0] = "screen_glow"
    box("screen", (1.22, 0.01, 0.70), (0.72, 1.422, 1.35), M["screen"], bevel=0)
    text("screen_kicker", "AI ENGINEER WORLD'S FAIR", 0.036, (0.21, 1.414, 1.58), M["amber"], align="LEFT")
    for i, line in enumerate(["THE LETHAL TRIFECTA", "IS ALREADY ON", "YOUR LAPTOPS"]):
        text("screen_text", line, 0.085, (0.21, 1.414, 1.44 - i * 0.115), M["glyph"], align="LEFT")
    box("screen_bar", (0.5, 0.004, 0.012), (0.46, 1.414, 1.09), M["amber"], bevel=0)
    GROUP[0] = "static"

    # badge rail, left of centre: one peg and one badge per past job
    box("rail", (0.9, 0.02, 0.03), (-0.85, 1.47, 1.76), M["metal"], bevel=0.003)
    for i, (employer, title, years) in enumerate(JOBS):
        x = -0.85 + (i - 2) * 0.19
        drop = 0.26 + random.uniform(0.0, 0.16)
        z = 1.76 - drop - 0.085
        GROUP[0] = "static"
        cyl("peg", 0.007, 0.07, (x, 1.44, 1.76), M["metal"], rot=(math.radians(90), 0, 0))
        GROUP[0] = f"badge_{i}"
        for dx in (-0.012, 0.012):  # the lanyard is a loop: two straps
            box("lanyard", (0.012, 0.003, drop), (x + dx, 1.425 + dx * 0.2, 1.76 - drop / 2), lanyards[i], bevel=0)
        box("badge_clip", (0.03, 0.006, 0.02), (x, 1.422, 1.76 - drop), M["metal"], bevel=0.002)
        box("badge", (0.13, 0.004, 0.17), (x, 1.42, z), M["paper"], bevel=0.0015)
        box("badge_stripe", (0.13, 0.005, 0.03), (x, 1.4195, z + 0.07), lanyards[i], bevel=0)
        two = "\n" in employer
        text("badge_name", employer, 0.017 if two else 0.022, (x, 1.4165, z + (0.03 if two else 0.012)), M["ink"])
        text("badge_title", title, 0.0062, (x, 1.4165, z - 0.03), M["ink"])
        text("badge_years", years, 0.0085, (x, 1.4165, z - 0.055), M["ink"])

    GROUP[0] = "static"
    # counter, front right
    box("counter", (1.3, 0.5, 0.92), (0.75, -0.95, 0.54), M["laminate"], bevel=0.006)
    box("counter_kick", (1.26, 0.46, 0.08), (0.75, -0.95, 0.07), M["ink"], bevel=0)
    box("counter_top", (1.38, 0.58, 0.035), (0.75, -0.95, 1.0175), M["top"], bevel=0.006)
    top = 1.035
    # Joybeam: the small display that reacts to the room
    box("joy_body", (0.17, 0.12, 0.17), (0.42, -0.98, top + 0.085), M["ink"], rot=(0, 0, -0.45), bevel=0.02)
    jx, jy = 0.42 - math.sin(0.45) * 0.061, -0.98 - math.cos(0.45) * 0.061
    GROUP[0] = "joy_glow"  # lights the bake; the page draws the live face
    box("joy_face", (0.135, 0.002, 0.135), (jx, jy, top + 0.085), M["joy"], rot=(0, 0, -0.45), bevel=0)
    text("joy_text", "ha.", 0.06, (jx - math.sin(0.45) * 0.002, jy - math.cos(0.45) * 0.002, top + 0.065), M["ink"],
         rot=(math.radians(90), 0, -0.45))
    GROUP[0] = "static"
    # tent card
    box("tent", (0.26, 0.003, 0.15), (0.98, -1.05, top + 0.07), M["paper"], rot=(math.radians(-18), 0, 0.12), bevel=0)
    box("tent_back", (0.26, 0.003, 0.15), (0.985, -0.99, top + 0.07), M["paper"], rot=(math.radians(18), 0, 0.12), bevel=0)
    text("tent_text", "BACK IN\n5 MINUTES", 0.034, (0.98, -1.0492, top + 0.0823), M["ink"],
         rot=(math.radians(72), 0, 0.12))
    # paper cup, long cold
    cyl("cup", 0.038, 0.1, (1.28, -0.85, top + 0.05), M["paper"])
    cyl("cup_lid", 0.041, 0.012, (1.28, -0.85, top + 0.105), M["ink"])
    # stool behind it
    cyl("stool_seat", 0.17, 0.04, (0.85, -0.25, 0.74), M["top"])
    cyl("stool_leg", 0.02, 0.74, (0.85, -0.25, 0.37), M["metal"])
    cyl("stool_ring", 0.13, 0.012, (0.85, -0.25, 0.3), M["metal"])
    cyl("stool_base", 0.2, 0.02, (0.85, -0.25, 0.04), M["metal"])

    GROUP[0] = "boxes"
    # leftover Joybeam boxes, front left: a stack, one propped up to show its lid, one open
    media = os.path.join(HERE, "..", "media")
    jb = {"art": imgmat("joybeam_box_art", os.path.join(media, "15bf66013356b65f44ca9ce3856956d5.jpg"), rough=0.45),
          "black": imgmat("joybeam_box_black", os.path.join(media, "1ab359bca03828aa964c6d0157e4a11b.jpg"), rough=0.5)}
    fz = 0.031
    for i, rz in enumerate((0.12, -0.2, 0.33, 0.05, -0.28)):
        mailer(f"jb_stack{i}", (-1.08 + 0.012 * (i % 3), -0.2, fz + i * (BOX_H + 0.001)), (0, 0, rz), jb)
    mailer("jb_stack_b0", (-0.55, -0.38, fz), (0, 0, -0.4), jb)
    mailer("jb_stack_b1", (-0.55, -0.38, fz + BOX_H + 0.001), (0, 0, -0.15), jb, lid_open=96)
    lean = math.radians(66)
    mailer("jb_propped", (-1.0, -0.86, fz + BOX_D / 2 * math.sin(lean)), (lean, 0, -0.5), jb)
    mailer("jb_open", (-0.28, -1.08, fz), (0, 0, 0.35), jb, lid_open=108)

    GROUP[0] = "static"
    # arm lamps reaching out from the top rail (the light sources are added in light())
    for x in (-0.8, 0.8):
        cyl("arm", 0.01, 0.72, (x, 1.17, 2.63), M["blackmetal"], rot=(math.radians(68), 0, 0))
        cyl("lamp_head", 0.045, 0.1, (x, 0.83, 2.75), M["blackmetal"], rot=(math.radians(-50), 0, 0))

    GROUP[0] = "hall"
    # ----- the dark hall -----
    def neighbour(x, y, facing):
        box("n_wall", (3, 0.05, 2.5), (x, y, 1.25), M["drape"], bevel=0)
        for px in (-1.5, 1.5):
            cyl("n_post", 0.02, 2.5, (x + px, y, 1.25), M["metal"], verts=12)
        box("n_rail", (3, 0.03, 0.03), (x, y, 2.5), M["metal"], bevel=0)
        ty = y - facing * 1.1
        covered = random.random() < 0.6
        box("n_table", (1.8, 0.7, 0.75), (x + random.uniform(-0.4, 0.4), ty, 0.375),
            M["sheet"] if covered else M["drape"], rot=(0, 0, random.uniform(-0.05, 0.05)), bevel=0.03)
        if random.random() < 0.5:
            box("n_banner", (0.85, 0.03, 2.0), (x + random.choice((-1, 1)) * 0.9, y - facing * 0.3, 1.0),
                M["sheet"], rot=(0, 0, random.uniform(-0.2, 0.2)), bevel=0)
    for k in range(1, 10):
        neighbour(3.1 * k, 1.5, 1)
    for k in range(-9, 10):
        if not -4 < 3.1 * k + 1.5 < 1:  # a cross-aisle beside the booth
            neighbour(3.1 * k + 1.5, 9.5, 1)
        neighbour(3.1 * k + 1.5, -11.0, -1)
    for k in range(-9, 0):
        if 3.1 * k < -4:
            neighbour(3.1 * k, 1.5, 1)

    # hanging aisle signs
    for x, y, label in [(7.0, -4.5, "200"), (16.0, -4.5, "300"), (7.0, 5.5, "600"), (-16.0, -4.5, "100")]:
        box("aisle_sign", (1.5, 0.04, 0.6), (x, y, 5.2), M["sign"], bevel=0)
        text("aisle_no", label, 0.34, (x, y - 0.025, 5.07), M["signtext"])
        for dx in (-0.6, 0.6):
            cyl("aisle_wire", 0.004, 8, (x + dx, y, 9.5), M["blackmetal"], verts=6)

    # thin haze so light has something to fall through
    hz = box("haze", (138, 138, 13.5), (0, 10, 6.9), M["hall"], bevel=0)
    v = bpy.data.materials.new("haze")
    v.use_nodes = True
    nt = v.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.005
    vol.inputs["Anisotropy"].default_value = 0.4
    nt.links.new(vol.outputs["Volume"], nt.nodes["Material Output"].inputs["Volume"])
    hz.data.materials.clear()
    hz.data.materials.append(v)


def light():
    # one truss light nobody switched off, plus the booth's own arm lamps washing the wall
    spot("truss_key", (-2.2, -4.8, 6.5), (0.0, 0.2, 0.8), 5200, WARM, angle=34, blend=0.45, radius=0.12)
    for x in (-0.8, 0.8):
        spot("arm_lamp", (x, 0.80, 2.70), (x, 1.5, 1.35), 120, WARM, angle=115, blend=0.8)
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.45, 0.6, 1.0, 1)
    bg.inputs["Strength"].default_value = 0.004


CAMS = {
    # The opening shot: the booth alone in the dark, right of centre. Page text sits on the left.
    "wide": dict(cam=(-5.6, -8.8, 1.55), look=(-1.5, 1.5, 1.75), lens=27, fstop=None),
    # Where the zoom lands: everything on the booth is readable.
    "close": dict(cam=(-2.9, -4.6, 1.55), look=(0.1, 0.5, 1.2), lens=30, fstop=8.0),
    # Inspection only: the Joybeam boxes up close.
    "detail": dict(cam=(-1.6, -3.0, 1.0), look=(-0.55, -0.7, 0.3), lens=45, fstop=None),
}


def render(name, samples, scale):
    c = CAMS[name]
    scene = bpy.context.scene
    for o in [o for o in scene.objects if o.type == "CAMERA"]:
        bpy.data.objects.remove(o, do_unlink=True)
    cd = bpy.data.cameras.new("cam")
    cd.lens = c["lens"]
    cam = bpy.data.objects.new("cam", cd)
    cam.location = c["cam"]
    scene.collection.objects.link(cam)
    aim(cam, c["look"])
    if c["fstop"]:
        cd.dof.use_dof = True
        cd.dof.focus_distance = (Vector(c["look"]) - cam.location).length
        cd.dof.aperture_fstop = c["fstop"]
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
    for name in names or ["wide", "close"]:
        render(name, samples, scale)


if __name__ == "__main__":
    main()
