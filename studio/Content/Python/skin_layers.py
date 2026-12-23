"""Inkwright Studio skin layers (M15 step 15d): scales, bark, stone, crystal, seams, glowing markings, gills, water and
slime bodies, and metal joints.

MetaHuman's own skin stays as it is. On top of it, Studio draws a second, see-through material: Unreal's overlay
material, on the Body and Face meshes. One shader makes every layer from the skin's rest-pose position (so the
pattern stays on the skin when the body moves): it is painted where a layer is on and left clear elsewhere.
Each character gets its own instance with the layers, the skin and mark colours, and where its joints are (seams
and metal joints follow the neck, waist, shoulders, elbows and knees). Where MetaHuman paints the base clothing
(top and briefs) into the skin, nothing is drawn, so the clothing always shows."""
import unreal

import body_cut
import ear_hide

FOLDER = '/Game/Inkwright/Parts'
MASTER = f'{FOLDER}/M_Inkwright_SkinLayers_v14'  # bump the version when CODE changes

# layer id -> (parameter, channel). A = scales, coverage, bark, stone; B = crystal, runes, graft, markings;
# C = gills, water, slime, metal joints; D = slit pupils, glowing eyes (painted on the front of the eyeballs, which are
# part of the Face mesh, so they turn with the eyes).
LAYERS = {
    'partial-scales': ('A', 0), 'full-scales': ('A', 0), 'bark-skin': ('A', 2), 'stone-skin': ('A', 3),
    'crystal-skin': ('B', 0), 'rune-seams': ('B', 1), 'graft-seams': ('B', 2), 'glowing-markings': ('B', 3),
    'gills': ('C', 0), 'water-body': ('C', 1), 'slime-body': ('C', 2), 'mechanical-joints': ('C', 3),
    'slit-pupils': ('D', 0), 'glowing-eyes': ('D', 1),
}

