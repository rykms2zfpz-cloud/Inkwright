"""Bones and organs for the view into a character (M15 item 16, ADR 107), made from code in Blender like make_parts.py:
    blender -b --factory-startup --python make_inner.py -- <out folder> [ids …]
Simple, clean shapes, not a medical atlas. Metres, +Z up, -Y the front, +X the character's left. Long bones stand along Z,
40 cm long, and are stretched to the joints they lie between (inner_layers.py)."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.getcwd(), 'Parts')
ONLY = set(argv[1:])


def ball(bm, c, r, sub=4):
    r = r if isinstance(r, tuple) else (r, r, r)
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*r, 1.0)))


def limb(bm, a, b, ra, rb, flat=(1, 1, 1)):
    """A row of balls from a to b, melted into one shape later."""
    a, b = Vector(a), Vector(b)
    n = max(2, int((a - b).length / (min(ra, rb) * 0.45)))
    for i in range(n + 1):
        r = ra + (rb - ra) * i / n
        ball(bm, a.lerp(b, i / n), tuple(r * f for f in flat), 2)


def chain(bm, pts, radii, flat=(1, 1, 1)):
    """Limbs through the points, bent softly."""
    way = soft([Vector((*p, r)) for p, r in zip(pts, radii)], 5) if len(pts) > 2 else [Vector((*p, r)) for p, r in zip(pts, radii)]
    for p, q in zip(way, way[1:]):
        limb(bm, p.xyz, q.xyz, p.w, q.w, flat)


def melt(build, voxel, smooth, cut=None):
    """The balls of `build` as one smooth skin, less those of `cut`."""
    def obj(f, name):
        bm = bmesh.new()
        f(bm)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        o = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(o)
        m = o.modifiers.new('one', 'REMESH')
        m.mode, m.voxel_size = 'VOXEL', voxel
        return o

    def run(out):
        o = obj(build, 'melt')
        if cut:
            hole = obj(cut, 'hole')
            m = o.modifiers.new('cut', 'BOOLEAN')
            m.operation, m.object = 'DIFFERENCE', hole
            m = o.modifiers.new('again', 'REMESH')
            m.mode, m.voxel_size = 'VOXEL', voxel
        m = o.modifiers.new('soft', 'SMOOTH')
        m.factor, m.iterations = 0.5, smooth * 2
        out.from_object(o, bpy.context.evaluated_depsgraph_get())
        for x in list(bpy.data.objects):
            bpy.data.objects.remove(x)
        out.normal_update()
    return run


# ---------- bones ----------
def long_bone(shaft, end, top=None):
    def f(bm):
        chain(bm, [(0, 0, z) for z in (-0.19, -0.16, 0, 0.16, 0.19)], [end * 0.8, shaft * 1.15, shaft, shaft * 1.15, (top or end) * 0.8])
        for s in (1, -1):
            ball(bm, (s * end * 0.55, 0, -0.192), (end * 0.62, end * 0.7, end * 0.6))
            ball(bm, (s * end * 0.35, 0, 0.192), ((top or end) * 0.65, (top or end) * 0.7, (top or end) * 0.6))
    return melt(f, 0.0024, 6)


def bone_pair(bm):  # forearm and shin: two bones side by side
    def f(b):
        chain(b, [(0.009, 0, z) for z in (-0.192, -0.15, 0, 0.15, 0.192)], [0.014, 0.008, 0.0085, 0.01, 0.016])
        chain(b, [(-0.011, 0.004, -0.185), (-0.018, 0.004, 0), (-0.013, 0.004, 0.18)], [0.0095, 0.0058, 0.009])
    melt(f, 0.0022, 5)(bm)


def skull(bm):  # origin: the forehead bone, for eyes 6 cm apart
    def f(b):
        ball(b, (0, 0.088, 0.028), (0.066, 0.085, 0.066))
        ball(b, (0, 0.04, 0.022), (0.056, 0.046, 0.05))
        ball(b, (0, 0.11, -0.02), (0.052, 0.055, 0.04))
        limb(b, (0.03, 0.006, -0.003), (0.012, 0.0, -0.002), 0.0115, 0.011)     # brows
        limb(b, (-0.03, 0.006, -0.003), (-0.012, 0.0, -0.002), 0.0115, 0.011)
        limb(b, (0, 0.03, -0.045), (0, 0.022, -0.07), 0.031, 0.026)              # upper jaw
        limb(b, (0, 0.0, -0.014), (0, -0.007, -0.031), 0.0055, 0.006)            # bridge of the nose
        for s in (1, -1):
            chain(b, [(s * 0.03, 0.008, -0.043), (s * 0.052, 0.03, -0.04), (s * 0.06, 0.075, -0.036)], [0.0125, 0.0095, 0.006])
            limb(b, (s * 0.045, 0.014, -0.008), (s * 0.044, 0.014, -0.036), 0.0065, 0.0075)
            ball(b, (s * 0.052, 0.098, -0.05), (0.012, 0.017, 0.02))
            # lower jaw
            chain(b, [(s * 0.05, 0.072, -0.045), (s * 0.046, 0.068, -0.093), (s * 0.026, 0.02, -0.113), (0, 0.001, -0.118)], [0.0095, 0.0105, 0.0105, 0.0115], (0.8, 1, 1.15))

    def holes(b):
        for s in (1, -1):
            ball(b, (s * 0.0305, 0.002, -0.023), (0.0175, 0.026, 0.0145))
            limb(b, (s * 0.0055, -0.006, -0.043), (s * 0.003, -0.006, -0.032), 0.0062, 0.003, (1, 3, 1))
            limb(b, (s * 0.052, 0.045, -0.055), (s * 0.05, 0.03, -0.075), 0.011, 0.012, (1, 1.4, 1))
    melt(f, 0.0017, 4, holes)(bm)
    for z, n, r, up in ((-0.0855, 7, 0.0255, 1), (-0.0955, 7, 0.0245, -1)):  # teeth
        for i in range(-n, n + 1):
            a = i * 0.205
            w = 0.0036 + 0.0009 * min(3, abs(i)) / 3
            ball(bm, (math.sin(a) * r, 0.021 - math.cos(a) * r * 1.0, z), (w * 0.8, w * 0.8, 0.0062), 2)


def ribs(bm):  # origin: the middle of the back, half way up the cage
    rows = 11
    for i in range(rows):
        t = i / (rows - 1)
        z = 0.155 - 0.27 * t
        wide = 0.062 + 0.073 * math.sin(min(1.0, 0.18 + t * 1.05) * math.pi * 0.62)
        deep = 0.05 + 0.062 * math.sin(min(1.0, 0.2 + t) * math.pi * 0.6)
        whole = 1.0 if i < 7 else 0.9 - 0.15 * (i - 7)  # the lowest ones end before the front
        for s in (1, -1):
            pts = []
            for k in range(25):
                a = math.pi * whole * k / 24
                x = math.sin(a) * wide + 0.012 * (1 - k / 24)
                y = 0.062 - (1 - math.cos(a)) * deep
                drop = 0.062 * math.sin(min(1.0, k / 17) * math.pi / 2) - (0.035 * max(0, k - 17) / 7 if i > 1 else 0)
                pts.append(Vector((s * x, y, z - drop * (0.6 + 0.5 * t))))
            strip(bm, pts, 0.0036, 0.0068)
    front = 0.062 - 2 * 0.092
    strip(bm, [Vector((0, front + 0.024, 0.125)), Vector((0, front + 0.012, 0.1)), Vector((0, front, 0.02)), Vector((0, front + 0.004, -0.06))], 0.0055, 0.0165, side=Vector((1, 0, 0)))


def strip(bm, path, thin, wide, side=None, seg=10):
    """A flat-oval tube along a path: `wide` across (up, or `side`), `thin` the other way."""
    rings = []
    for i, p in enumerate(path):
        tan = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        across = side or Vector((0, 0, 1))
        u = (across - tan * across.dot(tan)).normalized()
        v = tan.cross(u)
        rings.append([bm.verts.new(p + u * math.cos(2 * math.pi * k / seg) * wide + v * math.sin(2 * math.pi * k / seg) * thin) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    for r in (rings[0], rings[-1]):
        bm.faces.new(r)


def vertebra(bm):
    def f(b):
        ball(b, (0, 0, 0), (0.0195, 0.0165, 0.0115))
        limb(b, (0, 0.016, 0), (0, 0.043, -0.012), 0.0075, 0.0045)
        for s in (1, -1):
            limb(b, (s * 0.01, 0.017, 0), (s * 0.03, 0.024, 0.001), 0.006, 0.004)
    melt(f, 0.0018, 4)(bm)


def pelvis(bm):  # origin: the middle between the hip joints, 9 cm to each
    def f(b):
        chain(b, [(0, 0.05, 0.075), (0, 0.062, 0.03), (0, 0.055, -0.02), (0, 0.042, -0.04)], [0.03, 0.026, 0.014, 0.007], (1.15, 0.6, 1))
        for s in (1, -1):
            limb(b, (s * 0.035, 0.045, 0.06), (s * 0.075, 0.0, 0.0), 0.014, 0.022)
            for k in range(15):  # the wing: a fan from the hip joint to the crest
                t = k / 14
                end = Vector((s * (0.128 - 0.083 * t * t), -0.05 + 0.118 * t, 0.062 + 0.05 * math.sin(math.pi * (0.12 + 0.72 * t))))
                limb(b, (s * 0.074, 0.01 + 0.02 * t, 0.012), end, 0.013, 0.0075)
            chain(b, [(s * 0.082, 0, 0), (s * 0.045, -0.042, -0.018), (s * 0.006, -0.05, -0.034)], [0.022, 0.0095, 0.012])
            chain(b, [(s * 0.07, 0.012, -0.02), (s * 0.05, 0.02, -0.07), (s * 0.03, -0.02, -0.066), (s * 0.01, -0.045, -0.042)], [0.017, 0.0135, 0.008, 0.009])

    def holes(b):
        for s in (1, -1):
            ball(b, (s * 0.108, -0.004, -0.002), 0.021)
    melt(f, 0.0028, 5, holes)(bm)


def blade(bm):  # the left shoulder blade; origin: the shoulder joint
    def f(b):
        corner = [Vector((-0.012, 0.004, 0.002)), Vector((-0.095, 0.052, 0.022)), Vector((-0.082, 0.058, -0.115))]
        for i in range(13):
            for j in range(13 - i):
                p = corner[0] + (corner[1] - corner[0]) * (i / 12) + (corner[2] - corner[0]) * (j / 12)
                ball(b, p, 0.0068, 2)
        chain(b, [(-0.09, 0.056, 0.0), (-0.035, 0.034, 0.018), (0.008, 0.012, 0.026)], [0.0055, 0.008, 0.0095])
        ball(b, (-0.008, 0.002, 0.0), (0.011, 0.015, 0.019))
    melt(f, 0.0026, 4)(bm)


def foot(bm):  # the left foot; origin: the ankle joint, 8.5 cm above the floor, 14 cm behind the ball
    def f(b):
        limb(b, (0, 0.0, -0.02), (0.004, 0.035, -0.06), 0.02, 0.021)
        limb(b, (0, 0, -0.02), (0.004, -0.04, -0.04), 0.021, 0.018)
        for i in range(5):
            x = -0.014 + 0.0135 * i
            y = -0.142 + 0.007 * abs(i - 1) * i / 2
            chain(b, [(x * 0.55 + 0.004, -0.045, -0.043 - 0.003 * i), (x + 0.012, y, -0.074)], [0.0085, 0.0085 if i == 0 else 0.0062])
            chain(b, [(x + 0.012, y - 0.012, -0.075), (x + 0.013, y - 0.05 + 0.006 * i, -0.079)], [0.0075 if i == 0 else 0.0056, 0.0056 if i == 0 else 0.004])
    melt(f, 0.0022, 3)(bm)


# ---------- organs (origin: their own middle) ----------
def heart(bm):
    def f(b):
        ball(b, (0, 0, 0.012), (0.038, 0.031, 0.033))
        limb(b, (0.002, -0.004, 0.0), (0.026, -0.016, -0.05), 0.033, 0.012)
        ball(b, (-0.026, 0.0, 0.022), (0.021, 0.022, 0.026))
        chain(b, [(0, 0, 0.03), (-0.008, -0.002, 0.066), (0.006, 0.008, 0.086), (0.024, 0.018, 0.074), (0.026, 0.024, 0.045)], [0.0125, 0.0115, 0.011, 0.0105, 0.009])
        chain(b, [(0.012, -0.018, 0.03), (0.016, -0.006, 0.058), (0.034, 0.008, 0.06)], [0.0115, 0.0105, 0.0075])
        limb(b, (-0.03, 0.006, 0.03), (-0.031, 0.008, 0.078), 0.0095, 0.009)
    melt(f, 0.0022, 6)(bm)


def lungs(bm):
    def f(b):
        for s in (1, -1):
            low = -0.095 if s < 0 else -0.085
            chain(b, [(s * 0.05, 0.012, 0.1), (s * 0.064, 0.008, 0.045), (s * 0.073, 0.004, -0.02), (s * 0.077, 0.01, low)], [0.022, 0.043, 0.054, 0.052], (0.86, 1.15, 1))
            limb(b, (0, 0.012, 0.075), (s * 0.04, 0.012, 0.03), 0.008, 0.0065)
        limb(b, (0, 0.008, 0.18), (0, 0.012, 0.075), 0.0095, 0.009)

    def holes(b):
        ball(b, (0.026, -0.03, -0.035), (0.033, 0.035, 0.045))  # room for the heart
        for s in (1, -1):
            for k in range(20):  # the lines between the lobes
                a = k / 19
                ball(b, (s * (0.03 + 0.1 * math.sin(a * math.pi / 2)), -0.055 + 0.11 * a, -0.05 + 0.09 * a), 0.0032, 1)
    melt(f, 0.003, 4, holes)(bm)


def brain(bm):
    def f(b):
        for s in (1, -1):
            ball(b, (s * 0.027, 0, 0.01), (0.033, 0.072, 0.05), 5)
            ball(b, (s * 0.034, -0.014, -0.02), (0.022, 0.042, 0.021))
            ball(b, (s * 0.02, 0.05, -0.032), (0.026, 0.024, 0.018))
        limb(b, (0, 0.02, -0.03), (0, 0.034, -0.082), 0.013, 0.0085)

    def done(b):
        melt(f, 0.0022, 4)(b)
        for v in b.verts:  # folds
            p = v.co * 62
            fold = abs(math.sin(5.5 * noise.noise(p * 0.55) + 2.2 * noise.noise(p * 1.1)))
            if v.co.z > -0.036:
                v.co -= v.normal * 0.0042 * (1 - fold) ** 2.5
    done(bm)


def stomach(bm):
    melt(lambda b: chain(b, [(0.012, 0.012, 0.075), (0.02, 0.008, 0.05), (0.045, 0.0, 0.032), (0.05, -0.006, -0.005), (0.025, -0.01, -0.045), (-0.015, -0.006, -0.05), (-0.042, 0.004, -0.032)],
                             [0.0085, 0.012, 0.034, 0.036, 0.029, 0.019, 0.0115], (1, 0.85, 1)), 0.0026, 6)(bm)


def liver(bm):
    def f(b):
        chain(b, [(-0.075, 0.005, -0.012), (-0.04, 0.0, 0.004), (0.015, -0.008, 0.018), (0.07, -0.014, 0.027)], [0.05, 0.05, 0.034, 0.014], (1, 0.95, 0.85))
        ball(b, (-0.025, -0.03, -0.034), (0.012, 0.012, 0.02))
    melt(f, 0.003, 8)(bm)


def kidneys(bm):
    def f(b):
        for s in (1, -1):
            up = 0.006 * s
            chain(b, [(s * 0.052, 0, 0.032 + up), (s * 0.061, 0, up), (s * 0.055, 0, -0.032 + up)], [0.021, 0.0225, 0.02], (0.85, 0.75, 1))
            chain(b, [(s * 0.04, 0, up), (s * 0.026, -0.002, -0.03), (s * 0.02, -0.006, -0.13)], [0.007, 0.0042, 0.0036])
    melt(f, 0.002, 4)(bm)


def intestines(bm):
    path, rows = [], 6
    for i in range(rows):
        for k in range(11):
            u = k / 10 if i % 2 == 0 else 1 - k / 10
            path.append(Vector(((u - 0.5) * 0.115, -0.016 + 0.02 * math.sin(k * 2.1 + i * 1.7), 0.05 - i * 0.0215 + 0.007 * math.sin(k * 1.7 + i))))
    strip(bm, soft(path, 4), 0.0118, 0.0118, seg=12)
    big = [Vector(p) for p in ((-0.075, 0.0, -0.07), (-0.083, -0.002, 0.0), (-0.078, -0.006, 0.068), (0, -0.018, 0.078), (0.078, -0.004, 0.08), (0.085, 0.0, 0.0), (0.075, 0.0, -0.065), (0.02, 0.008, -0.092), (0, 0.02, -0.115))]
    big = soft(big, 14)
    rings = []
    for i, p in enumerate(big):  # the large one, with its bulges
        tan = (big[min(i + 1, len(big) - 1)] - big[max(i - 1, 0)]).normalized()
        u = (Vector((0, 1, 0)) - tan * tan.y).normalized()
        v = tan.cross(u)
        r = 0.0185 + 0.0032 * abs(math.sin(i * 0.62)) - 0.004 * i / len(big)
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / 14) + v * math.sin(2 * math.pi * k / 14)) * r) for k in range(14)])
    for a, b in zip(rings, rings[1:]):
        for k in range(14):
            bm.faces.new((a[k], a[(k + 1) % 14], b[(k + 1) % 14], b[k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])


def soft(pts, n):
    """Catmull-Rom through the points."""
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return [*out, pts[-1]]


def crystal(bm):  # cores and stones: 4 cm high, with facets
    top, low = bm.verts.new((0, 0, 0.022)), bm.verts.new((0, 0, -0.022))
    a, b = ([bm.verts.new((r * math.cos(math.pi * (k + o) / 3), r * math.sin(math.pi * (k + o) / 3), z)) for k in range(6)] for r, o, z in ((0.013, 0, 0.009), (0.015, 0.5, -0.006)))
    for k in range(6):
        n = (k + 1) % 6
        bm.faces.new((top, a[k], a[n]))
        bm.faces.new((low, b[n], b[k]))
        bm.faces.new((a[k], b[k], a[n]))
        bm.faces.new((a[n], b[k], b[n]))
    return {'flat': True}


def gland(bm):
    melt(lambda b: chain(b, [(0, 0, 0.016), (0, 0, 0), (0, 0, -0.008)], [0.004, 0.0105, 0.012]), 0.0012, 4)(bm)


MODELS = {'bone-thigh': long_bone(0.0125, 0.026, 0.024), 'bone-upper-arm': long_bone(0.0105, 0.02, 0.021), 'bone-pair': bone_pair,
          'bone-small': long_bone(0.036, 0.062), 'bone-skull': skull, 'bone-ribs': ribs, 'bone-vertebra': vertebra, 'bone-pelvis': pelvis,
          'bone-blade': blade, 'bone-foot': foot, 'organ-heart': heart, 'organ-lungs': lungs, 'organ-brain': brain, 'organ-stomach': stomach,
          'organ-liver': liver, 'organ-kidneys': kidneys, 'organ-intestines': intestines, 'organ-crystal': crystal, 'organ-gland': gland}


def write(name, build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bm = bmesh.new()
    extra = build(bm) or {}
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = not extra.get('flat')
    if len(mesh.polygons) > 9000:
        bpy.context.view_layer.objects.active = obj
        m = obj.modifiers.new('less', 'DECIMATE')
        m.ratio = 9000 / len(mesh.polygons)
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, name + '.fbx'), use_selection=False, apply_scale_options='FBX_SCALE_UNITS',
                             axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE', bake_anim=False)
    print('wrote', name, len(mesh.polygons))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, build in MODELS.items():
        if not ONLY or name in ONLY:
            write(name, build)
