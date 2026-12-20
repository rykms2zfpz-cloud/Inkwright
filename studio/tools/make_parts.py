"""Inkwright Studio part models (M15 step 15): the easy static parts of parts.json, made from code in Blender so they
are our own and can be remade any time (no downloaded assets). Run:
    blender -b --factory-startup --python make_parts.py -- <out folder> [part ids …]
Writes <part id>.fbx per part.

Each model sits in the character's frame around its anchor point (origin), sized for an average head (6 cm between
the eyes); Studio scales it to the character's head and attaches it to the bone named in parts_stage.py.
Frame: +Z up, -Y the way the character faces, +X the character's left. Metres.
Anchors: forehead (FACIAL_C_Forehead) for horns, antlers, halo and cap; lower lip for tusks; the chest front for the
core; claws and fins are in their bone's own frame (+X along the finger or forearm)."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.getcwd(), 'Parts')
ONLY = set(argv[1:])
os.makedirs(OUT, exist_ok=True)

SIDES = (1, -1)  # left (+X), right (-X)


def tube(bm, path, radius, segments=16, cap=True):
    """Sweeps circles along `path` (Vector list); radius(t, angle) gives the radius at 0..1 along the path."""
    n = len(path)
    rings = []
    prev_normal = None
    for i, p in enumerate(path):
        t = i / (n - 1)
        tan = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        # a normal that turns smoothly along the path (no sudden flips)
        ref = prev_normal if prev_normal is not None else (Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0)))
        normal = (ref - tan * ref.dot(tan)).normalized()
        prev_normal = normal
        binormal = tan.cross(normal)
        ring = []
        for k in range(segments):
            a = 2 * math.pi * k / segments
            r = radius(t, a)
            ring.append(bm.verts.new(p + (normal * math.cos(a) + binormal * math.sin(a)) * r))
        rings.append(ring)
    for i in range(n - 1):
        for k in range(segments):
            a, b = rings[i][k], rings[i][(k + 1) % segments]
            c, d = rings[i + 1][(k + 1) % segments], rings[i + 1][k]
            bm.faces.new((a, b, c, d))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        tip = bm.verts.new(path[-1] + (path[-1] - path[-2]).normalized() * radius(1.0, 0) * 0.5)
        for k in range(segments):
            bm.faces.new((rings[-1][k], rings[-1][(k + 1) % segments], tip))


def curve(f, steps=24):
    return [Vector(f(i / steps)) for i in range(steps + 1)]


def taper(r0, r1, power=1.0):
    return lambda t, a: r1 + (r0 - r1) * (1 - t) ** power


def write(name, build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, name + '.fbx'), use_selection=False,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE')
    print('wrote', name)


# --- horns and head parts (anchor: forehead centre) -----------------------------------------------------------------

def ram(bm):  # from the top of the head, back and down around the ear, ending forward by the cheek
    for s in SIDES:
        base = Vector((s * 0.045, 0.035, 0.06))
        centre = Vector((s * 0.085, 0.075, -0.005))
        v0 = base - centre
        tmax = 1.5 * math.pi

        def f(t, v0=v0, centre=centre, s=s):
            th = t * tmax
            k = 1 - 0.45 * t
            y = v0.y * math.cos(th) + v0.z * math.sin(th)
            z = -v0.y * math.sin(th) + v0.z * math.cos(th)
            return Vector((s * (0.045 + 0.06 * min(1.0, t * 3)), centre.y + y * k, centre.z + z * k))
        tube(bm, curve(f, 40), taper(0.022, 0.004))


def bull(bm):
    for s in SIDES:
        b = Vector((s * 0.06, 0.015, 0.025))
        tube(bm, curve(lambda t, b=b, s=s: b + Vector((s * 0.13 * t, -0.07 * t * t, 0.06 * t * t)), 24), taper(0.024, 0.003, 0.8))


def demon(bm):
    for s in SIDES:
        b = Vector((s * 0.035, -0.005, 0.045))
        tube(bm, curve(lambda t, b=b, s=s: b + Vector((s * 0.02 * t, 0.10 * t ** 1.5, 0.08 * t - 0.015 * t * t)), 24), taper(0.016, 0.002))


def dragon(bm):  # from above the brow, back and up clear of the skull
    for s in SIDES:
        b = Vector((s * 0.035, 0.03, 0.06))
        ridge = lambda t, a: (0.018 * (1 - t) + 0.002) * (1.18 if math.sin(t * 34) > 0.6 else 1.0)
        tube(bm, curve(lambda t, b=b, s=s: b + Vector((s * 0.025 * t, 0.17 * t, 0.12 * t - 0.02 * t * t)), 48), ridge)


def oni(bm):
    for s in SIDES:
        b = Vector((s * 0.025, -0.02, 0.05))
        tube(bm, curve(lambda t, b=b, s=s: b + Vector((s * 0.006 * t, -0.012 * t, 0.05 * t)), 10), taper(0.012, 0.001))


def antlers(bm):
    for s in SIDES:
        b = Vector((s * 0.04, 0.012, 0.06))
        beam = lambda t, b=b, s=s: b + Vector((s * 0.13 * t, 0.06 * t, 0.24 * t - 0.04 * t * t))
        tube(bm, curve(beam, 30), taper(0.014, 0.004))
        for at, length in ((0.3, 0.08), (0.55, 0.07), (0.8, 0.055)):
            p = Vector(beam(at))
            tube(bm, curve(lambda t, p=p, s=s, length=length: p + Vector((s * 0.01 * t, -length * t, 0.6 * length * t)), 10), taper(0.007, 0.002))


def unicorn(bm):
    axis = Vector((0, -0.35, 1)).normalized()
    b = Vector((0, -0.025, 0.05))
    spiral = lambda t, a: (0.02 * (1 - t) + 0.0015) * (1 + 0.16 * math.sin(3 * a + t * 40))
    tube(bm, curve(lambda t: b + axis * 0.25 * t, 60), spiral, segments=24)


def halo(bm):
    centre = Vector((0, 0.04, 0.17))
    tilt = Matrix.Rotation(math.radians(-15), 3, 'X')
    major, minor = 0.12, 0.006
    path = [centre + tilt @ Vector((major * math.cos(2 * math.pi * i / 64), major * math.sin(2 * math.pi * i / 64), 0)) for i in range(65)]
    tube(bm, path, lambda t, a: minor, segments=12, cap=False)


def mushroom(bm):
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=0.13)
    for v in bm.verts:
        if v.co.z < 0:
            v.co.z *= 0.12       # flat underside
        else:
            v.co.z *= 0.55
        v.co += Vector((0, 0.035, 0.065))


def tusks(bm):  # anchor: lower lip
    for s in SIDES:
        b = Vector((s * 0.022, 0.004, -0.004))
        tube(bm, curve(lambda t, b=b, s=s: b + Vector((s * 0.009 * t, -0.008 * t, 0.034 * t)), 12), taper(0.0065, 0.001))


# --- bone-frame parts --------------------------------------------------------------------------------------------

def claw(bm):  # along the finger tip bone (+X), just past the fingertip
    tube(bm, curve(lambda t: Vector((0.014 + 0.024 * t, 0, -0.006 * t * t)), 10), taper(0.0045, 0.0005), segments=10)


def fin(bm):  # along the forearm bone (+X), standing out on one side
    verts = [bm.verts.new(v) for v in ((0.03, 0, 0.0), (0.22, 0, 0.0), (0.06, 0.004, 0.07), (0.06, -0.004, 0.07))]
    bm.faces.new((verts[0], verts[1], verts[2]))
    bm.faces.new((verts[1], verts[0], verts[3]))
    bm.faces.new((verts[0], verts[2], verts[3]))
    bm.faces.new((verts[1], verts[3], verts[2]))


def core(bm):  # anchor: chest front
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.025)


PARTS = {
    'ram-horns': ram, 'bull-horns': bull, 'demon-horns': demon, 'dragon-horns': dragon, 'oni-horns': oni,
    'antlers': antlers, 'unicorn-horn': unicorn, 'halo': halo, 'mushroom-cap': mushroom, 'tusks': tusks,
    'claws': claw, 'fins': fin, 'visible-core': core,
}

for pid, build in PARTS.items():
    if not ONLY or pid in ONLY:
        write(pid, build)
print('parts written to', OUT)