# HLSL for the custom node. Inputs: P rest-pose position (cm), Sk skin colour, Mk mark colour, A/B/C layers,
# J (neck z, waist z, shoulder x, knee z), E (elbow x, elbow z, knee x, -), K (pelvis z, spine_04 z, spine_05 z,
# torso half-width: where the clothing is), Mode 0 = colour + opacity, 1 = glow.
CODE = r'''
struct InkNoise {
  float3 h3(float3 p) {
    p = float3(dot(p, float3(127.1, 311.7, 74.7)), dot(p, float3(269.5, 183.3, 246.1)), dot(p, float3(113.5, 271.9, 124.6)));
    return frac(sin(p) * 43758.5453);
  }
  float2 vor(float3 x) {
    float3 i = floor(x), f = frac(x);
    float d1 = 8, d2 = 8;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
      float3 g = float3(a, b, c);
      float3 r = g + h3(i + g) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return float2(sqrt(d1), sqrt(d2) - sqrt(d1));
  }
  float vn(float3 x) {
    float3 i = floor(x), f = frac(x);
    f = f * f * (3 - 2 * f);
    float n000 = h3(i).x, n100 = h3(i + float3(1, 0, 0)).x, n010 = h3(i + float3(0, 1, 0)).x, n110 = h3(i + float3(1, 1, 0)).x;
    float n001 = h3(i + float3(0, 0, 1)).x, n101 = h3(i + float3(1, 0, 1)).x, n011 = h3(i + float3(0, 1, 1)).x, n111 = h3(i + float3(1, 1, 1)).x;
    return lerp(lerp(lerp(n000, n100, f.x), lerp(n010, n110, f.x), f.y), lerp(lerp(n001, n101, f.x), lerp(n011, n111, f.x), f.y), f.z);
  }
  float fbm(float3 x) { return 0.5 * vn(x) + 0.25 * vn(x * 2.03) + 0.125 * vn(x * 4.01) + 0.0625 * vn(x * 8.1); }
};
InkNoise n;
float3 col = Sk; float al = 0; float3 glow = 0;
float a;
// scales: partial ones gather on the back, forearms, neck and cheeks
if (A.x > 0) {
  float bias = 0.3 * (1 - smoothstep(-8, -1, P.y)) + 0.3 * smoothstep(J.z * 1.25, J.z * 1.8, abs(P.x))
             + 0.3 * smoothstep(J.x - 16, J.x - 3, P.z) * (1 - smoothstep(J.x + 3, J.x + 9, P.z))
             + 0.3 * smoothstep(J.x + 4, J.x + 12, P.z) * smoothstep(2.2, 6.0, abs(P.x)) * smoothstep(0.0, 6.0, P.y);
  float m = A.y >= 0.99 ? 1 : saturate((n.fbm(P * 0.035) + bias - (0.95 - A.y)) * 6);
  float2 v = n.vor(P / 1.2);
  float3 c = Sk * lerp(0.45, 1.08, smoothstep(0.0, 0.12, v.y)) * (0.85 + 0.3 * n.vn(P * 0.5));
  a = A.x * m; col = lerp(col, c, a); al = max(al, a);
}
if (A.z > 0) {  // bark: long vertical ridges
  float2 v = n.vor(P * float3(1 / 1.6, 1 / 1.6, 1 / 7.0));
  float3 c = Sk * (0.35 + 0.75 * smoothstep(0.0, 0.2, v.y)) * (0.8 + 0.4 * n.fbm(P * 0.3));
  a = A.z; col = lerp(col, c, a); al = max(al, a);
}
if (A.w > 0) {  // stone: big plates with cracks
  float2 v = n.vor(P / 4.5);
  float3 c = Sk * (0.25 + 0.8 * smoothstep(0.0, 0.08, v.y)) * (0.75 + 0.5 * n.fbm(P * 0.8));
  a = A.w; col = lerp(col, c, a); al = max(al, a);
}
if (B.x > 0) {  // crystal patches with facets that catch light
  float m = saturate((n.fbm(P * 0.05 + 7) - (1.05 - B.x)) * 6);
  float2 v = n.vor(P / 2.5);
  float3 c = lerp(float3(0.7, 0.9, 1.0), Mk, 0.3) * (0.6 + 0.6 * v.x);
  a = 0.8 * m; col = lerp(col, c, a); al = max(al, a);
  glow += Mk * 0.6 * m * (1 - smoothstep(0.0, 0.05, v.y));
}
// seams where body parts join: neck, waist, shoulders, knees
float sd = min(abs(P.z - J.x), abs(P.z - J.y));
if (P.z > J.y + 20 && P.z < J.x) sd = min(sd, abs(abs(P.x) - J.z));
sd = min(sd, abs(P.z - J.w));
float along = P.x + P.y + P.z;
if (B.z > 0) {  // graft seams: dark joins with stitches
  float ln = 1 - smoothstep(0.25, 0.6, sd);
  float stitch = (frac(along * 0.7) < 0.12 && sd < 1.4) ? 1 : 0;
  a = B.z * max(ln, stitch); col = lerp(col, Sk * 0.3 + float3(0.08, 0.02, 0.02), a); al = max(al, a);
}
if (B.y > 0) {  // rune seams: glowing lines with rune marks
  float ln = 1 - smoothstep(0.2, 0.5, sd);
  float rune = (sd < 1.3 && frac(along * 0.5) < 0.3) ? 0.8 : 0;
  a = B.y * max(ln, rune); col = lerp(col, Mk, a); al = max(al, a); glow += Mk * 5 * a;
}
if (B.w > 0) {  // glowing markings: thin veins
  float veins = 1 - smoothstep(0.0, 0.035, abs(n.fbm(P * 0.09) - 0.47)) * smoothstep(0.0, 0.02, abs(n.fbm(P * 0.09) - 0.47) + 0.02);
  a = B.w * veins * 0.9; col = lerp(col, Mk, a); al = max(al, a); glow += Mk * 4 * a;
}
if (C.x > 0) {  // gills: three slits on each side of the neck
  float g = (P.z > J.x + 1 && P.z < J.x + 8 && abs(P.x) > 3 && abs(P.x) < 6.5 && P.y > -4 && frac(P.z * 0.6) < 0.2) ? 1 : 0;
  a = C.x * g; col = lerp(col, Sk * 0.25, a); al = max(al, a);
}
if (C.y > 0) {  // water body
  float3 c = (Sk * 0.7 + float3(0.05, 0.15, 0.3)) * (0.8 + 0.4 * n.fbm(P * 0.15));
  a = C.y * 0.8; col = lerp(col, c, a); al = max(al, a); glow += c * 0.15 * C.y;
}
if (C.z > 0) {  // slime body
  float3 c = Sk * (0.75 + 0.5 * n.fbm(P * 0.2));
  a = C.z * 0.8; col = lerp(col, c, a); al = max(al, a);
}
if (C.w > 0) {  // metal joints at shoulders, elbows and knees
  float3 q = float3(abs(P.x), 0, P.z);
  float d = min(min(length(q - float3(J.z, 0, J.x - 8)), length(q - float3(E.x, 0, E.y))), length(q - float3(E.z, 0, J.w)));
  float ring = 1 - smoothstep(4.0, 4.6, d);
  float3 c = float3(0.5, 0.5, 0.52) * (frac(d * 1.2) < 0.2 ? 0.55 : 1.0);
  a = C.w * ring; col = lerp(col, c, a); al = max(al, a);
}
// eyes: Y = the left eye's centre (the right one mirrors it); Ey = eye colour
float3 ec = float3(abs(P.x) - abs(Y.x), P.y - Y.y, P.z - Y.z);
float er = length(ec), lat = length(ec.xz);
if (er > 0.9 && er < 1.45 && ec.y > 0.8 && lat < 0.75) {
  if (D.y > 0) {
    float g = 1 - smoothstep(0.42, 0.62, lat);
    col = lerp(col, Ey, g); al = max(al, 0.7 * g); glow += Ey * 2.5 * g;
  }
  if (D.x > 0 && abs(ec.z) < 0.42 && abs(ec.x) < 0.1 * (1 - (ec.z / 0.42) * (ec.z / 0.42))) {
    col = float3(0.01, 0.01, 0.01); al = 1; glow = 0;
  }
}
// keep the base clothing layer visible (HANDOFF-BUILDERS Part 0): MetaHuman paints the top and briefs into the skin,
// so no layer is drawn where they are (K: pelvis z, spine_04 z, spine_05 z, torso half-width)
// (S: the colour already drawn underneath; the clothing is grey or white, skin never is)
float band = 0;
if (abs(P.x) < K.w + 1 && P.z > K.y - 12 && P.z < max(K.z + 9, J.x + 4)) band = 1;  // up to the straps
if (abs(P.x) < K.w + 3 && P.z > K.x - 19 && P.z < K.x + 12) band = 1;
float mx = max(S.r, max(S.g, S.b)), mn = min(S.r, min(S.g, S.b));
float clothes = band * (1 - smoothstep(0.1, 0.16, (mx - mn) / max(mx, 0.0001)));
al *= 1 - clothes; glow *= 1 - clothes;
if (P.z < G.x && abs(P.x) <= G.y) { al = 0; glow = 0; }  // another creature's legs stand here (body_cut)
if (E.w > 0 && P.z > E.w) { al = 0; glow = 0; }  // an animal head stands here (head_swap)
return Mode < 0.5 ? float4(col, al) : float4(glow, 0);
'''


