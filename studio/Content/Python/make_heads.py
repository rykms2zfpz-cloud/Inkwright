"""Whole animal heads for make_parts.py (step 5.6, ADR 101): a reptile (lizardfolk, kobold), a bull (minotaur) and a wolf.
They take the place of the MetaHuman's head from the neck up. Each is made of simple shapes that are melted into one skin
(voxel remesh and smoothing); the mouth, nostrils and eye sockets are then pressed in, and fur is laid on in locks.

Origin: the forehead bone, metres, -Y is the front, for a head with eyes 6 cm apart: horns and animal ears, which are placed
from the same bone, sit right on them. Two models per head: the skin, and `<id>-face` with the eyes, so that scales can be
drawn on the skin alone."""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

SIDES = (1, -1)
VOXEL = 0.0026

# Shapes: ('ball', centre, radii) or ('limb', from, to, radius there, radius there, flatness (z / x)). x != 0 is mirrored.
HEADS = {
    'reptile': {
        'shapes': [('ball', (0, 0.1, -0.018), (0.07, 0.1, 0.058)), ('limb', (0, 0.07, -0.026), (0, -0.108, -0.066), 0.064, 0.042, 0.56),
                   ('limb', (0, 0.09, -0.075), (0, -0.1, -0.096), 0.06, 0.037, 0.46), ('ball', (0, -0.112, -0.063), (0.038, 0.026, 0.023)),
                   ('limb', (0.046, 0.06, 0.012), (0.034, -0.005, 0.004), 0.021, 0.016, 0.75), ('limb', (0.024, -0.02, -0.026), (0.014, -0.115, -0.05), 0.013, 0.01, 1.0),
                   ('ball', (0.05, 0.08, -0.07), (0.037, 0.052, 0.038)), ('limb', (0, 0.17, 0.0), (0, 0.19, -0.2), 0.02, 0.028, 1.0),
                   ('limb', (0, 0.11, -0.05), (0, 0.128, -0.215), 0.076, 0.074, 1.0)],
        'mouth': ([(0.06, -0.071), (0.01, -0.088), (-0.05, -0.0795), (-0.11, -0.0835), (-0.15, -0.079)], 0.0055),
        'nostrils': ((0.018, -0.13, -0.048), 0.0042, 0.006), 'eye': ((0.0445, 0.022, -0.011), 0.0165, 'slit'),
        'smooth': 12, 'fur': None},
    'bull': {
        'shapes': [('ball', (0, 0.1, 0.0), (0.078, 0.092, 0.085)), ('limb', (0, 0.05, -0.005), (0, -0.1, -0.098), 0.068, 0.045, 0.86),
                   ('ball', (0, -0.112, -0.107), (0.052, 0.034, 0.038)), ('limb', (0, 0.085, -0.09), (0, -0.085, -0.138), 0.056, 0.03, 0.8),
                   ('limb', (0.05, 0.03, 0.012), (0.045, -0.012, -0.004), 0.021, 0.016, 0.8), ('ball', (0.05, 0.06, -0.085), (0.032, 0.05, 0.046)),
                   ('ball', (0, 0.04, 0.045), (0.055, 0.05, 0.035)), ('limb', (0, 0.12, -0.05), (0, 0.128, -0.215), 0.085, 0.088, 1.0)],
        'mouth': ([(0.02, -0.112), (-0.03, -0.122), (-0.08, -0.133), (-0.12, -0.137), (-0.15, -0.134)], 0.0045),
        'nostrils': ((0.027, -0.142, -0.1), 0.0085, 0.009), 'eye': ((0.053, 0.014, -0.024), 0.0165, 'bar'),
        'pad': ((0, -0.15, -0.102), (0.047, 0.026, 0.028)), 'smooth': 14, 'fur': (0.012, 0.0036, 3000, 0.036),
        'ears': ((0.074, 0.075, 0.012), (1.0, 0.25, -0.12), 0.105, 0.032)},
    'wolf': {
        'shapes': [('ball', (0, 0.1, 0.0), (0.076, 0.092, 0.085)), ('limb', (0, 0.04, -0.025), (0, -0.095, -0.064), 0.05, 0.024, 0.9),
                   ('limb', (0, 0.075, -0.075), (0, -0.08, -0.094), 0.045, 0.017, 0.85), ('ball', (0, -0.107, -0.058), (0.017, 0.014, 0.014)),
                   ('limb', (0.033, 0.035, 0.018), (0.024, -0.012, 0.002), 0.019, 0.013, 0.8), ('ball', (0.053, 0.07, -0.05), (0.034, 0.048, 0.05)),
                   ('limb', (0, 0.115, -0.05), (0, 0.128, -0.215), 0.08, 0.082, 1.0)],
        'mouth': ([(0.035, -0.074), (0.0, -0.0835), (-0.04, -0.081), (-0.085, -0.0815), (-0.13, -0.0775)], 0.0042),
        'nostrils': ((0.0085, -0.1205, -0.057), 0.0033, 0.004), 'eye': ((0.034, 0.001, -0.0125), 0.0125, 'round'),
        'pad': ((0, -0.122, -0.054), (0.017, 0.015, 0.013)), 'smooth': 11, 'fur': (0.014, 0.0034, 4200, 0.05)},
}


