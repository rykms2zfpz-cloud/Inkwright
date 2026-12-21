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
    extra = build(bm) or {}
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if extra.get('solidify'):  # thin shells (ears) get their thickness here
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new('thick', 'SOLIDIFY')
        mod.thickness = extra['solidify']
        mod.offset = 0
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in mesh.polygons:
        poly.use_smooth = True
    moving = bool(extra.get('bones'))
    if moving:
        rig(obj, extra['bones'], extra.get('idle', 'tail'))
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, name + '.fbx'), use_selection=False,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE',
                             add_leaf_bones=False, use_armature_deform_only=True, bake_anim=moving,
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


def rig(obj, chains, kind='tail'):
    """Tails, wings and ears get bones and a looping idle motion: a root at the anchor and one chain of bones per entry
    of `chains` ({name: [joint points]}). Each vertex follows its two nearest bones."""
    arm_data = bpy.data.armatures.new(obj.name + '_rig')
    arm = bpy.data.objects.new(obj.name + '_rig', arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    root = arm_data.edit_bones.new('root')
    root.head, root.tail = Vector((0, 0, 0)), Vector((0, 0, 0.02))
    segs = []
    ends = {}  # where each chain ends: a chain that starts there (fingers at a wrist) hangs from it and moves with it
    for cname, joints in chains.items():
        parent = next((bone for end, bone in ends.items() if (Vector(end) - Vector(joints[0])).length < 1e-3), root)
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
    idle(arm, kind)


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



PARTS = {
    'ram-horns': ram, 'bull-horns': bull, 'demon-horns': demon, 'dragon-horns': dragon, 'oni-horns': oni,
    'antlers': antlers, 'unicorn-horn': unicorn, 'halo': halo, 'mushroom-cap': mushroom, 'tusks': tusks,
    'claws': claw, 'fins': fin, 'visible-core': core,
    **EARS,
    **TAILS,
    **WINGS,
}

for pid, build in PARTS.items():
    if not ONLY or pid in ONLY:
        write(pid, build)
print('parts written to', OUT)
