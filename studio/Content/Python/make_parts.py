"""Inkwright Studio part models (M15 step 15): the easy static parts of parts.json, made from code in Blender so they
are our own and can be remade any time (no downloaded assets). Run:
    blender -b --factory-startup --python make_parts.py -- <out folder> [part ids …]
Writes <part id>.fbx per part.

Each model sits in the character's frame around its anchor point (origin), sized for an average head (6 cm between
the eyes); Studio scales it to the character's head and attaches it to the bone named in parts_stage.py.
Frame: +Z up, -Y the way the character faces, +X the character's left. Metres.
Anchors: forehead (FACIAL_C_Forehead) for horns, antlers, halo, cap and animal ears; the left ear bone for side ears
(elf, goblin, fin: Studio mirrors them for the right); lower lip for tusks; the chest front for the
core; claws and fins are in their bone's own frame (+X along the finger or forearm)."""
import itertools
import json
import math
import random
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_heads  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.getcwd(), 'Parts')
ONLY = set(argv[1:])
os.makedirs(OUT, exist_ok=True)

SIDES = (1, -1)  # left (+X), right (-X)


def tube(bm, path, radius, segments=16, cap=True, open_start=False):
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
        if not open_start:  # an open start: the ring round a waist has no lid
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
    extra = build(bm) or {}
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for k in range(extra.get('slots', 1) if extra.get('slots', 1) > 1 else 0):  # faces carry their slot (hooves on a horse)
        mesh.materials.append(bpy.data.materials.new(f'{name}_slot{k}'))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if extra.get('solidify'):  # thin shells (ears) get their thickness here
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new('thick', 'SOLIDIFY')
        mod.thickness = extra['solidify']
        mod.offset = 0
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in mesh.polygons:
        poly.use_smooth = not extra.get('flat')  # flat: facets show (compound eyes)
    moving = bool(extra.get('bones'))
    if moving:
        rig(obj, extra['bones'], extra.get('idle', 'tail'), extra.get('parents'), extra.get('armature'))
    if extra.get('armature'):
        # registry assets: built in centimetres (unit scale 0.01) so no bone carries the metres-to-centimetres scale,
        # which an idle retargeted in Unreal resets to 1
        bpy.context.scene.unit_settings.scale_length = 0.01
        for o in bpy.data.objects:
            o.select_set(True)
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        bpy.context.view_layer.objects.active = arm
        arm.scale = (100.0, 100.0, 100.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, name + '.fbx'), use_selection=False,
                             apply_scale_options='FBX_SCALE_NONE' if extra.get('armature') else 'FBX_SCALE_UNITS',
                             axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE',
                             add_leaf_bones=False, use_armature_deform_only=True,
                             bake_anim=moving and extra.get('idle', 'tail') is not None,
                             bake_anim_use_all_actions=False, bake_anim_use_nla_strips=False,
                             bake_anim_force_startend_keying=True, bake_anim_simplify_factor=0.0)
    print('wrote', name)


# Idle loops (step 15e): 4 seconds at 30 fps, every wave a whole number of times so the loop has no jump.
# kind -> [(local axis, degrees, waves per loop, phase step along the chain, sharp)]; sharp: a short twitch, not a sway.
LOOP = 120
IDLE = {
    'tail': [('Z', 7.0, 1, 0.7, False), ('X', 3.0, 2, 0.5, False)],   # a slow side sway that runs down the tail
    'wing': [('X', 3.5, 1, 0.3, False)],                              # breathing: wings rise and settle
    'ear': [('X', 9.0, 1, 0.0, True)],                                # a flick now and then
    'arm': [('X', 6.0, 1, 0.5, False), ('Z', 3.5, 2, 0.4, False)],    # extra arms: slow, each side on its own beat
    'tip': [('Z', 9.0, 1, 0.7, False)],                               # long bodies: only the last bones sway
}


def idle(arm, kind):
    """Keys a looping idle motion on every bone but the root; chains (by name) start at different moments."""
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 0, LOOP
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions.new(arm.name + '_idle')
    chains = sorted({pb.name.rsplit('_', 1)[0] for pb in arm.pose.bones if pb.name != 'root'})
    for pb in arm.pose.bones:
        if pb.name == 'root':
            continue
        cname, idx = pb.name.rsplit('_', 1)
        i = int(idx) - 1
        if kind == 'tip':  # snake and fish tails: the body on the ground stays put, the end sways
            count = sum(1 for q in arm.pose.bones if q.name.rsplit('_', 1)[0] == cname)
            if i < count - 3:
                continue
            i -= count - 3
        offset = 0.0 if kind == 'wing' else chains.index(cname) * 1.9   # ears and fox tails each on their own beat; wings together
        pb.rotation_mode = 'XYZ'
        for f in range(0, LOOP + 1, 3):
            t = 2 * math.pi * f / LOOP
            rot = [0.0, 0.0, 0.0]
            for axis, deg, waves, step, sharp in IDLE[kind]:
                w = math.sin(waves * t - step * i + offset)
                w = max(0.0, w) ** 12 if sharp else w
                rot['XYZ'.index(axis)] += math.radians(deg) * w * (1 if kind != 'tail' else 1 + 0.25 * i)
            pb.rotation_euler = rot
            pb.keyframe_insert('rotation_euler', frame=f)
    bpy.ops.object.mode_set(mode='OBJECT')


