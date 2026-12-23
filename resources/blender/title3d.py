"""A book title as real 3D lettering with a transparent background (ADR 113).

blender -b --factory-startup -P title3d.py -- <job.json>
job: {title, font, material, width, height, out}. Writes a PNG of at most width x height, as large as the letters need.
Everything is made here: no textures, no downloads. The line "TITLE3D {...}" tells the app how the title was set.
"""
import json
import math
import sys
from itertools import combinations

import bpy
from mathutils import Vector

job = json.load(open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8"))
WIDE, HIGH = job["width"], job["height"]
kind = job.get("material", "gold")
LINE = 0.9                    # from one line to the next, in letter sizes

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
font = bpy.data.fonts.load(job["font"])


def text(body):
    c = bpy.data.curves.new("title", "FONT")
    c.body, c.font, c.size = body, font, 1.0
    c.align_x, c.align_y = "CENTER", "CENTER"
    c.space_line, c.space_character = LINE, 1.1
    o = bpy.data.objects.new("title", c)
    scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    return o


def breaks(words, most=4):
    """Every way to set the words in one to four lines."""
    for n in range(min(most, len(words))):
        for cut in combinations(range(1, len(words)), n):
            at = [0, *cut, len(words)]
            yield "\n".join(" ".join(words[a:b]) for a, b in zip(at, at[1:]))


# the line breaks that give the largest letters
best = None
words = job["title"].upper().split()[:14]
for body in breaks(words):
    o = text(body)
    size = min(WIDE / max(o.dimensions.x, 0.01), HIGH / max(o.dimensions.y, 0.01))
    if best is None or size > best[0]:
        best = (size, body)
    bpy.data.objects.remove(o)
title = text(best[1])
c = title.data
c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = 0.09, 0.028, 3 if kind != "stone" else 1, 16


bpy.context.view_layer.update()
probe = text("\n".join("H" for _ in best[1].split("\n")))   # where the lines stand, without tails and accents
CAP = probe.dimensions.y - LINE * best[1].count("\n")
MIDDLE = min(v[1] for v in probe.bound_box) + CAP / 2
bpy.data.objects.remove(probe)


# ---- materials
def nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]


def noise(n, scale, detail=8.0, rough=0.6):
    x = n.new("ShaderNodeTexNoise")
    x.inputs["Scale"].default_value, x.inputs["Detail"].default_value, x.inputs["Roughness"].default_value = scale, detail, rough
    where = n.get("where") or n.new("ShaderNodeTexCoord")
    where.name = "where"
    x.id_data.links.new(where.outputs["Object"], x.inputs["Vector"])
    return x


def ramp(n, l, src, stops):
    r = n.new("ShaderNodeValToRGB")
    while len(r.color_ramp.elements) < len(stops):
        r.color_ramp.elements.new(0.5)
    for e, (pos, col) in zip(r.color_ramp.elements, stops):
        e.position, e.color = pos, (*col, 1)
    l.new(src, r.inputs["Fac"])
    return r


def pillow(n, l, tilt=0.30):
    """Leans the top of each line up and its foot down, so that flat faces show sky and ground like rounded metal."""
    where = n.get("where") or n.new("ShaderNodeTexCoord")
    where.name = "where"
    xyz = n.new("ShaderNodeSeparateXYZ")
    l.new(where.outputs["Object"], xyz.inputs["Vector"])

    def calc(op, a, b):
        m = n.new("ShaderNodeMath")
        m.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                l.new(v, m.inputs[i])
        return m.outputs["Value"]
    wave = 2 * math.pi / LINE                                  # a wave, so that a tail or an accent shows no seam
    height = calc("MULTIPLY", calc("COSINE", calc("MULTIPLY", calc("SUBTRACT", xyz.outputs["Y"], MIDDLE), wave), 0), tilt / wave)
    b = n.new("ShaderNodeBump")
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = 1.0, 1.0
    l.new(height, b.inputs["Height"])
    return b.outputs["Normal"]


def bump(n, l, bsdf, src, strength, distance=0.02, shape=True):
    b = n.new("ShaderNodeBump")
    if shape:
        l.new(pillow(n, l), b.inputs["Normal"])
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = strength, distance
    l.new(src, b.inputs["Height"])
    l.new(b.outputs["Normal"], bsdf.inputs["Normal"])


def metal(name, light, dark, rough, wear):
    m, n, l, b = nodes(name)
    b.inputs["Metallic"].default_value = 1.0
    big = noise(n, 3.0)
    l.new(ramp(n, l, big.outputs["Fac"], [(0.35, dark), (0.6, light)]).outputs["Color"], b.inputs["Base Color"])
    l.new(ramp(n, l, noise(n, 9.0).outputs["Fac"], [(0.3, (rough,) * 3), (0.75, (rough + wear,) * 3)]).outputs["Color"], b.inputs["Roughness"])
    bump(n, l, b, noise(n, 14.0).outputs["Fac"], 0.12 + wear * 0.6)
    return m


