"""Bake the booth's lighting into textures and export it for the browser.

    blender -b --factory-startup -P blender/bake.py -- [--samples N] [--quick]

Writes public/scene/booth.glb. Everything in it is unlit: the textures already
hold the light, with the same AgX look as the stills, so Three.js just shows
them. Lettering is exported as flat-coloured geometry so it stays sharp.

One mesh per group (see GROUP in booth.py):
    static     the booth, counter and props         atlas A
    badge_N    one badge per past job                atlas A
    boxes      the Joybeam boxes                     atlas B
    floor      a patch of hall floor under the pool  atlas C
    booth_screen, joy_screen   plain rectangles; the page draws on them
"""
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
SIZE = {"A": 2048 if QUICK else 4096, "B": 1024 if QUICK else 2048, "C": 1024 if QUICK else 2048}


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
        if o.name.startswith("haze") or o.name == "floor":
            bpy.data.objects.remove(o, do_unlink=True)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    booth.GROUP[0] = "floor"
    floor_mat = bpy.data.materials["floor"]
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -2, 0))
    patch = bpy.context.object
    patch.name = "floor_patch"
    patch.scale = (30, 30, 1)
    bpy.ops.object.transform_apply(scale=True)
    patch.data.materials.append(floor_mat)
    patch["group"] = "floor"

    # Real meshes everywhere: text becomes geometry, modifiers and parents are applied.
    for o in scene.objects:
        if o.type == "FONT":
            o.data.resolution_u = 3
            o["is_text"] = True
    meshes = [o for o in scene.objects if o.type in {"MESH", "FONT"}]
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
    atlases = {
        "A": solid(group("static") + group("badge_")),
        "B": solid(group("boxes")),
        "C": solid(group("floor")),
    }
    ink = flat("ink_flat", (0.02, 0.016, 0.012))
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
            o.data.materials.clear()
            o.data.materials.append(ink)

    # One mesh per group.
    names = sorted({o["group"] for o in scene.objects if o.type == "MESH" and o.get("group") not in (None, "hall", "screen_glow", "joy_glow")})
    exported = []
    for g in names:
        objs = [o for o in scene.objects if o.type == "MESH" and o.get("group") == g]
        objs.sort(key=lambda o: bool(o.get("is_text")))
        select(objs)
        if len(objs) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = g
        if g.startswith("badge_"):  # pivot at the peg, so it can swing
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
            top = max((o.matrix_world @ v.co).z for v in o.data.vertices)
            scene.cursor.location = (o.location.x, o.location.y, top)
            bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        exported.append(o)

    # The screen is a bare rectangle with 0-1 UVs; the page draws on it.
    x0, x1, z0, z1, y = 0.72 - 0.61, 0.72 + 0.61, 1.35 - 0.35, 1.35 + 0.35, 1.416
    me = bpy.data.meshes.new("booth_screen")
    me.from_pydata([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [], [(0, 1, 2, 3)])
    layer = me.uv_layers.new()
    for loop, co in zip(layer.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = co
    me.materials.append(flat("screen_flat", (0.02, 0.05, 0.2)))
    screen = bpy.data.objects.new("booth_screen", me)
    scene.collection.objects.link(screen)
    exported.append(screen)

    # Same for the face of the Joybeam display on the counter (position from booth.py).
    a, hw = 0.45, 0.0675
    cx, cy, cz = 0.42 - math.sin(a) * 0.064, -0.98 - math.cos(a) * 0.064, 1.035 + 0.085
    rx, ry = math.cos(a) * hw, -math.sin(a) * hw  # the face's "right", seen from in front
    me = bpy.data.meshes.new("joy_screen")
    me.from_pydata([(cx - rx, cy - ry, cz - hw), (cx + rx, cy + ry, cz - hw),
                    (cx + rx, cy + ry, cz + hw), (cx - rx, cy - ry, cz + hw)], [], [(0, 1, 2, 3)])
    layer = me.uv_layers.new()
    for loop, co in zip(layer.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = co
    me.materials.append(flat("joy_flat", (1.0, 0.5, 0.05)))
    joy = bpy.data.objects.new("joy_screen", me)
    scene.collection.objects.link(joy)
    exported.append(joy)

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