def rig(obj, chains, kind='tail', parents=None, armature=None):
    """Tails, wings and ears get bones and a looping idle motion: a root at the anchor and one chain of bones per entry
    of `chains` ({name: [joint points]}). Each vertex follows its two nearest bones. `parents` ({chain: bone name})
    hangs a chain from a bone of an earlier chain (a horse's legs from its spine); kind None: no idle.
    `armature` 'Armature': Blender's FBX export then writes no extra top bone for the armature object. That bone
    carries the metres-to-centimetres scale, and an idle retargeted in Unreal resets it, shrinking the model 100×."""
    arm_data = bpy.data.armatures.new(obj.name + '_rig')
    arm = bpy.data.objects.new(armature or obj.name + '_rig', arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    root = arm_data.edit_bones.new('root')
    root.head, root.tail = Vector((0, 0, 0)), Vector((0, 0, 0.02))
    segs = []
    ends = {}  # where each chain ends: a chain that starts there (fingers at a wrist) hangs from it and moves with it
    for cname, joints in chains.items():
        parent = next((bone for end, bone in ends.items() if (Vector(end) - Vector(joints[0])).length < 1e-3), root)
        if parents and cname in parents:
            parent = arm_data.edit_bones[parents[cname]]
        for i in range(len(joints) - 1):
            b = arm_data.edit_bones.new(f'{cname}_{i + 1:02d}')
            b.head, b.tail = Vector(joints[i]), Vector(joints[i + 1])
            b.parent = parent
            b.use_connect = i > 0
            parent = b
            segs.append((b.name, Vector(joints[i]), Vector(joints[i + 1])))
        ends[tuple(joints[-1])] = parent
    bpy.ops.object.mode_set(mode='OBJECT')
    groups = {n: obj.vertex_groups.new(name=n) for n, _, _ in segs}

    def dist(p, a, b):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
        return (a + ab * t - p).length

    for v in obj.data.vertices:
        near = sorted(((dist(v.co, a, b), n) for n, a, b in segs))[:2]
        w = [1.0 / max(d, 1e-4) ** 2 for d, _ in near]
        for (d, n), wi in zip(near, w):
            groups[n].add([v.index], wi / sum(w), 'REPLACE')
    obj.parent = arm
    mod = obj.modifiers.new('rig', 'ARMATURE')
    mod.object = arm
    if kind == 'quadruped':
        quad_idle(arm)
    elif kind:
        idle(arm, kind)


def quad_idle(arm):
    """A standing four-legged idle (4 s loop): the back rises and falls with the breath, the weight shifts from the
    left legs to the right and back, the tail swishes with a wave running down it."""
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 0, LOOP
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions.new(arm.name + '_idle')
    for pb in arm.pose.bones:
        if pb.name == 'root':
            continue
        cname, idx = pb.name.rsplit('_', 1)
        i = int(idx) - 1
        pb.rotation_mode = 'XYZ'
        for f in range(0, LOOP + 1, 3):
            t = 2 * math.pi * f / LOOP
            rot = [0.0, 0.0, 0.0]
            if cname == 'spine':
                rot[0] = math.radians(1.5) * math.sin(2 * t)
            elif cname.startswith('leg_'):
                side = 1 if cname.endswith('l') else -1
                rot[1] = math.radians(2.5) * side * math.sin(t) * (1 if i == 0 else -0.6)
            elif cname == 'tail':
                rot[2] = math.radians(9.0) * (1 + 0.3 * i) * math.sin(2 * t - 0.8 * i)
            pb.rotation_euler = rot
            pb.keyframe_insert('rotation_euler', frame=f)
    bpy.ops.object.mode_set(mode='OBJECT')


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


# --- ears ------------------------------------------------------------------------------------------------------------

def blade(bm, base, along, out, length, width, shape, cup=0.3, ripple=0.0, nu=18, nv=9):
    """A thin curved surface from `base` towards `along` (an ear): half-width width*shape(u) at 0..1 along it, hollowed
    by `cup` (the hollow faces `out`), optionally rippled (fins). Thickness comes from write()'s solidify."""
    along = Vector(along).normalized()
    out = Vector(out)
    out = (out - along * out.dot(along)).normalized()
    side = along.cross(out).normalized()
    grid = []
    for i in range(nu + 1):
        u = i / nu
        hw = max(width * shape(u), 0.0004)
        row = []
        for j in range(nv + 1):
            v = -1 + 2 * j / nv
            p = Vector(base) + along * length * u + side * hw * v
            p -= out * cup * hw * (1 - v * v)          # hollow in the middle
            p += out * ripple * math.sin(v * math.pi * 3) * u
            row.append(bm.verts.new(p))
        grid.append(row)
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    joints = [Vector(base) + along * length * k / 3 for k in range(4)]  # three bones from base to tip (ears)
    return {'solidify': 0.003, 'bones': {'ear': joints}, 'idle': 'ear'}


POINTED = lambda u: (1 - u) ** 0.9 * (0.75 + 0.25 * math.sin(math.pi * min(1.0, u * 2)))
TRIANGLE = lambda u: (1 - u) ** 1.05
LEAF = lambda u: math.sin(math.pi * min(u, 0.999)) ** 0.6 * (1 - 0.35 * u)
ROUND = lambda u: math.sqrt(max(0.0, 1 - u * u))
FAN = lambda u: math.sin(math.pi * min(u, 0.999)) ** 0.45


def top_pair(length, width, shape, lean=0.35, back=0.1, x=0.045, y=0.055, z=0.055, cup=0.35, up=1.0):
    """Animal ears on top of the head (forehead anchor): both made here."""
    def build(bm):
        bones = {}
        for s in SIDES:
            r = blade(bm, (s * x, y, z), (s * lean, back, up), (0, -1, 0.15), length, width, shape, cup)
            bones['ear' + ('L' if s > 0 else 'R')] = r['bones']['ear']
        return {**r, 'bones': bones}
    return build


def side_ear(length, width, shape, along, out=(1, -0.5, 0), base=(0.006, 0.008, 0.012), cup=0.3, ripple=0.0):
    """One ear on the side of the head, the left one (+X out); Studio mirrors it for the right. Origin: the ear bone."""
    return lambda bm: blade(bm, base, along, out, length, width, shape, cup, ripple)


EARS = {
    'long-elf-ears': side_ear(0.095, 0.016, POINTED, (0.3, 0.55, 0.8)),
    'short-elf-ears': side_ear(0.05, 0.014, POINTED, (0.25, 0.5, 0.85)),
    'goblin-ears': side_ear(0.11, 0.03, POINTED, (1, 0.3, 0.3), out=(0.2, -1, 0.2), base=(0.006, 0.004, 0.004)),
    'fin-ears': side_ear(0.075, 0.038, FAN, (0.6, 0.6, 0.5), base=(0.006, 0.006, 0.0), cup=0.1, ripple=0.004),
    'cat-ears': top_pair(0.065, 0.028, TRIANGLE),
    'wolf-ears': top_pair(0.085, 0.026, TRIANGLE, lean=0.25),
    'fox-ears': top_pair(0.095, 0.033, TRIANGLE, lean=0.4),
    'rabbit-ears': top_pair(0.16, 0.024, LEAF, lean=0.15, back=0.2, x=0.035),
    'round-beast-ears': top_pair(0.045, 0.032, ROUND, lean=0.5, x=0.05, z=0.05),
    'dog-ears': top_pair(0.09, 0.032, LEAF, lean=0.9, back=0.1, x=0.06, z=0.045, cup=0.2, up=-0.8),  # floppy: hanging down the sides
    'deer-ears': top_pair(0.09, 0.027, LEAF, lean=3.0, back=0.5, x=0.055, z=0.035),
    'bat-ears': top_pair(0.115, 0.046, TRIANGLE, lean=0.45, x=0.05, z=0.045),
}


# --- tails (anchor: pelvis bone; +Y is back) and wings (anchor: spine_05, the upper back) -------------------------

TAIL_BASE = Vector((0, 0.11, -0.01))


def sample(f, n):
    return [Vector(f(i / n)) for i in range(n + 1)]


def tail(path, radius, length_bones=6, extra=None, steps=40):
    """A tail along path(t) (offsets from the tail base), thickness radius(t, a); bones along the same path."""
    def build(bm):
        tube(bm, [TAIL_BASE + p for p in sample(path, steps)], radius, segments=14)
        if extra:
            extra(bm, lambda t: TAIL_BASE + Vector(path(t)))
        return {'bones': {'tail': [TAIL_BASE + p for p in sample(path, length_bones)]}}
    return build


def bushy(r0, rmax, rtip, peak=0.45):
    return lambda t, a: rtip + (rmax - rtip) * math.sin(math.pi * min(1.0, t / (2 * peak))) ** 0.8 if t < peak else \
        rtip + (rmax - rtip) * math.cos(math.pi / 2 * (t - peak) / (1 - peak)) ** 0.7 if t < 1 else rtip


def thin(r0, r1):
    return lambda t, a: r1 + (r0 - r1) * (1 - t)


def tuft(r, at=1.0):
    def add(bm, p):
        c = p(at)
        m = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r)
        for v in m['verts']:
            v.co.z *= 1.4
            v.co += c
    return add


def spade(size):
    def add(bm, p):
        c, d = p(1.0), (p(1.0) - p(0.97)).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized() if abs(d.z) < 0.9 else Vector((1, 0, 0))
        tip, l, r = c + d * size * 1.4, c + side * size * 0.6 - d * size * 0.2, c - side * size * 0.6 - d * size * 0.2
        up = d.cross(side).normalized() * 0.004
        vs = [bm.verts.new(x) for x in (c - d * size * 0.1, l, tip, r)]
        top = [bm.verts.new(v.co + up) for v in vs]
        bm.faces.new(vs)
        bm.faces.new(list(reversed(top)))
        for i in range(4):
            bm.faces.new((vs[i], vs[(i + 1) % 4], top[(i + 1) % 4], top[i]))
    return add