def _param(mat, mel, name, x, y):
    p = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, x, y)
    p.set_editor_property('parameter_name', name)
    return p


def _custom(mat, mel, mode, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, -400, y)
    node.set_editor_property('code', CODE)
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT4)
    node.set_editor_property('description', 'Inkwright skin layers')
    names = ['P', 'S', 'Sk', 'Mk', 'Ey', 'A', 'B', 'C', 'D', 'J', 'E', 'K', 'Y', 'G', 'Mode']
    inputs = []
    for nm in names:
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', nm)
        inputs.append(ci)
    node.set_editor_property('inputs', inputs)
    return node


def master():
    """The shared skin-layer material, made once."""
    if unreal.EditorAssetLibrary.does_asset_exist(MASTER):
        return unreal.load_asset(MASTER)
    mel = unreal.MaterialEditingLibrary
    folder, name = MASTER.rsplit('/', 1)
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, folder, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property('translucency_lighting_mode', unreal.TranslucencyLightingMode.TLM_SURFACE_PER_PIXEL_LIGHTING)  # lit by every lamp
    mat.set_editor_property('used_with_skeletal_mesh', True)
    # the rest-pose position comes from the vertex shader
    # (under animal ears the human ones are gone, ear_hide: the layers and their pattern move with the skin)
    _, _, off, pos = ear_hide.offset(mat, -1900, 1100)
    mel.connect_material_property(off, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    vi = mel.create_material_expression(mat, unreal.MaterialExpressionVertexInterpolator, -900, 0)
    mel.connect_material_expressions(pos, '', vi, '')
    scene = mel.create_material_expression(mat, unreal.MaterialExpressionSceneColor, -1100, 300)
    params = {nm: _param(mat, mel, nm, -800, 120 + 90 * i) for i, nm in enumerate(['Sk', 'Mk', 'Ey', 'A', 'B', 'C', 'D', 'J', 'E', 'K', 'Y', 'G'])}
    for mode, y in ((0, 0), (1, 500)):
        node = _custom(mat, mel, mode, y)
        const = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -600, y + 400)
        const.set_editor_property('r', float(mode))
        mel.connect_material_expressions(vi, '', node, 'P')
        mel.connect_material_expressions(scene, '', node, 'S')
        for nm, p in params.items():  # all four values (RGBA), not just RGB
            mel.connect_material_expressions(p, 'RGBA', node, nm)
        mel.connect_material_expressions(const, '', node, 'Mode')
        if mode == 0:
            rgb = mel.create_material_expression(mat, unreal.MaterialExpressionComponentMask, -150, y)
            for ch, on in zip('rgba', (True, True, True, False)):
                rgb.set_editor_property(ch, on)
            alpha = mel.create_material_expression(mat, unreal.MaterialExpressionComponentMask, -150, y + 120)
            for ch, on in zip('rgba', (False, False, False, True)):
                alpha.set_editor_property(ch, on)
            mel.connect_material_expressions(node, '', rgb, '')
            mel.connect_material_expressions(node, '', alpha, '')
            mel.connect_material_property(rgb, '', unreal.MaterialProperty.MP_BASE_COLOR)
            mel.connect_material_property(alpha, '', unreal.MaterialProperty.MP_OPACITY)
            shine = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, 0, y + 240)  # no gleam where nothing is drawn
            shine.set_editor_property('const_b', 0.35)
            mel.connect_material_expressions(alpha, '', shine, 'A')
            mel.connect_material_property(shine, '', unreal.MaterialProperty.MP_SPECULAR)
        else:
            glow = mel.create_material_expression(mat, unreal.MaterialExpressionComponentMask, -150, y)
            for ch, on in zip('rgba', (True, True, True, False)):
                glow.set_editor_property(ch, on)
            mel.connect_material_expressions(node, '', glow, '')
            mel.connect_material_property(glow, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    rough = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -150, 300)
    rough.set_editor_property('r', 0.55)
    mel.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def _instance(values):
    """A material instance for one look (layers, colours, joints), kept and reused when the same look comes back."""
    import hashlib
    key = hashlib.sha1(repr(sorted((k, [round(x, 2) for x in v]) for k, v in values.items())).encode()).hexdigest()[:12]
    path = f'{FOLDER}/MI_SkinLayers14_{key}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    folder, name = path.rsplit('/', 1)
    mi = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, folder, unreal.MaterialInstanceConstant,
                                                                  unreal.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(mi, master())
    for k, v in values.items():
        mel.set_material_instance_vector_parameter_value(mi, k, unreal.LinearColor(*v))
    mel.update_material_instance(mi)
    unreal.EditorAssetLibrary.save_loaded_asset(mi)
    return mi


