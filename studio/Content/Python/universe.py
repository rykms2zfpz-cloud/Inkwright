"""The novel's universe, to fly through (M16a, ADR 062). Inkwright writes the places, pictures and heights (universe.json); here they
become planets, suns, stars, orbits, realms and names. Studio never invents places.

Nothing is loaded on the way, from the whole universe down to a town: everything is drawn around the camera at a size that looks right
from there (space_math.py knows where things are). Moving in Unreal's window moves through the universe, faster the emptier it is.
The things shown are never saved with the level, and the level's own things are only hidden meanwhile, like with the eye icon."""
import json
import math
import os
import random
import time

import unreal

import space_math as sm

FOLDER = '/Game/Inkwright/Universe'
VERSION = 'v6'  # bump when a material changes
TAG = 'InkwrightUniverse'
NEAR = 1000.0  # how far the nearest ground is drawn, in Unreal's centimetres
BALL = 100.0  # the radius the globe is made with
LABELS = 36
LAYERS = {'labels': True, 'orbits': True, 'realms': True, 'magic': False, 'states': False, 'clouds': True}
PLANES = ('#7fb7ff', '#ffd27f', '#c79bff', '#8fe3b0', '#ff9b8a', '#9be0e8', '#f3a6d8', '#d9d38a')
mel = unreal.MaterialEditingLibrary
_u = {}

NOISE = '''
struct Noise {
  float hash(float3 p) { p = frac(p * 0.3183099 + float3(0.71, 0.113, 0.419)); p *= 17.0; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float at(float3 x) { float3 i = floor(x), f = frac(x); f = f * f * (3.0 - 2.0 * f);
    return lerp(lerp(lerp(hash(i), hash(i + float3(1,0,0)), f.x), lerp(hash(i + float3(0,1,0)), hash(i + float3(1,1,0)), f.x), f.y),
                lerp(lerp(hash(i + float3(0,0,1)), hash(i + float3(1,0,1)), f.x), lerp(hash(i + float3(0,1,1)), hash(i + float3(1,1,1)), f.x), f.y), f.z); }
  float many(float3 p, int n) { float s = 0, a = 0.5; for (int i = 0; i < n; i++) { s += a * at(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
  float grey(float3 c, float raw) { return raw > 0.5 ? c.r : pow(max(c.r, 0.00001), 1.0 / 2.2); }
  float3 see(float3 c, float raw) { return raw > 0.5 ? pow(max(c, 0.00001), 2.2) : c; }
} N;
'''
# The ground: Inkwright's picture, light from the sun, relief from the heights, clouds, and a rim of air. P: the direction from the middle.
GROUND = NOISE + '''
float3 here = Disc > 0.5 ? P / 100.0 : normalize(P), up = Disc > 0.5 ? float3(0, 0, 1) : here, eye = normalize(V);
float2 warp = float2(N.many(here * 45.0, 3), N.many(here * 45.0 + 9.0, 3)) - 0.44;
float2 uv = UV + warp * float2(0.004, 0.008) * (Has > 0.5 ? 1.0 : 0.0);
float3 c = Tint;
float h = 0.5, lit = 1.0;
float3 n = up;
if (Has > 0.5) {
  c = N.see(Texture2DSampleLevel(Land, LandSampler, uv, 0).rgb, Raw);
  c = lerp(c, N.see(Texture2DSampleLevel(States, StatesSampler, uv, 0).rgb, Raw), ShowStates);
  h = N.grey(Texture2DSampleLevel(Height, HeightSampler, uv, 0).rgb, Raw);
  float2 e = float2(1.0 / 1024.0, 1.0 / 512.0);
  float hx = N.grey(Texture2DSampleLevel(Height, HeightSampler, uv + float2(e.x, 0), 0).rgb, Raw) - N.grey(Texture2DSampleLevel(Height, HeightSampler, uv - float2(e.x, 0), 0).rgb, Raw);
  float hy = N.grey(Texture2DSampleLevel(Height, HeightSampler, uv + float2(0, e.y), 0).rgb, Raw) - N.grey(Texture2DSampleLevel(Height, HeightSampler, uv - float2(0, e.y), 0).rgb, Raw);
  float land = smoothstep(0.495, 0.51, h);
  float3 east = Disc > 0.5 ? float3(0, 1, 0) : normalize(float3(up.y, -up.x, 0.00001)), north = Disc > 0.5 ? float3(1, 0, 0) : cross(east, up) * -1.0;
  float fine = N.many(here * 260.0, 4) - 0.47, finest = N.many(here * lerp(260.0, 5200.0, Close), 4) - 0.47;
  n = normalize(n - (east * hx - north * hy) * 5.0 * land);
  c *= 1.0 + (fine * 0.5 + finest * 0.55 * Close) * land + fine * 0.12 * (1 - land);
} else {
  float bands = N.many(float3(up.z * 9.0 + N.many(up * 3.0, 3) * 1.6, up.x * 0.6, up.y * 0.6), 4);
  c *= Gas > 0.5 ? 0.62 + 0.75 * bands : 0.5 + 0.9 * N.many(up * 7.0, 6);
}
float day = dot(n, Sun), side = dot(up, Sun);
lit = smoothstep(-0.12, 0.35, side) * (0.35 + 0.75 * saturate(day));
float3 magic = float3(0, 0, 0);
if (ShowMagic > 0.0 && Has > 0.5) { float3 m = N.see(Texture2DSampleLevel(Magic, MagicSampler, uv, 0).rgb, Raw); magic = pow(m, 1.3) * 2.2 * ShowMagic * (0.85 + 0.15 * sin(Time * 1.4 + N.at(here * 30.0) * 9.0)); c *= 1.0 - 0.75 * ShowMagic; }
float3 look = c * (lit * 1.15 + 0.012);
if (Air > 0.0) {
  float sea = Has > 0.5 ? 1.0 - smoothstep(0.495, 0.505, h) : 0.0;
  float3 half_ = normalize(Sun + eye);
  look += sea * pow(saturate(dot(n, half_)), 500.0) * 0.4 * saturate(side * 4.0) * float3(1, 0.93, 0.8);
  float cloud = smoothstep(0.52, 0.72, N.many(here * 3.2 + float3(N.many(here * 5.0, 3), 0, Time * 0.002) * 1.6, 6)) * Clouds * (1.0 - Close);
  look = lerp(look, float3(1, 1, 1) * (smoothstep(-0.1, 0.4, side) * 0.95 + 0.01), cloud * 0.85);
  float rim = pow(1.0 - saturate(dot(up, eye)), 3.2);
  look += float3(0.25, 0.5, 1.0) * rim * smoothstep(-0.25, 0.3, side) * 0.5 * Air * (Disc > 0.5 ? 0.0 : 1.0);
}
return look + magic;
'''
AIR = '''
float3 n = normalize(P); float edge = saturate(dot(n, normalize(V))); float side = dot(n, Sun);
return float3(0.22, 0.5, 1.0) * smoothstep(0.0, 0.22, edge) * pow(1.0 - edge, 2.5) * smoothstep(-0.35, 0.35, side) * 0.9;
'''
# Stars, orbits, suns and marks: each is put at the distance Far in its true direction, so it is always behind the planets, and
# keeps its size on the screen. UV: which corner; Size.x: how large on the screen, or per distance (Real > 0.5).
SKY = '''
float3 to = P; float d = max(length(to), 0.0001); to /= d;
float3 right = ResolvedView.ViewRight, up = ResolvedView.ViewUp;
float s = Real > 0.5 ? max(Size.x * Grow / d, Least) : Size.x * Grow;
float3 a = right * UV.x + up * UV.y;
if (Size.y > 0.5) { float3 side = normalize(cross(to, Along)); a = side * UV.y; }
return to * Far + a * s * Far - P;
'''
GLOW = '''
float r = length(UV);
float a = Size.y > 0.5 ? smoothstep(1.0, 0.2, abs(UV.y)) : Kind > 2.5 ? smoothstep(0.62, 0.72, r) * smoothstep(1.0, 0.9, r) : Kind > 1.5 ? smoothstep(1.0, 0.94, r) * (0.12 + 0.88 * smoothstep(0.86, 0.97, r)) : Kind > 0.5 ? smoothstep(0.36, 0.33, r) * 6.0 + pow(saturate(1.0 - r), 3.0) * 2.2 : pow(saturate(1.0 - r), 2.0);
return Colour.rgb * Shine * a;
'''