def ridges(n, size):
    def add(bm, p):
        for i in range(1, n + 1):
            t = i / (n + 1)
            c = p(t)
            h = size * (1 - t * 0.7)
            m = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=h * 0.5, radius2=0.0, depth=h * 1.6)
            for v in m['verts']:
                v.co = c + Vector((v.co.x * 0.4, v.co.y, v.co.z + h * 0.9 + 0.03 * (1 - t)))
    return add


TAILS = {
    'cat-tail': tail(lambda t: (0, 0.22 * t + 0.08 * t * t, -0.16 * t + 0.5 * t ** 2.2), thin(0.02, 0.011)),
    'tiger-tail': tail(lambda t: (0, 0.3 * t + 0.05 * t * t, -0.3 * t + 0.42 * t ** 2.4), thin(0.03, 0.016)),
    'lion-tail': tail(lambda t: (0, 0.3 * t, -0.42 * t + 0.25 * t ** 2.5), thin(0.022, 0.01), extra=tuft(0.035)),
    'monkey-tail': tail(lambda t: (0.06 * math.sin(t * 3), 0.25 * t + 0.1 * math.sin(t * math.pi), -0.2 * t + 0.55 * t ** 2 - 0.25 * max(0, t - 0.8) * 5 * (t - 0.8)), thin(0.016, 0.008)),
    'mouse-tail': tail(lambda t: (0.04 * math.sin(t * 4), 0.35 * t, -0.45 * t + 0.2 * t * t), thin(0.011, 0.003)),
    'wolf-tail': tail(lambda t: (0, 0.18 * t, -0.38 * t + 0.08 * t * t), bushy(0.03, 0.055, 0.015)),
    'dog-tail': tail(lambda t: (0, 0.12 * t + 0.05 * math.sin(t * math.pi), 0.12 * t + 0.25 * t * t), bushy(0.025, 0.04, 0.012)),
    'fox-tail': tail(lambda t: (0, 0.3 * t + 0.1 * t * t, -0.3 * t + 0.2 * t * t), bushy(0.035, 0.075, 0.02, 0.55)),
    'horse-tail': tail(lambda t: (0, 0.1 * t + 0.08 * math.sin(t * math.pi), -0.55 * t), bushy(0.03, 0.055, 0.03, 0.6)),
    'bear-tail': tail(lambda t: (0, 0.06 * t, 0.02 * t), thin(0.032, 0.02), length_bones=2, steps=6),
    'deer-tail': tail(lambda t: (0, 0.07 * t, 0.03 * t), thin(0.03, 0.012), length_bones=2, steps=8),
    'rabbit-tail': tail(lambda t: (0, 0.02 * t, 0), thin(0.01, 0.01), length_bones=1, steps=2, extra=tuft(0.04, 0.5)),
    'demon-tail': tail(lambda t: (0.08 * math.sin(t * 5), 0.45 * t, -0.5 * t + 0.4 * t ** 2), thin(0.014, 0.006), extra=spade(0.045)),
    'lizard-tail': tail(lambda t: (0.05 * math.sin(t * 3), 0.85 * t, -0.86 * (1 - (1 - min(t * 1.25, 1)) ** 2)), thin(0.075, 0.008), length_bones=8),
    'dragon-tail': tail(lambda t: (0.08 * math.sin(t * 3), 1.15 * t, -0.86 * (1 - (1 - min(t * 1.4, 1)) ** 2)), thin(0.1, 0.01),
                        length_bones=10, extra=ridges(9, 0.05)),
}


def fox_tails(count=3):
    def build(bm):
        chains = {}
        for k in range(count):
            a = (k - (count - 1) / 2) * (2.2 / max(count, 2))  # fanned out behind
            path = lambda t, a=a: Vector((0.32 * t * math.sin(a), 0.3 * t * math.cos(a) + 0.08, -0.15 * t + 0.35 * t * t))
            tube(bm, [TAIL_BASE + p for p in sample(path, 30)], bushy(0.03, 0.06, 0.018, 0.55), segments=12)
            chains[f'tail{k + 1}'] = [TAIL_BASE + p for p in sample(path, 5)]
        return {'bones': chains}
    return build


TAILS['fox-tails-multiple'] = fox_tails(3)

WING_BASE = 0.11  # the back surface, behind spine_05


def wing_frame(s, k):
    """The joints of one wing (s = 1 left, -1 right; k = size): shoulder, elbow, wrist, four finger tips, body point."""
    S = Vector((s * 0.06, WING_BASE, 0.03))
    E = S + Vector((s * 0.22, 0.07, 0.14)) * k
    W = E + Vector((s * 0.24, 0.03, -0.02)) * k
    tips = [W + Vector((s * x, y, z)) * k for x, y, z in ((0.32, 0.04, 0.3), (0.42, 0.07, 0.02), (0.3, 0.09, -0.25), (0.12, 0.09, -0.42))]
    B = Vector((s * 0.05, WING_BASE + 0.01, -0.28 * k))
    return S, E, W, tips, B


def membrane(k, scallop=0.22):
    def build(bm):
        chains = {}
        for s in SIDES:
            S, E, W, tips, B = wing_frame(s, k)
            outline = []
            pts = tips + [B]
            for i in range(len(pts) - 1):
                outline.append(pts[i])
                mid = (pts[i] + pts[i + 1]) / 2
                outline.append(mid + (W - mid) * scallop)  # the scalloped trailing edge
            outline.append(B)
            vw = bm.verts.new(W)
            ring = [bm.verts.new(p) for p in outline]
            for i in range(len(ring) - 1):
                bm.faces.new((vw, ring[i], ring[i + 1]))
            vs, ve = bm.verts.new(S), bm.verts.new(E)
            vb = ring[-1]
            bm.faces.new((vs, ve, vw))
            bm.faces.new((vs, vw, vb))
            for a, b, r in ((S, E, 0.018), (E, W, 0.014)) + tuple((W, t, 0.008) for t in tips):  # the bones show as struts
                tube(bm, [a + (b - a) * (i / 6) for i in range(7)], taper(r * k, r * k * 0.5), segments=8)
            side = 'l' if s > 0 else 'r'
            chains[f'arm_{side}'] = [S, E, W]
            for j, t in enumerate(tips):
                chains[f'finger{j + 1}_{side}'] = [W, t]
        return {'bones': chains, 'solidify': 0.004, 'idle': 'wing'}
    return build


def feathered(k):
    def build(bm):
        chains = {}
        for s in SIDES:
            S, E, W, tips, B = wing_frame(s, k)
            arm = sample(lambda t: S + (E - S) * min(1, t * 2) + (W - E) * max(0, t * 2 - 1), 14)
            hand_tip = tips[1]
            n = 22
            for i in range(n):  # flight feathers along the arm and hand, longest at the tip
                t = i / (n - 1)
                root = arm[min(int(t * 14), 14)] if t < 0.7 else W + (hand_tip - W) * ((t - 0.7) / 0.3) * 0.5
                length = (0.22 + 0.42 * t ** 1.3) * k
                direction = Vector((s * (0.15 + 1.1 * t ** 2), 0.25, -1.0 + 0.9 * t ** 2))
                blade(bm, root, direction, (0, 1, 0.2), length, 0.035 * k, LEAF, cup=0.1)
            for i in range(14):  # coverts: a shorter row on top
                t = i / 13
                blade(bm, arm[min(int(t * 14), 14)] + Vector((0, -0.005, 0)), Vector((s * (0.1 + 0.6 * t), 0.2, -1)), (0, 1, 0.2),
                      (0.1 + 0.08 * t) * k, 0.03 * k, LEAF, cup=0.1)
            side = 'l' if s > 0 else 'r'
            chains[f'arm_{side}'] = [S, E, W]
            chains[f'hand_{side}'] = [W, hand_tip]
        return {'bones': chains, 'solidify': 0.003, 'idle': 'wing'}
    return build