def stone():
    m, n, l, b = nodes("stone")
    l.new(ramp(n, l, noise(n, 5.0, 12, 0.7).outputs["Fac"], [(0.3, (0.16, 0.15, 0.14)), (0.7, (0.66, 0.63, 0.58))]).outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.92
    bump(n, l, b, noise(n, 11.0, 14, 0.72).outputs["Fac"], 1.0, 0.05)
    return m


def ice():
    m, n, l, b = nodes("ice")
    deep = noise(n, 3.5, 12, 0.65)
    l.new(ramp(n, l, deep.outputs["Fac"], [(0.36, (0.03, 0.20, 0.42)), (0.50, (0.22, 0.58, 0.85)), (0.66, (0.88, 0.97, 1.0))]).outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["IOR"].default_value = 0.08, 1.6
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Subsurface Weight"].default_value, b.inputs["Subsurface Radius"].default_value = 0.35, (0.05, 0.12, 0.2)
    bump(n, l, b, noise(n, 6.0, 12).outputs["Fac"], 0.55, 0.05)
    return m


def ember():
    """Dark iron with light in its cracks."""
    m, n, l, b = nodes("ember")
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 0.7, 0.5
    b.inputs["Base Color"].default_value = (0.035, 0.03, 0.03, 1)
    v = n.new("ShaderNodeTexVoronoi")
    v.feature = "DISTANCE_TO_EDGE"
    v.inputs["Scale"].default_value = 3.6
    warp = noise(n, 4.0)
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["Factor"].default_value = 0.18
    l.new(n["where"].outputs["Object"], mix.inputs["A"])
    l.new(warp.outputs["Color"], mix.inputs["B"])
    l.new(mix.outputs["Result"], v.inputs["Vector"])
    crack = ramp(n, l, v.outputs["Distance"], [(0.0, (1.0, 0.36, 0.05)), (0.02, (0.8, 0.10, 0.004)), (0.075, (0, 0, 0))])
    l.new(crack.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 2.2
    bump(n, l, b, v.outputs["Distance"], 0.6, 0.04)
    return m


MATERIALS = {
    "gold": lambda: metal("gold", (1.0, 0.76, 0.33), (0.95, 0.60, 0.20), 0.14, 0.16),
    "steel": lambda: metal("steel", (0.90, 0.92, 0.95), (0.60, 0.63, 0.68), 0.12, 0.22),
    "bronze": lambda: metal("bronze", (0.90, 0.52, 0.27), (0.24, 0.36, 0.30), 0.24, 0.30),
    "stone": stone, "ice": ice, "ember": ember,
}
title.data.materials.append(MATERIALS[kind]())

# ---- light: a dark room with bright strips, so that metal has something to reflect
w = scene.world or bpy.data.worlds.new("world")
scene.world = w
w.use_nodes = True
wn, wl = w.node_tree.nodes, w.node_tree.links
back = wn["Background"]
coord, sep = wn.new("ShaderNodeTexCoord"), wn.new("ShaderNodeSeparateXYZ")
wl.new(coord.outputs["Generated"], sep.inputs["Vector"])
sky = wn.new("ShaderNodeValToRGB")
for i, (pos, v) in enumerate([(0.0, 0.10), (0.44, 0.03), (0.50, 0.12), (0.54, 1.0), (0.72, 0.45)]):
    e = sky.color_ramp.elements[i] if i < 2 else sky.color_ramp.elements.new(pos)
    e.position, e.color = pos, (v, v, v * 1.06, 1)
half = wn.new("ShaderNodeMath")
half.operation = "MULTIPLY_ADD"
half.inputs[1].default_value = half.inputs[2].default_value = 0.5
wl.new(sep.outputs["Y"], half.inputs[0])
wl.new(half.outputs["Value"], sky.inputs["Fac"])
wl.new(sky.outputs["Color"], back.inputs["Color"])
back.inputs["Strength"].default_value = 1.0

span = max(title.dimensions.x, title.dimensions.y)


def lamp(where, size, power, colour):
    d = bpy.data.lights.new("lamp", "AREA")
    d.shape, d.size, d.size_y, d.energy, d.color = "RECTANGLE", size[0] * span, size[1] * span, power * span * span, colour
    o = bpy.data.objects.new("lamp", d)
    o.location = Vector(where) * span
    o.rotation_euler = (-o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


lamp((-0.5, 0.75, 0.7), (0.9, 0.15), 22, (1.0, 0.93, 0.82))
lamp((0.7, 0.35, 0.5), (0.15, 0.8), 9, (0.75, 0.86, 1.0))
lamp((0.0, -0.8, 0.45), (1.2, 0.1), 5, (1.0, 0.6, 0.35) if kind in ("gold", "bronze", "ember") else (0.5, 0.7, 1.0))

# ---- camera: a long lens slightly from below, so the depth of the letters shows and lines stay straight
cam = bpy.data.cameras.new("cam")
eye = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(eye)
scene.camera = eye
cam.lens, cam.clip_end = 90, 1000
edge = 0.05 * CAP + 0.06
full = (title.dimensions.x + 2 * edge, title.dimensions.y + 2 * edge)
dots = min(WIDE / full[0], HIGH / full[1])
wide, high = round(full[0] * dots), round(full[1] * dots)   # the picture is exactly as large as the title
need = full[0]
cam.sensor_fit = "HORIZONTAL"
dist = need * cam.lens / cam.sensor_width
eye.location = (0, -dist * 0.12, dist)
eye.rotation_euler = (-eye.location).to_track_quat("-Z", "Y").to_euler()

r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = wide, high, 100
r.film_transparent = True
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
r.filepath = job["out"]
r.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 96, True
prefs = bpy.context.preferences.addons["cycles"].preferences
for api in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = api
        prefs.get_devices()
        if any(d.type == api for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == api
            scene.cycles.device = "GPU"
            break
    except TypeError:
        continue
scene.view_settings.view_transform = "Standard"
bpy.ops.render.render(write_still=True)
print("TITLE3D", json.dumps({"lines": best[1].split("\n"), "device": scene.cycles.device, "width": wide, "height": high}))
