"""Bake the booth's lighting into textures and export it for the browser.

    blender -b --factory-startup -P blender/bake.py -- [--samples N] [--quick]

Writes public/scene/booth.glb. Everything in it is unlit: the textures already
hold the light, with the same AgX look as the stills, so Three.js just shows
them. Lettering is exported as flat-coloured geometry so it stays sharp.

One mesh per group (see GROUP in booth.py):
    static                 walls, platform, counter, stool        atlas A
    truss                  the rig and its lights                 atlas T
    props, bell, badge_N   what is on the counter and the rail    atlas P
    boxes, todo            the Joybeam boxes, the taped carton    atlas B
    todo_flap_N            the carton's two flaps, which open     atlas L
    floor                  the hall floor near the booth          atlas C
    floor_far              the floor further out                  atlas F
    hall, hallprops        neighbours, cases, signs               atlas D
    booth_screen, joy_screen, badge_face_N   bare rectangles; the page draws on them

Also writes src/scene/anchors.json: where the page's cameras, lights and screens go.
"""
import json
import math
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import booth  # noqa: E402

ROOT = os.path.dirname(HERE)
TEX = os.path.join(HERE, "out", "bake")
GLB = os.path.join(ROOT, "public", "scene", "booth.glb")

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in args
SAMPLES = int(args[args.index("--samples") + 1]) if "--samples" in args else (48 if QUICK else 384)
FULL = {"A": 4096, "T": 1024, "P": 2048, "B": 2048, "L": 512, "C": 2048, "F": 1024, "D": 2048}
SIZE = {k: v // 2 if QUICK else v for k, v in FULL.items()}
ANCHOR_FILE = os.path.join(ROOT, "src", "scene", "anchors.json")


def log(*a):
    print("[bake]", *a, flush=True)


def select(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def prepare():
    booth.build()
    booth.light()
    scene = bpy.context.scene

    # No haze and no sky for the bake: the floor must fall to true black at the patch edge.
    for o in list(scene.objects):
        if o.get("group") == "still":
            bpy.data.objects.remove(o, do_unlink=True)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    floor_mat = bpy.data.materials["floor"]

    def slab(name, x0, y0, x1, y1, group):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [], [(0, 1, 2, 3)])
        me.materials.append(floor_mat)
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        o["group"] = group

    # near floor: sharp shadows; far floor: a ring around it, coarser
    cx, cy, n, f = 0.0, -2.5, 7.0, 24.0
    slab("floor_near", cx - n, cy - n, cx + n, cy + n, "floor")
    slab("floor_far_s", cx - f, cy - f, cx + f, cy - n, "floor_far")
    slab("floor_far_n", cx - f, cy + n, cx + f, cy + f, "floor_far")
    slab("floor_far_w", cx - f, cy - n, cx - n, cy + n, "floor_far")
    slab("floor_far_e", cx + n, cy - n, cx + f, cy + n, "floor_far")

    # Real meshes everywhere: text becomes geometry, modifiers and parents are applied.
    for o in scene.objects:
        if o.type == "FONT":
            o.data.resolution_u = 3
            o["is_text"] = True
    meshes = [o for o in scene.objects if o.type in {"MESH", "FONT", "CURVE"}]
    select(meshes)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.convert(target="MESH")
    for o in [o for o in scene.objects if o.type == "EMPTY"]:
        bpy.data.objects.remove(o, do_unlink=True)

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
        except Exception as e:
            print("gpu setup:", kind, e)
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88


def bake(atlas, objs, gids):
    """Join objs into one mesh, unwrap it into one atlas and bake combined light into it.

    Baking one joined mesh is far faster than baking many small objects. Each face
    remembers its group in the "gid" attribute so the groups can be split apart again.
    Returns (joined object, saved JPEG path).
    """
    scene = bpy.context.scene
    size = SIZE[atlas]
    img = bpy.data.images.new(f"atlas_{atlas}", size, size, float_buffer=True, alpha=False)

    for o in objs:
        attr = o.data.attributes.new("gid", "INT", "FACE")
        attr.data.foreach_set("value", [gids[o["group"]]] * len(o.data.polygons))
    select(objs)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = f"atlas_{atlas}"
    uv = o.data.uv_layers.new(name="bake")
    o.data.uv_layers.active = uv  # the bake target; active_render stays on any artwork UVs
    log(f"atlas {atlas}: joined {len(objs)} objects, {len(o.data.polygons)} faces; unwrapping")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")

    for m in {sl.material for sl in o.material_slots if sl.material}:
        nt = m.node_tree
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        for n in nt.nodes:
            n.select = False
        node.select = True
        nt.nodes.active = node

    select([o])
    log(f"atlas {atlas}: baking at {size}px, {SAMPLES} samples")
    bpy.ops.object.bake(type="COMBINED", margin=6, use_clear=True)
    path = os.path.join(TEX, f"atlas_{atlas}.jpg")
    img.save_render(path, scene=scene)  # applies the AgX view, so it matches the stills
    log(f"atlas {atlas}: saved")
    return o, path


def split(obj, gids):
    """Undo the join: one object per group, named after the group."""
    out = []
    for name, gid in gids.items():
        select([obj])
        bpy.ops.object.mode_set(mode="EDIT")
        bm = bmesh.from_edit_mesh(obj.data)
        layer = bm.faces.layers.int["gid"]
        hit = 0
        for f in bm.faces:
            f.select_set(f[layer] == gid)
            hit += f[layer] == gid
        bm.select_flush_mode()
        bmesh.update_edit_mesh(obj.data)
        if hit == 0 or hit == len(bm.faces):
            bpy.ops.object.mode_set(mode="OBJECT")
            if hit:
                obj["group"] = name
                out.append(obj)
            continue
        before = set(bpy.context.scene.objects)
        bpy.ops.mesh.separate(type="SELECTED")
        bpy.ops.object.mode_set(mode="OBJECT")
        new = (set(bpy.context.scene.objects) - before).pop()
        new["group"] = name
        out.append(new)
    return out


def flat(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = 1.0
    return m


def baked_material(atlas, path):
    m = bpy.data.materials.new(f"baked_{atlas}")
    m.use_nodes = True
    nt = m.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 1.0
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return m


def main():
    os.makedirs(TEX, exist_ok=True)
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    prepare()
    scene = bpy.context.scene

    def group(prefix):
        return [o for o in scene.objects if o.type == "MESH" and str(o.get("group", "")).startswith(prefix)]

    solid = lambda objs: [o for o in objs if not o.get("is_text")]
    exact = lambda name: [o for o in group(name) if o["group"] == name]
    atlases = {
        "A": solid(exact("static")),
        "T": solid(exact("truss")),
        "P": solid(exact("props") + exact("bell") + group("badge_") + [o for o in group("joy_") if o["group"] != "joy_glow"]),
        "B": solid(exact("boxes") + exact("todo")),
        "L": solid(group("todo_flap_")),  # the carton's flaps, apart from it so they cast no shadow into it
        "C": solid(exact("floor")),
        "F": solid(exact("floor_far")),
        "D": solid(exact("hall") + exact("hallprops")),
    }
    inks = {}
    for a, objs in atlases.items():
        gids = {g: i for i, g in enumerate(sorted({o["group"] for o in objs}))}
        joined, path = bake(a, objs, gids)
        # Swap every material for the baked texture.
        for layer in [l for l in joined.data.uv_layers if l.name != "bake"]:
            joined.data.uv_layers.remove(layer)
        joined.data.materials.clear()
        joined.data.materials.append(baked_material(a, path))
        for p in joined.data.polygons:
            p.material_index = 0
        split(joined, gids)
    # Lettering gets a flat colour.
    for o in scene.objects:
        if o.type == "MESH" and o.get("is_text"):
            color = tuple(round(c, 3) for c in o["flat"])
            key = ("glow_" if o.get("glow") else "flat_") + "_".join(str(c) for c in color)
            if key not in inks:
                inks[key] = flat(key, color)
            o.data.materials.clear()
            o.data.materials.append(inks[key])

    # One mesh per group.
    names = sorted({o["group"] for o in scene.objects if o.type == "MESH" and o.get("group") not in (None, "screen_glow", "joy_glow")})
    exported = []
    for g in names:
        objs = [o for o in scene.objects if o.type == "MESH" and o.get("group") == g]
        objs.sort(key=lambda o: bool(o.get("is_text")))
        select(objs)
        if len(objs) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = g
        if g.startswith("badge_"):  # pivot at the hook, so it can swing
            scene.cursor.location = booth.ANCHORS["badges"][int(g[6:])]["peg"]
            bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        if g.startswith("todo_flap_"):  # and the carton's flaps at their hinges
            scene.cursor.location = booth.ANCHORS["todo"]["flaps"][int(g[10:])]["peg"]
            bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        exported.append(o)

    # Bare rectangles with 0-1 UVs; the page draws on them.
    V = booth.Vector

    def canvas(name, an, color):
        c, r, u = V(an["center"]), V(an["right"]) * an["hw"], V(an["up"]) * an["hh"]
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(c - r - u), tuple(c + r - u), tuple(c + r + u), tuple(c - r + u)], [], [(0, 1, 2, 3)])
        layer = me.uv_layers.new()
        for loop, co in zip(layer.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop.uv = co
        me.materials.append(flat(name + "_flat", color))
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        exported.append(o)

    A = booth.ANCHORS
    canvas("booth_screen", A["screen"], (0.02, 0.05, 0.2))
    for i, an in enumerate(A["joys"]):
        canvas(f"joy_screen_{i}", an, (0.05, 0.05, 0.06))
    for i, an in enumerate(A["badges"]):
        canvas(f"badge_face_{i}", an, (0.8, 0.78, 0.72))

    # Positions for the page, in three.js axes: Blender (x, y, z) is three (x, z, -y).
    def three(v):
        return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]

    def conv(x):
        if isinstance(x, dict):
            return {k: (three(v) if k in ("center", "peg", "pos", "target", "right", "up", "cam", "look", "axis") else conv(v)) for k, v in x.items()}
        if isinstance(x, (list, tuple)):
            return [conv(v) if isinstance(v, (dict, list, tuple)) else round(v, 4) for v in x]
        return x

    data = conv({k: v for k, v in A.items()})
    data["shots"] = {k: conv(v) for k, v in booth.CAMS.items()}
    with open(ANCHOR_FILE, "w") as fh:
        json.dump(data, fh, indent=1)
        fh.write("\n")
    log("anchors written")

    select(exported)
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_normals=False, export_cameras=False, export_lights=False, export_extras=False,
        export_image_format="AUTO", export_jpeg_quality=88,
    )
    tris = sum(len(p.vertices) - 2 for o in exported for p in o.data.polygons)
    log("exported", [o.name for o in exported], "triangles:", tris)
    log("glb bytes:", os.path.getsize(GLB))


main()
