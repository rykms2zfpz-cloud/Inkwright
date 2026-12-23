"""Hides MetaHuman's human ears under animal ears (step 5.6, ADR 098).

Animal ears sit on top of the head, so the human ones have to go. MetaHuman's face can't be reshaped that far, and a
hole in the skin would show the inside of the head. So a copy of the head's skin material (body_cut's way) shrinks each
ear to a small spot on the side of the head, and the skin around it stretches over the place. The character itself is not changed; without animal ears it wears its own material again."""
import unreal

import body_cut

VERSION = 'v3'  # bump when the shader changes: the copied chain is made again
MARK = f'Ears_{VERSION}'
L, R = 'InkwrightEarL', 'InkwrightEarR'  # where the ears are: x, y, z at rest (cm), and the size of the head
EAR_BONES = ('FACIAL_L_Ear', 'FACIAL_R_Ear')
EYES_CM = 6.0
mel = unreal.MaterialEditingLibrary

# Round the ear, in ear sizes (r = 1: its rim): everything up to EAR shrinks to a small spot, and the skin from there
# to OUT stretches over the place. P: at rest (cm); the skull bulges about as a ball of 11 cm does.
PLACE = '''
float4 E = P.x > 0 ? L : R;
float k = max(E.w, 0.01);
float2 at = E.yz + float2(-0.5, 0.2) * k;
float2 d = (P.yz - at) / k;
float r = length(d / float2(3.4, 4.9));
const float EAR = 0.8, OUT = 1.5, SPOT = 0.03;
float on = (E.w > 0 && r < OUT && abs(P.x) - abs(E.x) + 0.045 * k * dot(d, d) > -3.0 * k) ? 1.0 : 0.0;
float r2 = r < EAR ? r * SPOT / EAR : lerp(SPOT, OUT, (r - EAR) / (OUT - EAR));
float2 q = d * (r > 0.001 ? r2 / r : 0.04);
float w = 1.0 - smoothstep(EAR, EAR * 1.5, r);
'''
PUSH = PLACE + '''
float spot = abs(E.x) + k * (0.1 - 0.045 * dot(q, q));
float skin = abs(P.x) + k * 0.045 * (dot(d, d) - dot(q, q));
return on * float3(sign(P.x) * (lerp(skin, spot, w) - abs(P.x)), (q - d) * k);
'''
# The light falls on the spot, and on the crease behind the ear, as on the skull there.
NORMAL = PLACE + '''
float3 skull = normalize(float3(sign(P.x), 0.09 * q.x, 0.05 * q.y));
return normalize(lerp(N, skull, on * (1.0 - smoothstep(EAR * 1.1, OUT, r))));
'''


def _custom(mat, code, out, inputs, x, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, x, y)
    node.set_editor_property('code', code)
    node.set_editor_property('output_type', out)
    cis = []
    for name, _, _ in inputs:
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        cis.append(ci)
    node.set_editor_property('inputs', cis)
    for name, src, pin in inputs:
        mel.connect_material_expressions(src, pin, node, name)
    return node


def _turn(mat, src, a, b, x, y):
    t = mel.create_material_expression(mat, unreal.MaterialExpressionTransform, x, y)
    t.set_editor_property('transform_source_type', a)
    t.set_editor_property('transform_type', b)
    mel.connect_material_expressions(src, '', t, '')
    return t


def offset(mat, x, y):
    """The nodes that move the ears in, for a material's World Position Offset. Returns (position, ears, offset, position at
    rest after the move); without
    the two ear settings nothing moves. Also used by skin_layers, so scales and bark follow the skin."""
    pos = mel.create_material_expression(mat, unreal.MaterialExpressionPreSkinnedPosition, x, y)
    ears = []
    for i, name in enumerate((L, R)):
        p = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, x, y + 100 + 200 * i)
        p.set_editor_property('parameter_name', name)
        p.set_editor_property('default_value', unreal.LinearColor(0, 0, 0, 0))
        ears.append((name[-1], p, 'RGBA'))
    push = _custom(mat, PUSH, unreal.CustomMaterialOutputType.CMOT_FLOAT3, [('P', pos, '')] + ears, x + 400, y)
    moved = mel.create_material_expression(mat, unreal.MaterialExpressionAdd, x + 700, y + 150)
    mel.connect_material_expressions(pos, '', moved, 'A')
    mel.connect_material_expressions(push, '', moved, 'B')
    return pos, ears, _turn(mat, push, unreal.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_LOCAL,
                            unreal.MaterialVectorCoordTransform.TRANSFORM_WORLD, x + 700, y), moved