def insect(bm):
    chains = {}
    for s in SIDES:
        base = Vector((s * 0.04, WING_BASE, 0.05))
        for j, (d, length, width) in enumerate((((s * 1, 0.1, 0.55), 0.42, 0.075), ((s * 1, 0.15, -0.35), 0.33, 0.065))):
            blade(bm, base - Vector((0, 0, 0.06 * j)), d, (0, 1, 0), length, width, LEAF, cup=0.02)
            tipp = base - Vector((0, 0, 0.06 * j)) + Vector(d).normalized() * length
            chains[f'wing{j + 1}_{"l" if s > 0 else "r"}'] = [base - Vector((0, 0, 0.06 * j)), tipp]
    return {'bones': chains, 'solidify': 0.0015, 'idle': 'wing'}


WINGS = {
    'bat-wings': membrane(1.0),
    'dragon-wings': membrane(1.45, 0.16),
    'feathered-wings': feathered(1.0),
    'angelic-wings': feathered(1.3),
    'insect-wings': insect,
}



# --- custom bodies (step 15f; anchor: the pelvis bone; Studio cuts the body below the hips and lifts the character so
# its pelvis sits at the model's waist height: the floor is at z = -WAIST[...]) -------------------------------------
WAIST = {'fish-tail': 0.94, 'snake-body': 0.94, 'horse-body': 1.30, 'spider-body': 1.05}
HIP_W, HIP_D = 0.205, 0.137  # half width and depth of the ring over the cut; Studio scales it to the character's hips


def ellipse(rx, ry, square=lambda t: 2.0):
    """radius(t, a) for tube(): an ellipse rx (first ring axis) by ry, each a function of t; `square` above 2 fills its corners."""
    def r(t, a):
        x, y, n = rx(t), ry(t), square(t)
        return 1.0 / max(1e-6, (abs(math.cos(a)) / x) ** n + (abs(math.sin(a)) / y) ** n) ** (1 / n)
    return r


HIP_SQUARE = 2.8  # hips are squarer than an ellipse (body_fit.SQUARE)


def waist_square(until):
    return lambda t: 2.0 + (HIP_SQUARE - 2.0) * max(0.0, 1 - t / until)


def lerp_pts(pts, t):
    """A point on the smooth path through `pts` (Catmull-Rom), t in 0..1."""
    pts = [Vector(p) for p in pts]
    n = len(pts) - 1
    f = min(t * n, n - 1e-6)
    i = int(f)
    u = f - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]
    return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3)


def smooth(pts):
    return lambda t: lerp_pts(pts, t)


def blend(a, b, t0, t1):
    """a(t) before t0, b(t) after t1, eased in between."""
    def f(t):
        u = max(0.0, min(1.0, (t - t0) / max(1e-6, t1 - t0)))
        u = u * u * (3 - 2 * u)
        return a(t) * (1 - u) + b(t) * u
    return f


def fish_tail(bm):
    """A mermaid's tail: from the hips down to the floor, curving back, ending in a two-lobed fluke."""
    fl = -WAIST['fish-tail']
    pts = [(0, 0, 0.0), (0, 0.0, -0.25), (0, 0.04, -0.52), (0, 0.16, fl + 0.16), (0, 0.48, fl + 0.07), (0, 0.82, fl + 0.12)]
    path = smooth(pts)
    rx = blend(lambda t: HIP_W - 0.02 * t / 0.25, lambda t: 0.19 * (1 - t) ** 0.9 + 0.03, 0.15, 0.45)
    ry = blend(lambda t: HIP_D, lambda t: 0.135 * (1 - t) ** 0.9 + 0.022, 0.15, 0.45)
    tube(bm, sample(path, 48), ellipse(rx, ry, waist_square(0.4)), segments=28, open_start=True)
    end = path(1.0)
    for sx in SIDES:  # flat lobes, spreading sideways and back
        lobe = smooth([end - Vector((0, 0.03, 0)), end + Vector((sx * 0.12, 0.12, 0.01)), end + Vector((sx * 0.3, 0.2, 0.03))])
        tube(bm, sample(lobe, 12), ellipse(lambda t: 0.012, lambda t: 0.1 * math.sin(math.pi * min(0.999, 0.15 + t * 0.85)) ** 0.7 + 0.005),
             segments=12)
    return {'bones': {'tail': sample(path, 6)}, 'idle': 'tip'}


def snake_body(bm):
    """A lamia's snake body: down from the hips to the floor, then a long S-curve along it ending in a thin tip."""
    fl = -WAIST['snake-body']
    pts = [(0, 0, 0.0), (0, 0.0, -0.3), (0, 0.06, -0.6), (0, 0.24, fl + 0.13), (0.05, 0.62, fl + 0.12), (0.42, 0.98, fl + 0.1),
           (0.25, 1.45, fl + 0.08), (-0.28, 1.62, fl + 0.06), (-0.62, 1.3, fl + 0.05), (-0.55, 0.92, fl + 0.06)]
    path = smooth(pts)
    rx = blend(lambda t: HIP_W - 0.02 * t / 0.12, lambda t: 0.185 * (1 - t) ** 0.8 + 0.012, 0.06, 0.2)
    ry = blend(lambda t: HIP_D, lambda t: 0.145 * (1 - t) ** 0.8 + 0.012, 0.06, 0.2)
    tube(bm, sample(path, 90), ellipse(rx, ry, waist_square(0.2)), segments=28, open_start=True)
    return {'bones': {'tail': sample(path, 10)}, 'idle': 'tip'}


def horse_body(bm):
    """A centaur's horse body: the human waist rises from the top of the horse's chest, which reaches out in front;
    barrel, four legs with hooves (slot 1), a long tail."""
    fl = -WAIST['horse-body']
    tube(bm, sample(smooth([(0, 0, 0.0), (0, 0.0, -0.08), (0, 0.02, -0.16)]), 6),
         ellipse(lambda t: HIP_W + 0.03 * t, lambda t: HIP_D + 0.04 * t, waist_square(1.5)), segments=28, open_start=True)  # waist into the back
    prof = lambda t: (math.sin(math.pi * min(1.0, 0.04 + t * 0.92)) ** 0.42)
    tube(bm, sample(smooth([(0, -0.38, -0.36), (0, 0.05, -0.31), (0, 0.55, -0.29), (0, 0.98, -0.27)]), 30),
         ellipse(lambda t: 0.3 * prof(t), lambda t: 0.25 * prof(t) * (1 - 0.08 * t)), segments=22)  # chest and barrel
    spots = ((0.12, -0.16, False), (-0.12, -0.16, False), (0.13, 0.8, True), (-0.13, 0.8, True))
    for x, y, hind in spots:
        if hind:
            leg = [(x, y, -0.4), (x, y - 0.06, -0.72), (x, y + 0.1, fl + 0.42), (x, y + 0.04, fl + 0.12)]
        else:
            leg = [(x, y, -0.48), (x, y - 0.03, -0.82), (x, y + 0.0, fl + 0.32), (x, y - 0.01, fl + 0.12)]
        r = lambda t, a: 0.1 * (1 - t) ** 1.6 + 0.032 + 0.01 * max(0.0, (t - 0.85) / 0.15)
        tube(bm, sample(smooth(leg), 20), r, segments=12)
    legs = set(bm.faces)
    for x, y, hind in spots:  # hooves
        yy = y + 0.04 if hind else y - 0.01
        tube(bm, [Vector((x, yy, fl + 0.12)), Vector((x, yy - 0.005, fl + 0.05)), Vector((x, yy - 0.01, fl + 0.004))],
             lambda t, a: 0.045 + 0.018 * t, segments=12)
    for f in bm.faces:
        f.material_index = 1 if f not in legs else 0
    tube(bm, sample(smooth([(0, 1.02, -0.14), (0, 1.15, -0.27), (0, 1.22, -0.57), (0, 1.2, -0.87)]), 20),
         bushy(0.03, 0.085, 0.02, peak=0.4), segments=12)                                    # tail (slot 0)
    return {'slots': 2}