def _path(pts):
    """A height by y (front is smaller) on straight pieces, eased: the line of the mouth."""
    pts = sorted(pts)

    def at(y):
        y = max(pts[0][0], min(pts[-1][0], y))
        for (y0, z0), (y1, z1) in zip(pts, pts[1:]):
            if y <= y1:
                t = (y - y0) / (y1 - y0)
                return z0 + (z1 - z0) * t * t * (3 - 2 * t)
        return pts[-1][1]
    return at


def _melt(d):
    """The shapes as one smooth skin."""
    bm = bmesh.new()

    def ball(c, r):
        bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*r, 1.0)))
    for s in d['shapes']:
        for side in (SIDES if s[1][0] else (1,)):
            flip = lambda p, side=side: Vector((p[0] * side, p[1], p[2]))
            if s[0] == 'ball':
                ball(flip(s[1]), s[2])
            else:
                a, b, ra, rb, flat = flip(s[1]), flip(s[2]), *s[3:]
                n = max(6, int((a - b).length / 0.008))
                for i in range(n + 1):
                    r = ra + (rb - ra) * i / n
                    ball(a.lerp(b, i / n), (r, r, r * flat))
    mesh = bpy.data.meshes.new('melt')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('melt', mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new('one', 'REMESH')
    mod.mode, mod.voxel_size = 'VOXEL', VOXEL
    out = bmesh.new()
    out.from_object(obj, bpy.context.evaluated_depsgraph_get())
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)
    for _ in range(d['smooth']):
        bmesh.ops.smooth_vert(out, verts=out.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    low = [f for f in out.faces if f.calc_center_median().z < -0.2]  # open below: it stands on the neck
    bmesh.ops.delete(out, geom=low, context='FACES')
    out.normal_update()
    return out


def _press(bm, d):
    """Presses in the mouth, the nostrils and the eye sockets. Returns the dark vertices, and a test for the
    faces between the lips."""
    line, deep = d['mouth']
    mouth, end = _path(line), max(p[0] for p in line)
    dark, moves = set(), []
    nostril, nr, nd = d['nostrils']
    eye, er, _ = d['eye']
    for v in bm.verts:
        p, push = v.co, 0.0
        if p.y < end:
            off = abs(p.z - mouth(p.y))
            push += deep * math.exp(-(off / 0.0032) ** 2) * min(1.0, (end - p.y) / 0.02)
        q = Vector((abs(p.x), p.y, p.z))
        far = (q - Vector(nostril)).length
        push += nd * math.exp(-(far / nr) ** 2)
        if far < nr * 0.95:
            dark.add(v)
        if d.get('pad') and sum(((a - b) / r) ** 2 for a, b, r in zip(p, *d['pad'])) < 1:
            dark.add(v)
        far = (q - Vector(eye)).length
        if far < er * 1.12:  # room for the eyeball, with a lid round it
            push += (er * 1.12 - far) * 0.9
        elif far < er * 1.75:  # the upper lid is thicker
            push -= (0.0045 if p.z > eye[2] + er * 0.3 else 0.0018) * math.sin(math.pi * (far / er - 1.12) / 0.63)
        if push:
            moves.append((v, v.normal * -push))
    for v, m in moves:
        v.co += m
    return dark, lambda c: c.y < end - 0.006 and abs(c.z - mouth(c.y)) < 0.0022


def _lock(bm, root, down, out, size, width, slot):
    """One lock of fur: a thin curved spike lying along `down`."""
    side = down.cross(out).normalized() * width
    rows = []
    for t, w, lift in ((0.0, 0.9, -0.08), (0.35, 1.0, 0.05), (0.75, 0.55, 0.1)):
        c = root + down * size * t + out * size * lift
        rows.append([bm.verts.new(c - side * w), bm.verts.new(c + out * width * 0.7 * w), bm.verts.new(c + side * w)])
    tip = bm.verts.new(root + down * size + out * size * 0.06)
    for a, b in zip(rows, rows[1:]):
        for k in range(2):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])).material_index = slot
    for k in range(2):
        bm.faces.new((rows[-1][k], rows[-1][k + 1], tip)).material_index = slot