def _master(base):
    mat, new = body_cut._copy(base, f'{body_cut._leaf(base.get_path_name())}_{MARK}')
    if not new:
        return mat
    if not mat.get_editor_property('use_material_attributes'):
        raise RuntimeError('the head material is not built the way MetaHuman builds it')
    attr = unreal.MaterialProperty.MP_MATERIAL_ATTRIBUTES
    last = mel.get_material_property_input_node(mat, attr)
    last_out = mel.get_material_property_input_node_output_name(mat, attr)
    brk = mel.create_material_expression(mat, unreal.MaterialExpressionBreakMaterialAttributes, -900, 2200)
    mel.connect_material_expressions(last, last_out or '', brk, '')
    make = mel.create_material_expression(mat, unreal.MaterialExpressionMakeMaterialAttributes, -300, 2200)
    for name in mel.get_material_expression_input_names(make):
        if name not in ('WorldPositionOffset', 'Normal'):
            mel.connect_material_expressions(brk, name, make, name)
    pos, ears, world, _ = offset(mat, -1900, 2400)
    f3 = unreal.CustomMaterialOutputType.CMOT_FLOAT3
    src, dst = unreal.MaterialVectorCoordTransformSource, unreal.MaterialVectorCoordTransform
    old = mel.create_material_expression(mat, unreal.MaterialExpressionAdd, -700, 2400)
    mel.connect_material_expressions(brk, 'WorldPositionOffset', old, 'A')
    mel.connect_material_expressions(world, '', old, 'B')
    mel.connect_material_expressions(old, '', make, 'WorldPositionOffset')
    # the pixel's place at rest comes from the vertices; the skin's own direction is turned to the head's space and back
    vi = mel.create_material_expression(mat, unreal.MaterialExpressionVertexInterpolator, -1700, 2900)
    mel.connect_material_expressions(pos, '', vi, '')
    n_in = mel.create_material_expression(mat, unreal.MaterialExpressionTransform, -1500, 3000)
    tangent = bool(mat.get_editor_property('tangent_space_normal'))
    n_in.set_editor_property('transform_source_type', src.TRANSFORMSOURCE_TANGENT if tangent else src.TRANSFORMSOURCE_WORLD)
    n_in.set_editor_property('transform_type', dst.TRANSFORM_LOCAL)
    mel.connect_material_expressions(brk, 'Normal', n_in, '')
    flat = _custom(mat, NORMAL, f3, [('P', vi, ''), ('N', n_in, '')] + ears, -1200, 2900)
    back = _turn(mat, flat, src.TRANSFORMSOURCE_LOCAL, dst.TRANSFORM_TANGENT if tangent else dst.TRANSFORM_WORLD, -800, 2900)
    mel.connect_material_expressions(back, '', make, 'Normal')
    mel.connect_material_property(make, '', attr)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def _local(face, bone):
    return face.get_socket_transform(bone, unreal.RelativeTransformSpace.RTS_COMPONENT).translation


def where(face):
    """Where the ears are and how big the head is: the two settings of the shader."""
    l, r = (_local(face, b) for b in EAR_BONES)
    k = max(0.5, min(2.0, (_local(face, 'FACIAL_L_Eye') - _local(face, 'FACIAL_R_Eye')).length() / EYES_CM))
    return {L: [l.x, l.y, l.z, k], R: [r.x, r.y, r.z, k]}


def apply(face):
    """Takes the ears off the character's face mesh. Returns how many skin materials (one per detail level) were changed."""
    ears = where(face)
    done = 0
    for i, (slot, mat) in enumerate(zip(face.get_material_slot_names(), face.get_materials())):
        if mat is None or not str(slot).startswith('head_'):
            continue
        parent = body_cut._cut_parent(mat, _master, MARK)
        mid = face.create_dynamic_material_instance(i, parent)
        if isinstance(mat, unreal.MaterialInstance):
            mid.copy_material_instance_parameters(mat, False)  # the character's own skin
        for name, v in ears.items():
            mid.set_vector_parameter_value(name, unreal.LinearColor(*v))
        done += 1
    return done