HORSE_LEGS = {  # (x, y, hind) of each leg; +X is the character's left
    'leg_fl': (0.12, -0.16, False), 'leg_fr': (-0.12, -0.16, False), 'leg_hl': (0.13, 0.8, True), 'leg_hr': (-0.13, 0.8, True)}


def horse_body_rigged(bm):
    """Asset (step 15a, ADR 061): the horse body with its own four-legged skeleton (spine, four legs, tail) and no
    motion of its own; Studio gives it the reference pony's idle through Unreal's IK Retargeter."""
    horse_body(bm)
    fl = -WAIST['horse-body']
    bones = {'spine': [(0, -0.38, -0.33), (0, 0.05, -0.3), (0, 0.55, -0.28), (0, 0.98, -0.26)],
             'waist': [(0, 0.02, -0.3), (0, 0.01, -0.12), (0, 0.0, 0.0)]}
    for name, (x, y, hind) in HORSE_LEGS.items():
        bones[name] = ([(x, y, -0.4), (x, y - 0.06, -0.72), (x, y + 0.1, fl + 0.42), (x, y + 0.04, fl + 0.004)] if hind else
                       [(x, y, -0.48), (x, y - 0.03, -0.82), (x, y, fl + 0.32), (x, y - 0.01, fl + 0.004)])
    bones['tail'] = [(0, 1.02, -0.14), (0, 1.15, -0.27), (0, 1.22, -0.57), (0, 1.2, -0.87)]
    parents = {'leg_fl': 'spine_01', 'leg_fr': 'spine_01', 'leg_hl': 'spine_03', 'leg_hr': 'spine_03', 'tail': 'spine_03'}
    return {'slots': 2, 'bones': bones, 'parents': parents, 'idle': None, 'armature': 'Armature'}


def quadruped_ref(bm):
    """Asset (step 15a): a small pony that only carries the standing idle every four-legged body shares. Its bones
    differ from the horse body's on purpose (two per leg, two in the back, four in the tail, other lengths): the
    chains are matched by name, so the idle reaches any body whose chains have the same names."""
    fl = -1.0
    prof = lambda t: math.sin(math.pi * min(1.0, 0.04 + t * 0.92)) ** 0.45
    tube(bm, sample(smooth([(0, -0.32, -0.45), (0, 0.15, -0.43), (0, 0.62, -0.42)]), 24),
         ellipse(lambda t: 0.2 * prof(t), lambda t: 0.18 * prof(t)), segments=18)                          # barrel
    tube(bm, sample(smooth([(0, -0.28, -0.4), (0, -0.45, -0.15), (0, -0.62, -0.14)]), 12), lambda t, a: 0.08 - 0.02 * t,
         segments=12)                                                                                    # neck and head
    bones = {'spine': [(0, -0.32, -0.44), (0, 0.15, -0.43), (0, 0.62, -0.42)],
             'tail': [(0, 0.62, -0.4), (0, 0.72, -0.5), (0, 0.78, -0.65), (0, 0.8, -0.8), (0, 0.8, -0.92)]}
    for name, (x, y) in {'leg_fl': (0.1, -0.15), 'leg_fr': (-0.1, -0.15), 'leg_hl': (0.1, 0.45), 'leg_hr': (-0.1, 0.45)}.items():
        bones[name] = [(x, y, -0.55), (x, y, -0.78), (x, y, fl + 0.02)]
        tube(bm, [Vector(p) for p in bones[name]], lambda t, a: 0.05 - 0.02 * t, segments=10)
    tube(bm, [Vector(p) for p in bones['tail']], lambda t, a: 0.03, segments=8)
    parents = {'leg_fl': 'spine_01', 'leg_fr': 'spine_01', 'leg_hl': 'spine_02', 'leg_hr': 'spine_02', 'tail': 'spine_02'}
    return {'bones': bones, 'parents': parents, 'idle': 'quadruped', 'armature': 'Armature'}


def spider_body(bm):
    """An arachne's spider half: the hips flow into the front body; a large abdomen behind; eight jointed legs."""
    fl = -WAIST['spider-body']
    tube(bm, sample(smooth([(0, 0, 0.0), (0, 0.03, -0.1), (0, 0.1, -0.2)]), 8),
         ellipse(lambda t: HIP_W + 0.04 * t, lambda t: HIP_D + 0.05 * t, waist_square(1.5)), segments=28, open_start=True)
    prof = lambda t: math.sin(math.pi * min(1.0, 0.03 + t * 0.94)) ** 0.5
    tube(bm, sample(smooth([(0, -0.02, -0.26), (0, 0.3, -0.27), (0, 0.6, -0.25)]), 20),
         ellipse(lambda t: 0.2 * prof(t), lambda t: 0.26 * prof(t)), segments=20)               # front body
    tube(bm, sample(smooth([(0, 0.58, -0.2), (0, 0.95, -0.1), (0, 1.45, 0.0)]), 24),
         ellipse(lambda t: 0.36 * prof(t), lambda t: 0.4 * prof(t)), segments=22)               # abdomen
    for sx in SIDES:
        for k, (y0, yk, yf) in enumerate(((0.05, -0.2, -0.75), (0.18, 0.05, -0.25), (0.32, 0.42, 0.55), (0.46, 0.8, 1.15))):
            x0, xk, xf = sx * 0.22, sx * (0.6 + 0.05 * (k in (1, 2))), sx * (1.0 + 0.1 * (k in (1, 2)))
            leg = [(x0, y0, -0.28), (xk * 0.8, (y0 + yk) / 2, 0.05), (xk, yk, 0.28), (xf * 0.92, yf * 0.95, fl + 0.35), (xf, yf, fl + 0.01)]
            tube(bm, sample(smooth(leg), 30), lambda t, a: 0.048 * (1 - t) ** 0.8 + 0.01, segments=10)
    return {}


def hoof(bm):
    """A cloven hoof in place of the foot (origin: the ankle; the floor is 8.5 cm below)."""
    for sx in SIDES:  # two toes
        tube(bm, [Vector((sx * 0.018, -0.01, 0.05)), Vector((sx * 0.02, -0.03, -0.02)), Vector((sx * 0.022, -0.06, -0.082))],
             ellipse(lambda t: 0.024 + 0.008 * t, lambda t: 0.034 + 0.016 * t), segments=12)
    tube(bm, [Vector((0, 0.0, 0.07)), Vector((0, -0.01, 0.0))], lambda t, a: 0.05, segments=16)  # pastern over the cut


