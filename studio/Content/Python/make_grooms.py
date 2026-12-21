"""Grow an Inkwright Studio body groom (fur, feathers) on one character's body and save it as Alembic for Unreal.

Studio runs this with Blender (4.2 or later), headless, for each character (`groom_parts.grow`):

    blender -b --factory-startup --python make_grooms.py -- <body.fbx> <out.abc> <id> [<cut cm>]

<body.fbx> is the character's MetaHuman body as Studio saved it; the strands are made in the body's own space, so
they sit on that body exactly. Strands rooted below <cut cm> (where a lower body or goat legs take over) are left out.
This file is a Blender script: Unreal never imports it.
"""
import math
import random
import sys

import bpy
from mathutils import Vector

# Where each groom grows: bone names whose skin weights count (a name matches any bone that starts with it), and
# bone names whose weight takes away (palms, soles, ...). Density is in strands per square centimetre.
GROOMS = {
    'full-fur': {
        'grow': [''],  # everywhere
        'skip': ['pinky', 'ring', 'middle', 'index', 'thumb', 'ball', 'bigtoe', 'indextoe', 'middletoe', 'ringtoe',
                 'littletoe'],
        'density': 16.0, 'length': (0.015, 0.026), 'lift': 0.3, 'points': 5, 'seed': 1,
    },
    'feathers': {
        'grow': ['upperarm', 'lowerarm', 'clavicle', 'spine_04', 'wrist'],
        'skip': ['clavicle_pec', 'spine_04_latissimus'],
        'density': 9.0, 'length': (0.012, 0.024), 'lift': 0.12, 'points': 5, 'seed': 2,
    },
}
DOWN = Vector((0, 0, -1))


def body_mesh():
    """The finest body mesh in the file (LOD0), with its transform applied (metres, Z up)."""
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Cube']
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    return obj


def weights(obj, grow, skip):
    """Per-vertex weight in 0..1: summed skin weights of the grow bones, less those of the skip bones."""
    groups = {g.index: g.name for g in obj.vertex_groups}

    def match(name, prefixes):
        return any(name.startswith(p) for p in prefixes)
    out = []
    for v in obj.data.vertices:
        w = 0.0
        for g in v.groups:
            name = groups.get(g.group, '')
            if match(name, skip):
                w -= g.weight
            elif match(name, grow):
                w += g.weight
        out.append(max(0.0, min(1.0, w)))
    return out


def strands(obj, spec):
    """Strand roots spread over the faces by area and weight; each strand rises from the skin and lies down."""
    rnd = random.Random(spec['seed'])
    mw = obj.matrix_world
    me = obj.data
    me.calc_loop_triangles()
    w = weights(obj, spec['grow'], spec['skip'])
    nrm = mw.to_3x3().inverted().transposed()
    tris = []
    for t in me.loop_triangles:
        a, b, c = (mw @ me.vertices[i].co for i in t.vertices)
        tw = sum(w[i] for i in t.vertices) / 3
        if tw <= 0.02:
            continue
        area_cm2 = (b - a).cross(c - a).length / 2 * 1e4
        tris.append((t, a, b, c, tw * area_cm2))
    curves = []
    for t, a, b, c, aw in tris:
        n = aw * spec['density']
        count = int(n) + (1 if rnd.random() < n - int(n) else 0)
        normals = [(nrm @ me.vertices[i].normal).normalized() for i in t.vertices]
        for _ in range(count):
            u, v = rnd.random(), rnd.random()
            if u + v > 1:
                u, v = 1 - u, 1 - v
            root = a + (b - a) * u + (c - a) * v
            normal = (normals[0] * (1 - u - v) + normals[1] * u + normals[2] * v).normalized()
            length = rnd.uniform(*spec['length'])
            lay = (DOWN - normal * DOWN.dot(normal))  # down along the skin
            lay = lay.normalized() if lay.length > 1e-4 else normal.orthogonal().normalized()
            jitter = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.25
            pts = []
            for k in range(spec['points']):
                s = k / (spec['points'] - 1)
                rise = spec['lift'] * (1 - s * 0.6)
                d = (normal * rise + (lay + jitter) * (1 - rise)).normalized()
                pts.append(root + normal * 0.0005 + d * length * s)
            curves.append(pts)
    return curves


def write(name, curves, path, points):
    """A hair-curves object holding the strands, exported alone to `path` in centimetres."""
    data = bpy.data.hair_curves.new(name)
    data.add_curves([points] * len(curves))
    flat = [c for pts in curves for p in pts for c in p]
    data.position_data.foreach_set('vector', flat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    for o in bpy.context.scene.objects:
        o.select_set(o == obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.wm.alembic_export(filepath=path, selected=True, global_scale=100.0, export_hair=True,
                              export_particles=False, start=1, end=1)
    print('wrote', name, len(curves), 'strands')


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    body, out, gid = args[0], args[1], args[2]
    cut = float(args[3]) / 100 if len(args) > 3 else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=body)
    spec = GROOMS[gid]
    curves = strands(body_mesh(), spec)
    if cut is not None:
        curves = [c for c in curves if c[0].z > cut]
    write(gid, curves, out, spec['points'])


if __name__ == '__main__':
    main()
