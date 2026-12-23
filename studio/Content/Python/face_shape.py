"""The shape of the face from the sheet's words (step 5.6, ADR 104).

Inkwright sends {feature: -1..1} (electron/studio/face.cjs). Studio moves MetaHuman's face points from the average face
every time, so sending a character twice gives the same face. A face shaped by hand in Unreal is never touched: Studio
remembers the shape it left, and leaves any other shape alone."""
import json
import zlib

import unreal

TAG_LEFT, TAG_BASE = 'InkwrightFace', 'InkwrightFaceBase'  # on the character asset: the shape Studio left, the average one

# The left point of each pair and its mirror; middle points have no mirror. cm: outwards, forwards, up.
MIRROR = {1: 28, 2: 29, 3: 30, 68: 46, 63: 43, 55: 21, 67: 45, 70: 74, 66: 23, 58: 41, 69: 73, 22: 18, 33: 19, 44: 20, 51: 35,
          52: 36, 53: 37, 57: 40, 10: 26, 78: 25, 77: 24, 71: 75, 0: 27, 61: 42, 47: 31, 48: 32, 49: 34, 9: 16, 54: 38, 56: 39}
ROUNDS = 12
FEATURES = {
    'jawWidth': {(68, 1, 55): (0.9, 0, 0), (2, 63): (0.4, 0, 0)},
    'jawSquare': {(3, 63): (0.8, 0.2, 0), (68, 1): (0.5, 0, -0.4)},
    'chinLength': {(62, 3, 8): (0, 0, -0.9), (63,): (0, 0, -0.5)},
    'chinForward': {(62, 3): (0, 0.9, 0), (8,): (0, 0.5, 0)},
    'noseLength': {(64, 65): (0, 0.7, -0.5), (67,): (0, 0.3, -0.4)},
    'noseWidth': {(67,): (0.6, 0, 0), (70,): (0.5, 0, 0)},
    'noseHook': {(6, 59): (0, 0.7, 0), (64,): (0, 0, -0.6)},
    'lips': {(5, 47, 49): (0, 0.3, 0.35), (4, 9): (0, 0.3, -0.35)},
    'mouthWidth': {(48,): (0.6, 0, 0), (49, 9): (0.2, 0, 0)},
    'cheekbones': {(66, 58): (0.5, 0.4, 0.3), (69,): (0.3, 0, 0.2)},
    'cheeks': {(2, 63): (0.8, 0.4, 0), (66,): (0.3, 0.3, -0.2)},
    'eyeSize': {(51, 52): (0, 0, 0.3), (53, 57): (0, 0, -0.25), (22,): (0.25, 0, 0)},
    'eyesApart': {(22, 33, 44, 51, 52, 53, 57): (0.5, 0, 0)},
    'eyeSlant': {(22,): (0.1, 0, 0.5), (33,): (0, 0, -0.2)},
    'brow': {(10, 78, 77): (0, 0.7, -0.4), (59,): (0, 0.5, 0)},
    'foreheadHigh': {(0, 7, 61): (0, 0, 0.8), (60,): (0, 0, 1.2)},
    'faceWidth': {(58, 69, 55, 1): (0.8, 0, 0), (2, 71): (0.5, 0, 0)},
}


def _regions(coef):
    """(first, count) of the shape values of each region: count of regions, then per region 8 placing numbers, the
    number of values, the values. Raises when the list is built in another way (another MetaHuman version)."""
    out, i = [], 1
    for _ in range(int(coef[0])):
        n = int(coef[i + 8])
        out.append((i + 9, n))
        i += 9 + n
    if i != len(coef):
        raise ValueError('the face is stored in a way Studio does not know')
    return out


def _mark(coef):
    return str(zlib.crc32(','.join(f'{x:.3f}' for x in coef).replace('-0.000', '0.000').encode()))


def _moves(features):
    """{point: (x, y, z)} for the features asked for."""
    out = {}
    for name, amount in features.items():
        k = max(-1.0, min(1.0, float(amount)))
        for points, (side, fwd, up) in FEATURES.get(name, {}).items():
            for p in points:
                for q, sign in ((p, -1), (MIRROR.get(p), 1)):
                    if q is not None:
                        x, y, z = out.get(q, (0.0, 0.0, 0.0))
                        out[q] = (x + (sign * side * k if p in MIRROR else 0.0), y + fwd * k, z + up * k)
    return out


def _push(sub, character, moves):
    """MetaHuman's face model gives way only a little per move, so push until the points are where they should be."""
    at = sub.get_face_landmarks(character)
    goal = {p: at[p] + unreal.Vector(*v) for p, v in moves.items()}
    for _ in range(ROUNDS):
        at = sub.get_face_landmarks(character)
        rest = [goal[p] - at[p] for p in goal]
        if max(r.length() for r in rest) < 0.05:
            break
        sub.translate_face_landmarks(character, list(goal), rest)


def apply(sub, character, features, tags=None):
    """Shapes the open character's face. Returns 'shaped', or 'kept' when the author shaped it by hand."""
    lib = tags or unreal.EditorAssetLibrary
    now = [float(x) for x in sub.get_face_model_coefficients(character)]
    left, base = lib.get_metadata_tag(character, TAG_LEFT), lib.get_metadata_tag(character, TAG_BASE)
    average = all(abs(x) < 1e-4 for first, n in _regions(now) for x in now[first:first + n])
    if average:
        base = json.dumps([[i, x] for i, x in enumerate(now) if abs(x) > 1e-6])
    elif not left or not base or str(left) != _mark(now):
        return 'kept'
    start = [0.0] * len(now)
    for i, x in json.loads(str(base)):
        start[int(i)] = float(x)
    if not average:
        sub.set_face_model_coefficients(character, start)
    moves = _moves(features or {})
    if moves:
        _push(sub, character, moves)
    sub.commit_face_state(character)
    lib.set_metadata_tag(character, TAG_BASE, str(base))
    lib.set_metadata_tag(character, TAG_LEFT, _mark([float(x) for x in sub.get_face_model_coefficients(character)]))
    return 'shaped'