def _fur(bm, d, dark):
    """Fur over the skin: short on the face, long on the cheeks and the neck."""
    size, width, count, long = d['fur']
    rnd = random.Random(11)
    eye = Vector(d['eye'][0])
    faces = [f for f in bm.faces if not any(v in dark for v in f.verts)]
    spots = []
    for f in rnd.sample(faces, min(count, len(faces))):
        c, n = f.calc_center_median(), f.normal.copy()
        if (Vector((abs(c.x), c.y, c.z)) - eye).length < d['eye'][1] * 1.5:
            continue
        spots.append((c, n))
    for c, n in spots:
        back = max(0.0, min(1.0, (c.y - 0.6 * min(0.0, c.z + 0.03) - 0.01) / 0.08))  # 0 on the snout, 1 on the cheeks and neck
        if c.z > 0.03:  # the crown
            back = max(back, 0.45)
        if back < 0.12:  # the snout is smooth: very short fur looks like warts
            continue
        flow = Vector((0, 1.0, -0.15 - 0.8 * back))
        down = (flow - n * flow.dot(n)).normalized()
        down = (down + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.16).normalized()
        k = rnd.uniform(0.75, 1.25)
        _lock(bm, c, down, n, (size * 0.45 + (long - size * 0.45) * back ** 1.5) * k, width * (0.6 + 0.6 * back) * k, 0)


def skin(kind):
    def build(bm):
        d = HEADS[kind]
        made = _melt(d)
        dark, lips = _press(made, d)
        made.normal_update()
        for f in made.faces:
            f.material_index = 1 if all(v in dark for v in f.verts) or lips(f.calc_center_median()) else 0
        if d['fur']:
            _fur(made, d, dark)
        if d.get('ears'):
            at, along, length, width = d['ears']
            for s in SIDES:
                _ear(made, Vector((at[0] * s, at[1], at[2])), Vector((along[0] * s, along[1], along[2])).normalized(), length, width)
        mesh = bpy.data.meshes.new('head')
        made.to_mesh(mesh)
        made.free()
        bm.from_mesh(mesh)
        return {'slots': 2}
    return build


def _ear(bm, at, along, length, width):
    """A leaf-shaped ear, hollow to the front."""
    up = Vector((0, 0.15, 1)).cross(along).cross(along).normalized() * -1
    front = along.cross(up).normalized()
    front = front if front.y < 0 else -front
    rows = []
    for i in range(9):
        t = i / 8
        w = width * math.sin(math.pi * min(0.98, 0.16 + 0.82 * t)) ** 0.8
        rows.append([[bm.verts.new(at + along * length * t + up * w * u + front * (back - 0.35 * w * (1 - u * u)) + Vector((0, 0, -0.02 * t * t)))
                      for u in (-1, -0.5, 0, 0.5, 1)] for back in (0.0, -0.004)])
    for a, b in zip(rows, rows[1:]):
        for layer in (0, 1):
            for k in range(4):
                bm.faces.new((a[layer][k], a[layer][k + 1], b[layer][k + 1], b[layer][k])).material_index = 0


def face(kind):
    """Eyes (slot 0) and pupils (1)."""
    def build(bm):
        d = HEADS[kind]
        (ex, ey, ez), er, pupil = d['eye']
        shape = {'slit': (0.16, 0.8), 'bar': (0.75, 0.3), 'round': (0.42, 0.42)}[pupil]
        for s in SIDES:
            c = Vector((ex * s, ey, ez))
            for f in bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=er, matrix=Matrix.Translation(c))['verts'][0].link_faces:
                f.material_index = 0
            look = Vector((s * (0.55 if pupil == 'round' else 1.5), -1.0, 0.08)).normalized()
            up = (Vector((0, 0, 1)) - look * look.z).normalized()
            side = look.cross(up)
            ring = [c + (look + side * math.cos(a) * shape[0] * 0.6 + up * math.sin(a) * shape[1] * 0.6).normalized() * er * 1.012
                    for a in (2 * math.pi * i / 24 for i in range(24))]
            mid = bm.verts.new(c + look * er * 1.03)
            vs = [bm.verts.new(p) for p in ring]
            for i in range(24):
                bm.faces.new((vs[i], vs[(i + 1) % 24], mid)).material_index = 1
        return {'slots': 2}
    return build


PARTS = {f'head-{k}': skin(k) for k in HEADS} | {f'head-{k}-face': face(k) for k in HEADS}