def ask(o):
    if o.get('close'):
        close()
        return {'here': None}
    if o.get('show'):
        _open(o['show'])
    if not _u:
        raise RuntimeError('press Show in Studio on the Universe page first')
    if o.get('layers'):
        _u['layers'].update({k: bool(v) for k, v in o['layers'].items() if k in LAYERS})
    if o.get('to'):
        fly(o['to'])
    s, p = _u['space'], _u['places'][_u['space'].focus]
    return {'here': p['id'], 'name': p['name'], 'laws': p.get('laws') or [], 'flying': _u['flight'] is not None, 'problems': _u['problems'],
            'km': None if p['km'] is None else sm.length(s.cam) * p['km']}


def close():
    if not _u:
        return
    if _u.get('tick'):
        unreal.unregister_slate_post_tick_callback(_u['tick'])
    eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for a in _u['made']:
        if unreal.SystemLibrary.is_valid(a):
            eas.destroy_actor(a)
    for a in _u['hidden']:
        if unreal.SystemLibrary.is_valid(a):
            a.set_is_temporarily_hidden_in_editor(False)
    at = _u['before']
    _u.clear()
    unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(*at)


# --- what is seen --------------------------------------------------------------------------------------------------

def _world():
    return unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()


def _spawn(cls):
    a = unreal.get_editor_subsystem(unreal.EditorActorSubsystem).spawn_actor_from_class(cls, unreal.Vector(0, 0, 0), unreal.Rotator(0, 0, 0), True)
    a.tags = [TAG]
    _u['made'].append(a)
    return a