def talon(bm):
    """A bird's foot: scaly shank, three toes forward and one back, each with a hooked claw."""
    tube(bm, [Vector((0, 0, 0.07)), Vector((0, -0.005, 0.0)), Vector((0, -0.01, -0.06))], lambda t, a: 0.042 - 0.012 * t, segments=14)
    for d in ((0.06, -0.15), (0.0, -0.18), (-0.06, -0.15), (0.0, 0.09)):
        tip = Vector((d[0], d[1], -0.08))
        toe = smooth([(0, -0.01, -0.062), (d[0] * 0.5, d[1] * 0.5, -0.074), tip])
        tube(bm, sample(toe, 8), lambda t, a: 0.016 - 0.006 * t, segments=10)
        out = (tip - Vector((0, 0, -0.08))).normalized() if tip.xy.length > 0 else Vector((0, -1, 0))
        claw = smooth([tip, tip + out * 0.025 + Vector((0, 0, 0.004)), tip + out * 0.04 - Vector((0, 0, 0.004))])
        tube(bm, sample(claw, 6), lambda t, a: 0.009 * (1 - t) + 0.001, segments=8)


def root_feet(bm):
    """Roots in place of the feet: a woody stump from the ankle splitting into roots that spread over the floor."""
    tube(bm, [Vector((0, 0, 0.07)), Vector((0, -0.01, -0.03))], lambda t, a: 0.048 + 0.012 * t, segments=14)
    for k in range(7):
        ang = 2 * math.pi * k / 7 + 0.3
        d = Vector((math.cos(ang), math.sin(ang) - 0.25, 0))
        reach = 0.16 + 0.07 * ((k * 37) % 5) / 4
        root = smooth([(0, -0.01, -0.02), tuple(d * 0.05 + Vector((0, 0, -0.06))), tuple(d * reach * 0.6 + Vector((0, 0, -0.08))),
                       tuple(d * reach + Vector((0, 0, -0.083)))])
        tube(bm, sample(root, 12), lambda t, a: 0.022 * (1 - t) ** 0.8 + 0.003, segments=8)


# Arm wings (harpy): rows of feathers along each arm, in three pieces that each follow their own bone. Each piece is
# made in its segment's frame: +X from the joint to the next one (ARM_REF metres long; Studio stretches X to the real
# segment), +Y behind the arm, +Z up. Made for the left arm; Studio mirrors it for the right.
ARM_REF = {'upper': 0.28, 'lower': 0.25, 'hand': 0.17}
FEATHER = lambda u: math.sin(math.pi * min(0.999, 0.08 + u * 0.92)) ** 0.5 * (1 - 0.45 * u)


def feathers(seg, count, length, width, spread):
    """`count` feathers rooted along the segment's back edge; length(x) and direction spread(x) vary along it."""
    L = ARM_REF[seg]

    def build(bm):
        for i in range(count):
            x = L * (i + 0.5) / count
            d = Vector(spread(x / L)).normalized()
            blade(bm, (x, 0.03 + 0.004 * (i % 2), -0.012), d, (0, 1, 0), length(x / L), width, FEATHER, cup=0.06, nu=8, nv=4)
        return {'solidify': 0.002}
    return build


# Goat legs (satyr): from the middle of the thigh, a shaggy leg with the knee forward, the hock back, a thin shank and a
# cloven hoof (slot 1). Origin: the middle of the thigh where the fur begins; made for the left leg. Studio scales it to
# the character's thigh (THIGH_W, THIGH_D: half width and depth there) and height (the floor is LEG_TOP down).
LEG_TOP, THIGH_W, THIGH_D = 0.78, 0.085, 0.088


def goat_leg(bm):
    rnd = random.Random(7)
    fl = -LEG_TOP
    path = smooth([(0, 0, 0), (0, -0.02, -0.13), (0, -0.055, -0.28), (0, 0.03, -0.42), (0, 0.13, -0.53), (0, 0.075, -0.65), (0, 0.035, fl + 0.075)])
    rx = smooth([(THIGH_W, 0, 0), (0.082, 0, 0), (0.066, 0, 0), (0.05, 0, 0), (0.034, 0, 0), (0.026, 0, 0), (0.031, 0, 0)])
    ry = smooth([(THIGH_D, 0, 0), (0.09, 0, 0), (0.078, 0, 0), (0.058, 0, 0), (0.04, 0, 0), (0.027, 0, 0), (0.033, 0, 0)])
    n = 40
    ring = [(Vector(path(i / n)), rx(i / n).x, ry(i / n).x) for i in range(n + 1)]
    # rings laid flat, turning with the leg only half, so the first one lies on the thigh
    seg, rows = 20, []
    for i, (p, x, y) in enumerate(ring):
        tan = (ring[min(i + 1, n)][0] - ring[max(i - 1, 0)][0]).normalized()
        lean = Vector((0, -tan.z, tan.y)).lerp(Vector((0, 1, 0)), max(0.0, 1 - i / 8)).normalized()
        rows.append([bm.verts.new(p + Vector((math.cos(a) * x, 0, 0)) + lean * math.sin(a) * y) for a in (2 * math.pi * k / seg for k in range(seg))])
    for i in range(n):
        for k in range(seg):
            bm.faces.new((rows[i][k], rows[i][(k + 1) % seg], rows[i + 1][(k + 1) % seg], rows[i + 1][k]))
    # locks of fur, lying down along the leg; long at the thigh and the back of the hock, short on the shank
    spots = [(rnd.uniform(0.0, 0.035), 2 * math.pi * (k + rnd.random() * 0.8) / 46) for k in range(46)]
    spots += [(0.03 + 0.93 * (k + rnd.random()) / 420, rnd.uniform(0, 2 * math.pi)) for k in range(420)]
    for t, a in spots:
        p, x, y = Vector(path(t)), rx(t).x, ry(t).x
        down = (Vector(path(min(1.0, t + 0.03))) - Vector(path(max(0.0, t - 0.03)))).normalized()
        lean = Vector((0, -down.z, down.y)).lerp(Vector((0, 1, 0)), max(0.0, 1 - t * 5)).normalized()
        out = (Vector((math.cos(a) / x, 0, 0)) + lean * math.sin(a) / y).normalized()
        root = p + Vector((math.cos(a) * x, 0, 0)) + lean * math.sin(a) * y
        size = (1.0 if t < 0.55 else 0.75 if t < 0.72 else 0.42) * rnd.uniform(0.75, 1.25)
        lock = 0.075 * size
        side = down.cross(out) * rnd.uniform(-0.3, 0.3)
        pts = [root - out * 0.004, root + (down + side * 0.4) * lock * 0.4 + out * 0.005 * size,
               root + (down + side) * lock * 0.8 + out * 0.007 * size, root + (down + side) * lock * 1.15 + out * 0.004]
        tube(bm, sample(smooth(pts), 6), taper(0.0105 * size, 0.0006, 0.8), segments=6)
    fur = set(bm.faces)
    for sx in SIDES:  # cloven hoof
        tube(bm, [Vector((sx * 0.017, 0.03, fl + 0.08)), Vector((sx * 0.019, 0.012, fl + 0.035)), Vector((sx * 0.021, -0.018, fl + 0.003))],
             ellipse(lambda t: 0.022 + 0.007 * t, lambda t: 0.03 + 0.016 * t), segments=14)
    for f in bm.faces:
        f.material_index = 0 if f in fur else 1
    return {'slots': 2}