def _lin(h, default):
    h = (h or default).lstrip('#')
    return [(int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4)]


def _local(comp, bone):
    return comp.get_socket_transform(bone, unreal.RelativeTransformSpace.RTS_COMPONENT).translation


def apply(comps, layer_ids, tones=None, coverage=0.35, no_ears=False, neck=0.0, below=None, side=100000.0):
    """Draws the layers over the Body and Face meshes (`no_ears`: the human ears are hidden; `neck`: nothing above
    this height, where an animal head stands; `below` and `side`: nothing where the legs are cut). Returns the layer ids it drew."""
    want = [l for l in layer_ids if l in LAYERS]
    if not want:
        return []
    body = comps['Body']
    j = unreal.LinearColor(_local(body, 'neck_01').z, _local(body, 'spine_01').z, abs(_local(body, 'upperarm_l').x),
                           _local(body, 'calf_l').z)
    el, kn = _local(body, 'lowerarm_l'), _local(body, 'calf_l')
    e = unreal.LinearColor(abs(el.x), el.z, abs(kn.x), neck)
    k = [_local(body, 'pelvis').z, _local(body, 'spine_04').z, _local(body, 'spine_05').z, abs(_local(body, 'upperarm_l').x) + 1.5]
    vals = {'A': [0.0, coverage, 0.0, 0.0], 'B': [0.0] * 4, 'C': [0.0] * 4, 'D': [0.0] * 4}
    for l in want:
        p, ch = LAYERS[l]
        vals[p][ch] = 1.0
    if 'full-scales' in want:
        vals['A'][1] = 1.0
    if 'crystal-skin' in want:
        vals['B'][0] = 0.3  # crystal: patches over about a third of the body
    tones = tones or {}
    sk = _lin(tones.get('skin'), '#c8a088')
    mk = _lin(tones.get('mark'), '#7fd0ff')
    ey = _lin(tones.get('eyes'), '#e8d070')
    face = comps.get('Face')
    eye = _local(face, 'FACIAL_L_Eye') if face is not None else unreal.Vector(3, 9, 160)
    values = {'Sk': sk + [1.0], 'Mk': mk + [1.0], 'Ey': ey + [1.0], 'A': vals['A'], 'B': vals['B'], 'C': vals['C'],
              'D': vals['D'], 'Y': [eye.x, eye.y, eye.z, 0.0],
              'J': [j.r, j.g, j.b, j.a], 'E': [e.r, e.g, e.b, e.a], 'K': k}
    for name in ('Body', 'Face'):
        comp = comps.get(name)
        if comp is not None:
            bare = ear_hide.where(comp) if name == 'Face' and no_ears else {}
            comp.set_overlay_material(_instance({**values, 'G': body_cut.gone(name, below, side), **bare}))
    return want


def scales_on(comp, tones=None):
    """Full scales in the character's skin colour over a part of its own (a fish or snake tail): no joints, eyes or
    clothing to keep clear there."""
    tones = tones or {}
    far = [100000.0] * 4
    values = {'Sk': _lin(tones.get('skin'), '#c8a088') + [1.0], 'Mk': _lin(tones.get('mark'), '#7fd0ff') + [1.0],
              'Ey': _lin(tones.get('eyes'), '#e8d070') + [1.0], 'A': [1.0, 1.0, 0.0, 0.0], 'B': [0.0] * 4,
              'C': [0.0] * 4, 'D': [0.0] * 4, 'Y': far, 'J': far, 'E': far, 'K': [-100000.0, -100000.0, -100000.0, 0.0],
              'G': list(body_cut.NOTHING)}
    comp.set_overlay_material(_instance(values))