def _colour(text, other='#ffffff'):
    t = (text or other).lstrip('#')
    t = t if len(t) == 6 else other.lstrip('#')
    return tuple((int(t[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def _mesh(vertices, triangles, uv0, uv1=None, normals=None, colours=None, material=None, bounds=1.0):
    a = _spawn(unreal.DynamicMeshActor)
    c = a.dynamic_mesh_component
    b = unreal.GeometryScriptSimpleMeshBuffers()
    b.set_editor_property('vertices', [unreal.Vector(*v) for v in vertices])
    b.set_editor_property('normals', [unreal.Vector(*n) for n in (normals or vertices)])
    b.set_editor_property('uv0', [unreal.Vector2D(*u) for u in uv0])
    if uv1:
        b.set_editor_property('uv1', [unreal.Vector2D(*u) for u in uv1])
    if colours:
        b.set_editor_property('vertex_colors', [unreal.LinearColor(*k, 1) for k in colours])
    b.set_editor_property('triangles', [unreal.IntVector(*t) for t in triangles])
    unreal.GeometryScript_MeshEdits.append_buffers_to_mesh(c.get_dynamic_mesh(), b, 0)
    c.set_editor_property('bounds_scale', bounds)
    c.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
    c.set_cast_shadow(False)
    return a, c.create_dynamic_material_instance(0, material)


def _globe(disc):
    """A ball (or a flat round world) with the map's own coordinates."""
    wide, high = (256, 96) if disc else (512, 256)
    v, n, uv, t = [], [], [], []
    for j in range(high + 1):
        for i in range(wide + 1):
            if disc:
                r, a = j / high, i / wide * 2 * math.pi
                x, y = r * math.cos(a), r * math.sin(a)  # across and down the page
                v.append((-y * BALL, x * BALL, 0.0))
                n.append((0, 0, 1))
                uv.append(((x + 1) / 2, (y + 1) / 2))
            else:
                lon, lat = (i / wide - 0.5) * 2 * math.pi, (0.5 - j / high) * math.pi
                d = (math.cos(lat) * math.cos(lon), -math.cos(lat) * math.sin(lon), math.sin(lat))
                v.append(sm.mul(d, BALL))
                n.append(d)
                uv.append((i / wide, j / high))
    for j in range(high):
        for i in range(wide):
            a, b = j * (wide + 1) + i, (j + 1) * (wide + 1) + i
            t += [(a, a + 1, b), (a + 1, b + 1, b)]
    return v, t, uv, n


def _tile(p):
    """A region's map, bent like the ground it lies on."""
    n, size, up, east, north = 40, p['size'], p['up'], p['east'], p['north']
    v, uv, t = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = i / n * 2 - 1, (j / n * 2 - 1) * p['tall']
            q = sm.add(sm.mul(east, x), north, -y)
            if p['bent']:
                q = sm.mul(sm.add(sm.unit(sm.add(up, q, size)), up, -1), 1 / size)
            v.append(sm.mul(q, BALL))
            uv.append((i / n, j / n))
    for j in range(n):
        for i in range(n):
            a, b = j * (n + 1) + i, (j + 1) * (n + 1) + i
            t += [(a, a + 1, b), (a + 1, b + 1, b)]
    return v, t, uv, [up] * len(v)


def _cards(points):
    """Small squares that always face the camera: `points` are (place, size, colour)."""
    v, t, uv, uv1, c = [], [], [], [], []
    for at, size, colour in points:
        k = len(v)
        v += [at] * 4
        uv += [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        uv1 += [(size, 0)] * 4
        c += [colour] * 4
        t += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    return v, t, uv, uv1, c


def _line(points, width, colour):
    """A line through points, always as wide on the screen."""
    v, t, uv, uv1, c, n = [], [], [], [], [], []
    for i, p in enumerate(points):
        a, b = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
        along = sm.unit(sm.add(b, a, -1))
        for s in (-1, 1):
            v.append(p)
            uv.append((0, s))
            uv1.append((width, 1))
            c.append(colour)
            n.append(along)
        if i:
            k = len(v) - 4
            t += [(k, k + 1, k + 2), (k + 1, k + 3, k + 2)]
    return v, t, uv, uv1, c, n


# --- materials -----------------------------------------------------------------------------------------------------

def _node(mat, cls, x, y, **props):
    e = mel.create_material_expression(mat, cls, x, y)
    for k, v in props.items():
        e.set_editor_property(k, v)
    return e


def _code(mat, code, out, inputs, x, y):
    node = _node(mat, unreal.MaterialExpressionCustom, x, y, code=code, output_type=out)
    cis = []
    for name, _, _ in inputs:
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        cis.append(ci)
    node.set_editor_property('inputs', cis)
    for name, src, pin in inputs:
        if not mel.connect_material_expressions(src, pin, node, name):
            raise RuntimeError(f'the material input {name} does not fit')
    return node


def _number(mat, name, value, y):
    return name, _node(mat, unreal.MaterialExpressionScalarParameter, -900, y, parameter_name=name, default_value=float(value)), ''


def _vector(mat, name, value, y):
    return name, _node(mat, unreal.MaterialExpressionVectorParameter, -900, y, parameter_name=name, default_value=unreal.LinearColor(*value, 1)), ''


def _material(name, make, blend=None):
    path = f'{FOLDER}/{name}_{VERSION}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(f'{name}_{VERSION}', FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property('two_sided', True)
    if blend:
        mat.set_editor_property('blend_mode', blend)
        mat.set_editor_property('use_translucency_vertex_fog', False)
    try:
        make(mat)
        mel.recompile_material(mat)
        mel.get_statistics(mat)  # waits until the shaders are made
    except Exception:
        unreal.EditorAssetLibrary.delete_loaded_asset(mat)  # a half-made one would be used next time
        raise
    unreal.EditorAssetLibrary.save_asset(path, False)
    return mat


F1, F3 = unreal.CustomMaterialOutputType.CMOT_FLOAT1, unreal.CustomMaterialOutputType.CMOT_FLOAT3
CAMERA = unreal.WorldPositionIncludedOffsets.WPT_CAMERA_RELATIVE_NO_OFFSETS


def _rest(mat, y):
    """The place on the globe before any turning: the light and the noise stay with the ground."""
    pos = _node(mat, unreal.MaterialExpressionPreSkinnedPosition, -1300, y)
    vi = _node(mat, unreal.MaterialExpressionVertexInterpolator, -1100, y)
    mel.connect_material_expressions(pos, '', vi, '')
    return vi


def _view(mat, y):
    """The direction to the camera, turned with the globe."""
    cam = _node(mat, unreal.MaterialExpressionCameraVectorWS, -1300, y)
    turn = _node(mat, unreal.MaterialExpressionTransform, -1100, y, transform_source_type=unreal.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_WORLD, transform_type=unreal.MaterialVectorCoordTransform.TRANSFORM_LOCAL)
    mel.connect_material_expressions(cam, '', turn, '')
    return turn


def _ground(mat):
    plain = unreal.load_asset('/Engine/EngineResources/DefaultTexture')
    pictures = [(n, _node(mat, unreal.MaterialExpressionTextureObjectParameter, -900, 200 * i, parameter_name=n, texture=plain), '') for i, n in enumerate(('Land', 'States', 'Magic', 'Height'))]
    uv = _node(mat, unreal.MaterialExpressionTextureCoordinate, -900, -200)
    inputs = [('P', _rest(mat, -400), ''), ('V', _view(mat, -600), ''), ('UV', uv, ''), *pictures, ('Time', _node(mat, unreal.MaterialExpressionTime, -900, 900), ''),
              _vector(mat, 'Sun', (1, 0, 0), 1000), _vector(mat, 'Tint', (0.5, 0.5, 0.5), 1200),
              *(_number(mat, n, v, 1400 + 90 * i) for i, (n, v) in enumerate((('Has', 0), ('Gas', 0), ('Disc', 0), ('Air', 1), ('Clouds', 1), ('Close', 0), ('ShowMagic', 0), ('ShowStates', 0), ('Raw', 0))))]
    mel.connect_material_property(_code(mat, GROUND, F3, inputs, -300, 0), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    lift = _code(mat, 'float h = Texture2DSampleLevel(Height, HeightSampler, UV, 0).r; h = Raw > 0.5 ? h : pow(max(h, 0.00001), 1.0 / 2.2); return Has > 0.5 ? N0 * max(0.0, h - 0.5) * 2.0 * Relief : float3(0, 0, 0);', F3,
                 [('N0', _node(mat, unreal.MaterialExpressionVertexNormalWS, -900, 2300), ''), pictures[3], ('UV', uv, ''), *(x for x in inputs if x[0] in ('Has', 'Raw')), _number(mat, 'Relief', 0, 2400)], -300, 2200)
    mel.connect_material_property(lift, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)


def _air(mat):
    mat.set_editor_property('two_sided', False)
    mel.connect_material_property(_code(mat, AIR, F3, [('P', _rest(mat, 0), ''), ('V', _view(mat, 200), ''), _vector(mat, 'Sun', (1, 0, 0), 400)], -300, 0), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)


def _sky(mat):
    uv = _node(mat, unreal.MaterialExpressionTextureCoordinate, -900, 0)
    size = _node(mat, unreal.MaterialExpressionTextureCoordinate, -900, 150, coordinate_index=1)
    pos = _node(mat, unreal.MaterialExpressionWorldPosition, -900, 300, world_position_shader_offset=CAMERA)
    along = _node(mat, unreal.MaterialExpressionVertexNormalWS, -900, 450)
    move = _code(mat, SKY, F3, [('P', pos, ''), ('UV', uv, ''), ('Size', size, ''), ('Along', along, ''), _number(mat, 'Far', 1e7, 600), _number(mat, 'Grow', 1, 700), _number(mat, 'Real', 0, 800), _number(mat, 'Least', 0, 900)], -300, 300)
    mel.connect_material_property(move, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    colour = _node(mat, unreal.MaterialExpressionVertexColor, -900, 1100)
    glow = _code(mat, GLOW, F3, [('UV', uv, ''), ('Size', size, ''), ('Colour', colour, ''), _number(mat, 'Shine', 1, 1200), _number(mat, 'Kind', 0, 1300)], -300, 1100)
    mel.connect_material_property(glow, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)


def _patch(mat):
    """A region's map on the ground: its edge fades into the planet."""
    mat.set_editor_property('disable_depth_test', True)
    uv = _node(mat, unreal.MaterialExpressionTextureCoordinate, -900, 0)
    pic = _node(mat, unreal.MaterialExpressionTextureSampleParameter2D, -900, 150, parameter_name='Land', texture=unreal.load_asset('/Engine/EngineResources/DefaultTexture'))
    mel.connect_material_property(_code(mat, NOISE + 'float3 up = normalize(Up); float3 c = N.see(C.rgb, Raw); c *= 1.0 + (N.many(float3(UV * 700.0, 1.0), 6) - 0.48) * 0.9 * Near; return c * (Bent > 0.5 ? smoothstep(-0.12, 0.35, dot(up, Sun)) * (0.35 + 0.75 * saturate(dot(up, Sun))) * 1.15 + 0.012 : 1.0);', F3,
                                        [('C', pic, 'RGB'), _vector(mat, 'Sun', (1, 0, 0), 400), _vector(mat, 'Up', (0, 0, 1), 600), _number(mat, 'Bent', 1, 800), _number(mat, 'Raw', 0, 850), _number(mat, 'Near', 0, 880), ('UV', uv, '')], -300, 0), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(_code(mat, 'float2 e = min(UV, 1.0 - UV); return smoothstep(0.0, 0.1, min(e.x, e.y)) * Show;', F1, [('UV', uv, ''), _number(mat, 'Show', 1, 1000)], -300, 900), '', unreal.MaterialProperty.MP_OPACITY)


def _letters(mat):
    """Names that glow by themselves: there is no lamp out here. What a planet hides is worked out before."""
    mat.set_editor_property('disable_depth_test', True)
    font = _node(mat, unreal.MaterialExpressionFontSampleParameter, -700, 0, parameter_name='Font', font=unreal.load_asset('/Engine/EngineFonts/RobotoDistanceField'), font_texture_page=0)
    ink = _node(mat, unreal.MaterialExpressionVertexColor, -700, 300)
    mel.connect_material_property(_code(mat, 'return C.rgb * smoothstep(0.505, 0.55, A) * 1.5;', F3, [('A', font, 'A'), ('C', ink, '')], -300, 300), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(_code(mat, 'return smoothstep(0.43, 0.5, A) * 0.9;', F1, [('A', font, 'A')], -300, 0), '', unreal.MaterialProperty.MP_OPACITY)


# --- building ------------------------------------------------------------------------------------------------------

def _open(file):
    close()
    with open(file, encoding='utf8') as f:
        w = json.load(f)
    ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    _u.update(world=w, places=w['places'], space=sm.Space(w['places']), folder=os.path.dirname(file), made=[], hidden=[], problems=[], layers=dict(LAYERS), flight=None,
              before=ues.get_level_viewport_camera_info(), looks={}, tones={}, turn=unreal.Quat(0, 0, 0, 1), last=time.time(), words={}, tick=None)
    try:
        for a in unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors():
            if not a.is_temporarily_hidden_in_editor():
                a.set_is_temporarily_hidden_in_editor(True)
                _u['hidden'].append(a)
        trans, add = unreal.BlendMode.BLEND_TRANSLUCENT, unreal.BlendMode.BLEND_ADDITIVE
        _u['mats'] = {'ground': _material('M_Ground', _ground), 'air': _material('M_Air', _air, add), 'sky': _material('M_Sky', _sky, add), 'patch': _material('M_Patch', _patch, trans), 'text': _material('M_Letters', _letters, trans)}
        _exposure()
        for i, p in enumerate(w['places']):
            p['bent'] = p['shape'] == 'tile' and p['over'] >= 0 and w['places'][p['over']]['shape'] == 'globe'
            _u['looks'][i] = _build(i, p)
        _u['stars'] = _backdrop()
        eye = _u['space'].cam
        _place_camera(sm.unit(sm.mul(eye, -1)))
        _u['eye'] = ues.get_level_viewport_camera_info()[0]
        _update()
        _u['tick'] = unreal.register_slate_post_tick_callback(_tick)
    except Exception:
        close()
        raise


def _exposure():
    a = _spawn(unreal.PostProcessVolume)
    a.set_editor_property('unbound', True)
    a.set_editor_property('priority', 1000.0)
    s = a.get_editor_property('settings')
    for name, value in (('auto_exposure_method', unreal.AutoExposureMethod.AEM_MANUAL), ('auto_exposure_apply_physical_camera_exposure', False), ('auto_exposure_bias', -0.6), ('motion_blur_amount', 0.0), ('vignette_intensity', 0.0), ('bloom_intensity', 0.5)):
        s.set_editor_property(f'override_{name}', True)
        s.set_editor_property(name, value)
    a.set_editor_property('settings', s)


def _picture(i, layer):
    f = _u['world'].get('files', {}).get(f'{i}-{layer}')
    if not f:
        return None
    t = unreal.RenderingLibrary.import_file_as_texture2d(_world(), os.path.join(_u['folder'], f))
    if t is None:
        _u['problems'].append(f"no picture for {_u['places'][i]['name']}")
    return t


def _build(i, p):
    """What a place looks like: a list of (what, actor, material)."""
    out, mats, base = [], _u['mats'], _colour(p.get('colour'), '#8d8d95')
    if p['shape'] in ('globe', 'disc', 'ball'):
        v, t, uv, n = _globe(p['shape'] == 'disc')
        a, m = _mesh(v, t, uv, normals=n, material=mats['ground'], bounds=1.2)
        m.set_vector_parameter_value('Tint', unreal.LinearColor(*base, 1))
        giant = p['shape'] == 'ball' and (p['km'] or 0) > 15000
        for k, x in (('Has', bool(p['pics'])), ('Gas', giant), ('Disc', p['shape'] == 'disc'), ('Air', 0.0 if p['shape'] == 'ball' and not giant else 1.0)):
            m.set_scalar_parameter_value(k, float(x))
        for name, layer in (('Land', 'land'), ('Magic', 'magic'), ('States', 'states'), ('Height', 'height')):
            pic = _picture(i, layer)
            if pic:
                m.set_texture_parameter_value(name, pic)
                m.set_scalar_parameter_value('Raw', float(not pic.get_editor_property('srgb')))
            elif layer == 'states':
                p['nobody'] = True
        out.append(('ground', a, m))
        if p['shape'] != 'disc':
            a, m = _mesh([sm.mul(x, 1.0) for x in v], [(q[0], q[2], q[1]) for q in t], uv, normals=n, material=mats['air'], bounds=1.2)
            out.append(('air', a, m))
    if p['shape'] == 'tile' and p['pics']:
        v, t, uv, n = _tile(p)
        a, m = _mesh(v, t, uv, normals=n, material=mats['patch'], bounds=1.5)
        pic = _picture(i, 'land')
        if pic:
            m.set_texture_parameter_value('Land', pic)
            m.set_scalar_parameter_value('Raw', float(not pic.get_editor_property('srgb')))
        m.set_vector_parameter_value('Up', unreal.LinearColor(*p['up'], 1))
        m.set_scalar_parameter_value('Bent', float(p['bent'] or p['over'] >= 0 and _u['places'][p['over']]['shape'] == 'disc'))
        out.append(('patch', a, m))
    if p.get('stars'):
        s, tone = p['stars'], ((1, 0.72, 0.42), (1, 0.95, 0.88), (0.45, 0.62, 1))
        rnd = [((k * 7919) % 97) / 97 for k in range(97)]
        cards = [((s[k] * BALL, s[k + 1] * BALL, s[k + 2] * BALL), 0.0011 + 0.0016 * rnd[k // 4 % 97] ** 6, tone[s[k + 3]]) for k in range(0, len(s), 4)]
        v, t, uv, uv1, c = _cards(cards)
        out.append(('stars', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1000)))
        mist = [((q[0] * BALL, q[1] * BALL, 0.0), q[2] * 1.6e6, (0.012, 0.02, 0.06) if q[3] else (0.05, 0.014, 0.026)) for q in p.get('clouds') or []]
        v, t, uv, uv1, c = _cards(mist + [((0, 0, 0), 0.13e6, (0.4, 0.28, 0.16)), ((0, 0, 0), 0.5e6, (0.05, 0.036, 0.026))])
        out.append(('mist', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1000)))
        out[-1][2].set_scalar_parameter_value('Real', 1)
    if p.get('sun'):
        v, t, uv, uv1, c = _cards([((0, 0, 0), 1.0, _colour(p['sun']['colour'], '#fff1d0'))])
        out.append(('sun', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1e6)))
        out[-1][2].set_scalar_parameter_value('Kind', 1)
        out[-1][2].set_scalar_parameter_value('Shine', 1.6)
        for o in p['orbits']:
            if o['belt']:
                rnd, rocks = random.Random(int(o['r'] * 1e4)), []
                for _ in range(1400):
                    a, r, z = (rnd.random() for _ in range(3))
                    a, r = a * 2 * math.pi, o['r'] * (0.955 + 0.09 * (r + z) / 2)
                    rocks.append(((-math.sin(a) * r * BALL, math.cos(a) * r * BALL, (z - 0.5) * 0.02 * r * BALL), 0.0011 + 0.0012 * z ** 4, (0.5, 0.42, 0.32)))
                v, t, uv, uv1, c = _cards(rocks)
                out.append(('orbit', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1000)))
                continue
            pts = [(-math.sin(a) * o['r'] * BALL, math.cos(a) * o['r'] * BALL, 0.0) for a in (k / 256 * 2 * math.pi for k in range(257))]
            v, t, uv, uv1, c, n = _line(pts, 0.0009, (0.16, 0.22, 0.34))
            out.append(('orbit', *_mesh(v, t, uv, uv1, n, c, mats['sky'], 1000)))
        ideas = [o for o in p['orbits'] if o['name'] and not o['belt']]  # planets the seed suggests and the author did not keep
        if ideas:
            v, t, uv, uv1, c = _cards([(_orbit(o), 0.003, _colour(o['colour'])) for o in ideas])
            out.append(('ideas', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1000)))
    if p['scale'] == 'plane' and p['over'] >= 0:
        tint = _colour(PLANES[_u['space'].kids[p['over']].index(i) % len(PLANES)])
        v, t, uv, uv1, c = _cards([((0, 0, 0), 1.0, tint)])
        out.append(('realm', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1e6)))
        out[-1][2].set_scalar_parameter_value('Kind', 2)
        out[-1][2].set_scalar_parameter_value('Real', 1)
        for j in p['ways']:
            if j > i and _u['places'][j]['over'] == p['over']:
                a, b = tuple(p['at']), tuple(_u['places'][j]['at'])
                mid = sm.add(sm.mul(sm.add(a, b), 0.5), (-1, 0, 0), 0.25 * sm.length(sm.add(b, a, -1)))
                pts = [sm.mul(sm.add(sm.add(sm.mul(a, (1 - x) ** 2), mid, 2 * x * (1 - x)), b, x * x), BALL) for x in (k / 40 for k in range(41))]
                v, t, uv, uv1, c, n = _line(pts, 0.0016, (0.5, 0.42, 0.9))
                out.append(('way', *_mesh(v, t, uv, uv1, n, c, mats['sky'], 1000)))
    if p['scale'] == 'settlement' and p['over'] >= 0 and _u['places'][p['over']].get('bent'):  # lit windows; how a town is built is the author's to say
        rnd, homes = random.Random(i), []
        for _ in range(150):
            a, r = rnd.random() * 2 * math.pi, min(1.0, abs(rnd.gauss(0, 0.4)))
            q = sm.add(sm.mul(tuple(p['east']), r * math.cos(a)), tuple(p['north']), r * math.sin(a))
            homes.append((sm.mul(q, BALL), BALL * (0.02 + 0.03 * rnd.random()), (0.9, 0.55, 0.22)))
        v, t, uv, uv1, c = _cards(homes)
        out.append(('homes', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=50)))
        out[-1][2].set_scalar_parameter_value('Real', 1)
    if p['scale'] in ('settlement', 'site', 'system', 'sector', 'galaxy') or p['shape'] in ('globe', 'disc', 'ball'):
        v, t, uv, uv1, c = _cards([((0, 0, 0), 1.0, (1, 0.78, 0.35) if p['story'] else (0.55, 0.75, 1))])
        out.append(('mark', *_mesh(v, t, uv, uv1, colours=c, material=mats['sky'], bounds=1e6)))
        out[-1][2].set_scalar_parameter_value('Kind', 3)
        out[-1][2].set_scalar_parameter_value('Grow', 0.007)
    return out


def _orbit(o):
    a = o['turn'] * 2 * math.pi
    return (-math.sin(a) * o['r'] * BALL, math.cos(a) * o['r'] * BALL, 0.0)


def _backdrop():
    """Faint far stars all around, so that no sky is empty. They belong to no place."""
    r, pts = random.Random(7), []
    for _ in range(2600):
        d, k = sm.unit((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))), r.random()
        pts.append((sm.mul(d, BALL), 0.0012 + 0.0018 * k ** 5, (0.5 + 0.4 * k, 0.6, 0.95 - 0.3 * k)))
    v, t, uv, uv1, c = _cards(pts)
    return _mesh(v, t, uv, uv1, colours=c, material=_u['mats']['sky'], bounds=1000)


# --- flying --------------------------------------------------------------------------------------------------------

def fly(to):
    i = next((k for k, p in enumerate(_u['places']) if p['id'] == to), None)
    if i is None:
        raise RuntimeError('Studio does not know this place yet: press Show in Studio again')
    p = _u['places'][i]
    if p['shape'] == 'globe' or p['shape'] == 'ball':
        sun = _sun(i)
        end = sm.mul(sm.unit(sm.add(sm.add(sun, sm.cross((0, 0, 1), sun), 0.7), (0, 0, 1), 0.45)), 3.0)  # half in the light
        story = next((k for k in _u['space'].kids[i] if _u['places'][k]['shape'] == 'tile'), None)
        side = _u['places'][story]['at'] if story is not None else p['spots'][0]['at'] if p['spots'] else None
        if side:  # the side the story happens on, or where people live
            end = sm.mul(sm.unit(sm.add(tuple(side), end, 0.12)), 3.0)
    elif p['bent'] or p['scale'] in ('settlement', 'site') and _u['space'].world_of(i) is not None:
        far = 1.9 if p['shape'] == 'tile' else max(6.0, 0.004 * _u['space'].radius[_u['space'].world_of(i)] / _u['space'].radius[i])
        end = sm.mul(sm.unit(sm.add(tuple(p['up']), tuple(p['north']), -0.75)), far)
    else:
        end = {'universe': (-2.2, 0.0, 0.35), 'galaxy': (-1.1, 0.0, 1.0), 'system': (-0.55, 0.0, 0.5)}.get(p['scale'], (-1.6, 0.0, 1.0))
    _u['flight'] = sm.Flight(_u['space'], i, end, _looking())
    _u['last'] = time.time()


def _looking():
    turn = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_level_viewport_camera_info()[1]
    f = unreal.MathLibrary.get_forward_vector(turn)
    b = _u['turn'].inversed().rotate_vector(f)
    return (b.x, b.y, b.z)


def _place_camera(look):
    ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    d = _u['turn'].rotate_vector(unreal.Vector(*look))
    ues.set_level_viewport_camera_info(ues.get_level_viewport_camera_info()[0], unreal.MathLibrary.make_rot_from_x(d))


def _sun(i):
    """The direction of the light at a place: from its sun, or from the side where there is none."""
    s = _u['space']
    star = next((k for k in s.line[i] if _u['places'][k].get('sun')), None)
    if star is None or star == i:
        return sm.unit((-0.7, -0.5, 0.45))
    d = sm.mul(s.offset(i, star), -1)
    d = sm.unit(d) if sm.length(d) > 0 else (1.0, 0.0, 0.0)
    flat = any(_u['places'][k]['shape'] == 'disc' for k in s.line[i])
    return sm.unit(sm.add(d, (0, 0, 1), 1.2)) if flat else d  # over a flat world the sun stands high


def _tick(_seconds):
    try:
        now = time.time()
        gone, _u['last'] = min(0.1, now - _u['last']), now
        eye = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_level_viewport_camera_info()[0]
        moved = eye - _u['eye']
        _u['eye'] = eye
        if _u['flight']:
            look, there = _u['flight'].step(gone)
            _level()
            _place_camera(look)
            if there or moved.length() > 0:  # whoever steers takes over
                _u['flight'] = None
        elif moved.length() > 0:
            look, b = _looking(), _u['turn'].inversed().rotate_vector(moved)
            _u['space'].move(sm.mul((b.x, b.y, b.z), _u['space'].near() / NEAR))
            if _level():
                _place_camera(look)  # the horizon turns, the course stays
        _update()
    except Exception as e:
        unreal.log_error(f'[Inkwright] The universe stopped: {e}')
        close()


def _level():
    """Near a planet its ground is below; far away the orbits lie flat. Returns whether anything turned."""
    s, want = _u['space'], (0.0, 0.0, 1.0)
    i = s.world()
    if i is not None:
        v = sm.mul(s.seen(i), -1 / s.radius[i])
        want = sm.unit(sm.add(sm.mul(want, sm.smooth(1.25, 2.4, sm.length(v))), sm.unit(v), 1 - sm.smooth(1.25, 2.4, sm.length(v))))
    up = _u['turn'].rotate_vector(unreal.Vector(*want))
    if up.z < 0.9999999:
        axis = up.cross(unreal.Vector(0, 0, 1))
        angle = math.atan2(axis.length(), up.z)
        axis = axis / axis.length() if axis.length() > 1e-6 else unreal.Vector(1, 0, 0)
        half = angle / 2
        q = unreal.Quat(axis.x * math.sin(half), axis.y * math.sin(half), axis.z * math.sin(half), math.cos(half))
        _u['turn'] = q * _u['turn']
        return True
    return False


def _update():
    s, places, on, eye = _u['space'], _u['places'], _u['layers'], _u['eye']
    _level()
    turn, rot = _u['turn'], _u['turn'].rotator()
    home = s.world()
    near = s.near()
    k = NEAR / near  # one unit of the universe near the camera, in centimetres
    reach = k * (sm.length(s.seen(home)) + s.radius[home]) if home is not None else 1e5
    back = max(reach * 1.5, 2e5)  # everything else is behind the planet one is at
    far_sky = back * 60
    lines = set(s.line[s.focus])

    def out(v):
        return turn.rotate_vector(unreal.Vector(*v))

    def show(a, yes):
        if a.get_editor_property('hidden') == yes:
            a.set_actor_hidden_in_game(not yes)
            a.set_is_temporarily_hidden_in_editor(not yes)

    names = []
    for i, p in enumerate(places):
        around = p['over']
        close_by = around < 0 or around in lines or i in lines or (around >= 0 and places[around]['over'] in lines and s.radius[around] / max(sm.length(s.seen(around)), 1e-300) > 0.02)
        if not close_by:
            for _, a, _m in _u['looks'][i]:
                show(a, False)
            continue
        d, r = s.seen(i), s.radius[i]
        far = max(sm.length(d), 1e-300)
        ground = home is not None and home in s.line[i]
        draw = k if ground else back * (1 + 0.25 * math.log1p(far / near)) / far
        wide = r / far
        at = eye + out(sm.mul(d, draw))
        gone = home is not None and i != home and s.hidden(i, home)
        for what, a, m in _u['looks'][i]:
            yes, size, spot, spin = True, r * draw / BALL, at, rot
            if what in ('ground', 'air'):
                yes = wide > 0.0004
                spin = unreal.MathLibrary.make_rot_from_xz(out(sm.spun((1, 0, 0), p['spin'])), out((0, 0, 1)))
                sun = sm.spun(_sun(i), -p['spin'])  # the picture turns with the planet
                m.set_vector_parameter_value('Sun', unreal.LinearColor(*sun, 1))
                if what == 'ground':
                    m.set_scalar_parameter_value('Relief', 0.004 * r * draw if places[i]['shape'] != 'disc' else 0.01 * r * draw)
                    m.set_scalar_parameter_value('Close', 1 - sm.smooth(0.02, 0.35, (far - r) / r if p['shape'] != 'disc' else far / r))
                    for name, layer in (('ShowMagic', 'magic'), ('ShowStates', 'states'), ('Clouds', 'clouds')):
                        m.set_scalar_parameter_value(name, float(on[layer] and not (layer == 'states' and p.get('nobody'))))
                else:
                    size *= 1.025
                    yes = yes and far > r * 1.03 and (p['shape'] == 'globe' or (p['km'] or 0) > 15000)
            elif what == 'patch':
                size *= 1.0005
                seen = 1.0
                if p['bent']:  # not from behind the horizon
                    b = sm.mul(s.seen(around), -1 / s.radius[around])
                    seen = sm.smooth(-0.12, 0.05, sm.dot(sm.unit(b), p['up']) - 1 / max(1.0, sm.length(b)))
                yes = wide > 0.01 and seen > 0
                m.set_vector_parameter_value('Sun', unreal.LinearColor(*_sun(i), 1))
                m.set_scalar_parameter_value('Near', sm.smooth(1.2, 0.1, sm.length(sm.mul(s.seen(home), 1 / r)) - s.radius[home] / r) if home is not None else 0)
                m.set_scalar_parameter_value('Show', seen * (sm.smooth(0.01, 0.06, wide) if p['bent'] else 1.0))
            else:
                m.set_scalar_parameter_value('Far', far_sky)
                if what == 'homes':
                    yes = ground and not gone and wide > 0.004
                    m.set_scalar_parameter_value('Grow', size)
                    m.set_scalar_parameter_value('Far', far * k * 0.97)
                elif what == 'stars':
                    m.set_scalar_parameter_value('Shine', 0.35 + 0.65 * sm.smooth(0.2, 2.0, far / r))
                    size, spot = 1e6 / BALL, eye + out(sm.mul(d, 1e6 / r))
                elif what == 'mist':
                    m.set_scalar_parameter_value('Shine', 1.0 if far > r else 0.35 + 0.65 * far / r)
                    size, spot = 1e6 / BALL, eye + out(sm.mul(d, 1e6 / r))
                elif what in ('orbit', 'ideas'):
                    clear = 1.0 if home is None else sm.smooth(6, 40, sm.length(s.seen(home)) / s.radius[home])  # not across the sky of a planet one is at
                    yes = on['orbits'] and wide > 0.02 and clear > 0
                    size, spot = 1e6 / BALL, eye + out(sm.mul(d, 1e6 / r))
                    m.set_scalar_parameter_value('Shine', clear)
                elif what == 'way':
                    yes = on['realms'] and s.focus == around
                    o = s.seen(around)
                    size, spot = 1e6 / BALL, eye + out(sm.mul(o, 1e6 / s.radius[around]))
                elif what == 'sun':
                    yes = around in lines or i in lines or wide > 0.001
                    m.set_scalar_parameter_value('Grow', max(p['sun']['size'] * r / far * 3.0, 0.02 if i in lines else 0.004))
                    size, spot = 1.0, eye + out(sm.mul(d, 1000 / far))
                elif what == 'realm':
                    yes = on['realms'] and i not in lines
                    m.set_scalar_parameter_value('Real', 0)
                    m.set_scalar_parameter_value('Grow', wide)
                    m.set_scalar_parameter_value('Shine', 0.6 * (1 - sm.smooth(0.5, 1.2, wide)))
                    size, spot = 1.0, eye + out(sm.mul(d, 1000 / far))
                elif what == 'mark':
                    yes = on['labels'] and not gone and wide < 0.02 and i != s.focus
                    size, spot = 1.0, eye + out(sm.mul(d, 1000 / far))
                    if ground:
                        m.set_scalar_parameter_value('Far', max(20.0, far * k * 0.98))
            show(a, yes)
            if yes:
                a.set_actor_location_and_rotation(spot, spin if what not in ('sun', 'mark', 'realm') else unreal.Rotator(0, 0, 0), False, True)
                a.set_actor_scale3d(unreal.Vector(size, size, size))
        if not gone and (i not in lines or wide < 0.4) and (around in lines or around < 0 or wide > 0.03):
            names.append((4 if p['story'] else 3, p['name'], d, max(20.0, far * k) if ground else back * 0.98, i))
    f = places[s.focus]
    for i in {s.focus, home} - {None}:  # states of the planet, towns of the region
        if places[i]['shape'] not in ('globe', 'tile', 'disc') or sm.length(s.seen(i)) > s.radius[i] * 4:
            continue
        for q in places[i]['spots']:
            if places[i]['shape'] == 'globe' and f['shape'] == 'tile':
                continue
            d = sm.add(s.seen(i), tuple(q['at']), s.radius[i])
            if home is None or not behind_home(d, home):
                names.append((2 if q['big'] else 1, q['name'], d, max(20.0, sm.length(d) * k), None))
    _names(names if on['labels'] else [], out, eye)
    a, m = _u['stars']
    m.set_scalar_parameter_value('Far', far_sky * 1.2)
    m.set_scalar_parameter_value('Shine', 0.5 * (1 - sm.smooth(2, 5, sm.length(s.seen(0)))))
    a.set_actor_location_and_rotation(eye, rot, False, True)
    a.set_actor_scale3d(unreal.Vector(1e4, 1e4, 1e4))


def behind_home(d, home):
    return sm.behind(d, _u['space'].seen(home), _u['space'].radius[home])


def _names(names, out, eye):
    """The names that fit without lying on each other, the story's places first."""
    turn = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_level_viewport_camera_info()[1]
    fwd, right, up = (g(turn) for g in (unreal.MathLibrary.get_forward_vector, unreal.MathLibrary.get_right_vector, unreal.MathLibrary.get_up_vector))
    taken, shown = [], []
    for rank, name, d, far, i in sorted(names, key=lambda n: (-n[0], sm.length(n[2]))):
        v = out(sm.unit(d))
        z = v.dot(fwd)
        if z < 0.2 or len(shown) >= LABELS:
            continue
        x, y = v.dot(right) / z, v.dot(up) / z
        size = 0.034 if rank >= 3 else 0.027 if rank == 2 else 0.021
        box = (x - 0.01, y - size * 0.7, x + size * 0.56 * len(name) + 0.02, y + size * 0.7)
        if any(box[0] < b[2] and b[0] < box[2] and box[1] < b[3] and b[1] < box[3] for b in taken):
            continue
        taken.append(box)
        shown.append((name, v, far, size, rank, i))
    for n in range(max(len(shown), len(_u['words']))):
        t = _u['words'].get(n)
        if n >= len(shown):
            if not t[0].get_editor_property('hidden'):
                t[0].set_actor_hidden_in_game(True)
                t[0].set_is_temporarily_hidden_in_editor(True)
            continue
        name, v, far, size, rank, i = shown[n]
        if t is None:
            a = _spawn(unreal.TextRenderActor)
            a.text_render.set_text_material(_u['mats']['text'])
            a.text_render.set_editor_property('translucency_sort_priority', 10)  # over a region's map
            a.text_render.set_vertical_alignment(unreal.VerticalTextAligment.EVRTA_TEXT_CENTER)
            a.text_render.set_world_size(100)
            t = _u['words'][n] = [a, None, None]
        a = t[0]
        if a.get_editor_property('hidden'):
            a.set_actor_hidden_in_game(False)
            a.set_is_temporarily_hidden_in_editor(False)
        if t[1] != name:
            a.text_render.set_text(name)
            t[1] = name
        story = rank == 4
        if t[2] != rank:
            a.text_render.set_text_render_color(unreal.Color(r=255, g=214, b=130, a=255) if story else unreal.Color(r=214, g=228, b=255, a=255) if rank == 3 else unreal.Color(r=200, g=200, b=200, a=255))
            t[2] = rank
        a.set_actor_location_and_rotation(eye + (v + right * 0.013) * far, unreal.Rotator(-turn.roll, -turn.pitch, turn.yaw + 180), False, True)
        a.set_actor_scale3d(unreal.Vector(1, 1, 1) * (size * far / 100))