# --- face parts (M15 15i): made around a face bone, -Y forward, for a head with eyes 6 cm apart --------------------

def muzzle(bm):  # anchor: nose tip. An animal snout: an egg shape narrowing to the front, its back sunk into the face
    cy, cz, ax, ay, az = -0.022, -0.026, 0.032, 0.052, 0.036
    made = bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=1.0)
    for v in made['verts']:
        x, y, z = v.co
        narrow = 1 - 0.38 * max(0.0, -y)  # the front half narrows towards the tip
        top = 1 - 0.12 * max(0.0, -y) * (1 if z > 0 else 0)  # and its top slopes down a little
        v.co = Vector((x * ax * narrow, cy + y * ay, cz + z * az * narrow * top))
    for s in SIDES:  # nostrils: small bumps on the front
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.0042,
                                   matrix=Matrix.Translation((s * 0.008, cy - ay + 0.004, cz + 0.008)))


def beak(bm):  # anchor: nose tip. A hooked upper beak and a shorter lower one
    tube(bm, sample(smooth([(0, 0.03, -0.008), (0, -0.01, -0.006), (0, -0.045, -0.016), (0, -0.058, -0.036)]), 20),
         ellipse(lambda t: 0.026 * (1 - t) ** 0.9 + 0.002, lambda t: 0.022 * (1 - t) ** 0.9 + 0.002), segments=18)
    tube(bm, sample(smooth([(0, 0.025, -0.04), (0, -0.01, -0.042), (0, -0.04, -0.044)]), 14),
         ellipse(lambda t: 0.021 * (1 - t) ** 0.9 + 0.0015, lambda t: 0.012 * (1 - t) + 0.0015), segments=16)


def whiskers(bm):  # anchor: nose tip. Three long whiskers on each cheek
    for s in SIDES:
        for k, (dz, droop) in enumerate(((0.002, -0.004), (-0.006, -0.012), (-0.014, -0.022))):
            pts = [(s * 0.016, 0.006, -0.012 + dz), (s * 0.05, 0.004 - 0.004 * k, -0.012 + dz + droop * 0.3),
                   (s * 0.095, 0.014, -0.012 + dz + droop)]
            tube(bm, sample(smooth(pts), 14), taper(0.0008, 0.0002), segments=6)


def mandibles(bm):  # anchor: lower lip. Two insect pincers at the corners of the mouth, curving in
    for s in SIDES:
        pts = [(s * 0.022, 0.01, 0.004), (s * 0.033, -0.012, -0.002), (s * 0.024, -0.034, -0.006), (s * 0.008, -0.04, -0.006)]
        tube(bm, sample(smooth(pts), 18), taper(0.007, 0.0012, 0.8), segments=12)


def antennae(bm):  # anchor: forehead. Two feelers with bones; the tips sway
    chains = {}
    for s, name in ((1, 'antL'), (-1, 'antR')):
        pts = [(s * 0.012, 0.004, 0.012), (s * 0.02, -0.004, 0.06), (s * 0.042, -0.022, 0.115), (s * 0.06, -0.05, 0.14)]
        path = sample(smooth(pts), 24)
        tube(bm, path, lambda t, a: 0.0028 * (1 - t) + 0.0011 + 0.0016 * math.exp(-((t - 0.97) / 0.03) ** 2), segments=10)
        chains[name] = sample(smooth(pts), 5)
    return {'bones': chains, 'idle': 'tip'}


def compound_eye(bm):  # pair on the eye bone (left; mirrored): a faceted dome over the eye
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.0175,
                               matrix=Matrix.Translation((0.002, -0.008, 0.001)) @ Matrix.Diagonal((1.25, 0.95, 1.15, 1.0)))
    return {'flat': True}


def spider_eyes(bm):  # anchor: forehead. Small glossy eyes above the brows, in two pairs
    for x, y, z, r in ((0.011, -0.01, 0.006, 0.0068), (0.027, -0.006, -0.001, 0.0052)):
        for s in SIDES:
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation((s * x, y, z)))


def fangs(bm):  # anchor: upper lip. Long canines over the lower lip
    for s in SIDES:
        tube(bm, sample(smooth([(s * 0.0125, 0.001, 0.002), (s * 0.0128, -0.004, -0.009), (s * 0.0115, -0.004, -0.02)]), 12),
             taper(0.0036, 0.0004, 1.2), segments=10)


def leaf_hair(bm):  # anchor: forehead. Leaves laid over the scalp down to the hairline, with a few blossoms (slot 1)
    rnd = random.Random(7)
    centre, rad = Vector((0, 0.08, 0.02)), Vector((0.08, 0.1, 0.1))
    n = 760
    roots = []
    for i in range(n):  # even spread over a sphere (golden angle), mapped onto the skull
        z = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - z * z)
        a = i * math.pi * (3 - math.sqrt(5))
        d = Vector((r * math.cos(a), r * math.sin(a), z))
        p = Vector((centre.x + d.x * rad.x, centre.y + d.y * rad.y, centre.z + d.z * rad.z))
        back = d.y  # -1 at the face, +1 at the back of the head
        hairline = 0.06 - 0.09 * (back + 1) if back < 0 else -0.03 - 0.08 * back
        if p.z - 0.0 < hairline:
            continue
        normal = Vector((d.x / rad.x, d.y / rad.y, d.z / rad.z)).normalized()
        roots.append((p + normal * 0.004, normal))
    for p, normal in roots:
        down = Vector((rnd.uniform(-0.25, 0.25), 0.45, -1.0))
        along = (down - normal * down.dot(normal)).normalized() if abs(normal.z) < 0.97 else Vector((0, 1, 0))
        along = (along + normal * 0.1).normalized()
        blade(bm, p, along, normal, rnd.uniform(0.05, 0.075), rnd.uniform(0.014, 0.019), LEAF, cup=0.25, nu=8, nv=4)
    leaves = set(bm.faces)
    for k in range(14):  # blossoms: five petals round a point, here and there
        p, normal = roots[(k * 53 + 11) % len(roots)]
        side = normal.orthogonal().normalized()
        for j in range(5):
            ang = j * 2 * math.pi / 5
            dirn = (side * math.cos(ang) + normal.cross(side) * math.sin(ang)).normalized()
            blade(bm, p + normal * 0.006, dirn, normal, 0.014, 0.007, ROUND, cup=0.3, nu=5, nv=3)
    for f in bm.faces:
        f.material_index = 0 if f in leaves else 1
    return {'solidify': 0.0012, 'slots': 2}


def extra_arms(bm):  # anchor: spine_03 (lower ribs). A second, thinner pair of insect arms, bent forward, that move
    chains = {}
    for s, name in ((1, 'armL'), (-1, 'armR')):
        shoulder = Vector((s * 0.12, 0.01, 0.09))
        elbow = Vector((s * 0.27, -0.03, -0.08))
        wrist = Vector((s * 0.2, -0.27, -0.04))
        tip = Vector((s * 0.12, -0.34, 0.0))
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.04, matrix=Matrix.Translation(shoulder))
        tube(bm, sample(lambda t: shoulder.lerp(elbow, t), 8), taper(0.034, 0.024), segments=12)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.028, matrix=Matrix.Translation(elbow))
        tube(bm, sample(lambda t: elbow.lerp(wrist, t), 8), taper(0.024, 0.016), segments=12)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.019, matrix=Matrix.Translation(wrist))
        tube(bm, sample(smooth([wrist, wrist.lerp(tip, 0.5) + Vector((0, 0, 0.014)), tip]), 10), taper(0.016, 0.002), segments=10)
        chains[name] = [shoulder, elbow, wrist, tip]
    return {'bones': chains, 'idle': 'arm'}


def flame_hair(bm):  # anchor: forehead. Tongues of fire rising from the scalp, swept up and back, longest at the crown
    rnd = random.Random(3)
    centre, rad = Vector((0, 0.08, 0.02)), Vector((0.075, 0.095, 0.095))
    n = 150
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - z * z)
        a = i * math.pi * (3 - math.sqrt(5))
        d = Vector((r * math.cos(a), r * math.sin(a), z))
        back = d.y
        if z < (0.35 if back < 0 else 0.05):  # only the scalp
            continue
        p = Vector((centre.x + d.x * rad.x, centre.y + d.y * rad.y, centre.z + d.z * rad.z))
        normal = Vector((d.x / rad.x, d.y / rad.y, d.z / rad.z)).normalized()
        length = rnd.uniform(0.07, 0.11) * (0.6 + 0.7 * z)
        up = (normal * 0.6 + Vector((0, 0.35, 1.0))).normalized()
        sway = Vector((rnd.uniform(-1, 1), rnd.uniform(-0.5, 0.5), 0)) * 0.012
        pts = [p - normal * 0.006, p + up * length * 0.35 + sway, p + up * length * 0.7 - sway,
               p + up * length + Vector((0, 0.02, 0)) + sway * 1.5]
        tube(bm, sample(smooth(pts), 10), taper(rnd.uniform(0.011, 0.016), 0.0004, 0.7), segments=8)
    return {}


FACE = {'muzzle': muzzle, 'beak': beak, 'whiskers': whiskers, 'mandibles': mandibles, 'antennae': antennae,
        'compound-eyes': compound_eye, 'extra-eyes': spider_eyes, 'fangs': fangs, 'leaf-hair': leaf_hair,
        'extra-arms': extra_arms, 'flame-hair': flame_hair}


BODIES = {'fish-tail': fish_tail, 'snake-body': snake_body, 'horse-body': horse_body, 'spider-body': spider_body,
          'hooves': hoof, 'talons': talon, 'root-feet': root_feet, 'digitigrade-legs': goat_leg,
          # coverts on the upper arm, secondaries on the forearm, long primaries past the hand
          'arm-wings-upper': feathers('upper', 11, lambda u: 0.15 + 0.08 * u, 0.05, lambda u: (0.12, 0.35, -1.0)),
          'arm-wings-lower': feathers('lower', 11, lambda u: 0.26 + 0.08 * u, 0.055, lambda u: (0.2 + 0.3 * u, 0.35, -1.0)),
          'arm-wings-hand': feathers('hand', 8, lambda u: 0.34 + 0.1 * u, 0.05, lambda u: (0.6 + 1.4 * u, 0.3, -1.0))}


PARTS = {
    'ram-horns': ram, 'bull-horns': bull, 'demon-horns': demon, 'dragon-horns': dragon, 'oni-horns': oni,
    'antlers': antlers, 'unicorn-horn': unicorn, 'halo': halo, 'mushroom-cap': mushroom, 'tusks': tusks,
    'claws': claw, 'fins': fin, 'visible-core': core,
    **EARS,
    **TAILS,
    **WINGS,
    **BODIES,
    **FACE,
    **make_heads.PARTS,
}

def write_shared(name, ear):
    """Asset (step 15a): long elf ears on MetaHuman's own body skeleton, weighted to `head`, so Studio can let them
    follow the body like clothing (leader pose). The skeleton comes from <ref>/mh_body_ref.fbx, which Studio exports
    from a MetaHuman body (never committed); mh_body_ref.json holds the same bones' positions in Unreal (cm) and where
    the ears sit relative to the head. <ref> is $INKWRIGHT_MH_REF, or the output folder."""
    ref_dir = os.environ.get('INKWRIGHT_MH_REF', OUT)
    with open(os.path.join(ref_dir, 'mh_body_ref.json')) as f:
        data = json.load(f)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(ref_dir, 'mh_body_ref.fbx'))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for o in [o for o in bpy.data.objects if o.type != 'ARMATURE']:
        bpy.data.objects.remove(o)
    # work in centimetres with the armature's own turn and scale applied to its bones: the FBX export then writes no
    # object transform the ear mesh could miss, and no bone carries a scale
    bpy.context.scene.unit_settings.scale_length = 0.01
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if arm.data.bones['head'].head_local.length < 10:  # still metres
        arm.scale = (100.0, 100.0, 100.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Unreal component space (cm) -> this file's world space: the axis order, signs and scale that fit the bones best
    pairs = [(Vector(data['ref'][b]), arm.matrix_world @ arm.data.bones[b].head_local) for b in data['ref'] if b in arm.data.bones]
    best = None
    for perm in itertools.permutations(range(3)):
        for signs in itertools.product((1, -1), repeat=3):
            m = lambda u, perm=perm, signs=signs: Vector([signs[i] * u[perm[i]] for i in range(3)])
            den = sum(m(u).dot(m(u)) for u, _ in pairs)
            s = sum(m(u).dot(b) for u, b in pairs) / max(den, 1e-9)
            err = sum((m(u) * s - b).length_squared for u, b in pairs)
            if best is None or err < best[0]:
                best = (err, m, s)
    _, m, s = best
    head = Vector(data['ref']['head'])
    to_arm = arm.matrix_world.inverted()  # the mesh is a plain child of the armature: vertices in its space
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for side, mirror in (('l', 1), ('r', -1)):
        part = bmesh.new()
        ear(part)
        at = head + Vector(data['ears'][side])
        for vtx in part.verts:  # this script's space (m; +X left, +Y back) -> Unreal (cm; +Y is the front)
            p = vtx.co
            vtx.co = to_arm @ (m(at + Vector((mirror * p.x * 100, -p.y * 100, p.z * 100))) * s)
        if mirror < 0:
            bmesh.ops.reverse_faces(part, faces=part.faces)
        tmp = bpy.data.meshes.new('tmp')
        part.to_mesh(tmp)
        part.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new('thick', 'SOLIDIFY')
    mod.thickness = 0.3 * s / max(arm.matrix_world.to_scale())  # 3 mm, like the built-in ears (armature space)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj.vertex_groups.new(name='head').add(list(range(len(mesh.vertices))), 1.0, 'REPLACE')
    obj.parent = arm
    obj.modifiers.new('rig', 'ARMATURE').object = arm
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, name + '.fbx'), use_selection=False, add_leaf_bones=False,
                             apply_scale_options='FBX_SCALE_NONE', mesh_smooth_type='FACE', bake_anim=False)
    print('wrote', name, 'fit error', round(best[0], 6))


# Assets (step 15a, ADR 061): models that go through Inkwright's asset registry (electron/studio/assets.cjs) instead
# of <project>/Parts; made only when asked for by name.
ASSETS = {'horse-body-rigged': horse_body_rigged, 'quadruped-ref': quadruped_ref}
SHARED = {'elf-ears-shared': EARS['long-elf-ears']}

for pid, build in PARTS.items():
    if not ONLY or pid in ONLY:
        write(pid, build)
for pid, build in ASSETS.items():
    if pid in ONLY:
        write(pid, build)
for pid, build in SHARED.items():
    if pid in ONLY:
        write_shared(pid, build)
print('parts written to', OUT)
