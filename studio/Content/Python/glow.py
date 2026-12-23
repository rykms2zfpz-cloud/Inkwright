"""The elemental aura (M15 step 15k): a glowing see-through layer drawn over the whole character.

Each mesh of the character gets an overlay material: Unreal draws the mesh a second time with it. The overlay is
unlit and additive, pushed a little outward along the surface, and glows most at the edges (fresnel), so the
character looks wrapped in light of the aura's colour. One material per colour, kept for next time.
The light wanders over the body, and flame hair licks and flickers: both are moved by their material (step 5.6), because
Unreal's particle systems can't be built from Python.
"""
import unreal

import body_cut
import ear_hide

FOLDER = '/Game/Inkwright/Parts'
PUSH_CM = 0.8  # how far the glow sits outside the skin
STRENGTH = 2.2
# P: place (cm), T: seconds. Slow bright patches rising over the body, between about half and one and a half.
WANDER = '''
float a = sin(P.z * 0.09 - T * 1.7 + sin(P.x * 0.11 + T * 0.6) * 1.4);
float b = sin(P.x * 0.13 + P.y * 0.17 + T * 1.1 + sin(P.z * 0.05 - T * 0.9) * 1.8);
return 1.0 + 0.32 * a + 0.22 * b;
'''
# Flame hair, made around the forehead bone: the scalp ends about 11 cm above it. The tips move, the roots stay.
FLAME = 'M_Flame_v1'  # bump when the look changes
LICK = '''
float w = saturate((P.z - 3.0) / 15.0); w *= w;
float s = sin(T * 6.3 - P.z * 0.42 + P.x * 0.7) + 0.6 * sin(T * 10.1 - P.z * 0.75 + P.y * 0.9);
float c = cos(T * 5.2 - P.z * 0.38 + P.y * 0.8) + 0.6 * sin(T * 8.7 - P.z * 0.6 - P.x * 0.8);
float up = sin(T * 8.3 + P.x * 1.1 + P.y * 0.7) + 0.5 * sin(T * 13.0 - P.x * 0.6 + P.y * 1.3);
return w * float3(1.5 * s, 1.5 * c, 1.6 * up);
'''
FIRE = '''
float h = saturate((P.z - 6.0) / 16.0);
float f = 0.85 + 0.2 * sin(T * 9.0 - P.z * 0.8 + P.x) + 0.12 * sin(T * 17.0 + P.y * 1.4);
return f * lerp(float3(3.6, 0.62, 0.03), float3(2.2, 0.12, 0.005), h);  // little green, or it burns white
'''


def _shader(mat, code, place, y):
    """A small HLSL program with the place P and the time T."""
    mel = unreal.MaterialEditingLibrary
    time = mel.create_material_expression(mat, unreal.MaterialExpressionTime, -1100, y + 100)
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, -800, y)
    node.set_editor_property('code', code)
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT3 if 'float3' in code else unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    inputs = []
    for name in ('P', 'T'):
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        inputs.append(ci)
    node.set_editor_property('inputs', inputs)
    mel.connect_material_expressions(place, '', node, 'P')
    mel.connect_material_expressions(time, '', node, 'T')
    return node


def flame_material():
    path = f'{FOLDER}/{FLAME}'
    eal = unreal.EditorAssetLibrary
    if eal.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(FLAME, FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    place = mel.create_material_expression(mat, unreal.MaterialExpressionLocalPosition, -1100, 0)
    mel.connect_material_property(_shader(mat, FIRE, place, 0), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    lick = _shader(mat, LICK, place, 400)
    turn = mel.create_material_expression(mat, unreal.MaterialExpressionTransform, -500, 400)
    turn.set_editor_property('transform_source_type', unreal.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_LOCAL)
    turn.set_editor_property('transform_type', unreal.MaterialVectorCoordTransform.TRANSFORM_WORLD)
    mel.connect_material_expressions(lick, '', turn, '')
    mel.connect_material_property(turn, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    mel.recompile_material(mat)
    eal.save_loaded_asset(mat)
    return mat


def _lin(hexcol):
    h = (hexcol or '#ff6a10').lstrip('#')
    return [(int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4)]


def aura_material(hexcol):
    hexcol = (hexcol or '#ff6a10').lower()
    path = f'{FOLDER}/M_Aura4_{hexcol.lstrip("#")}'  # 4: it stops where the body is cut; the name changes with the look
    eal = unreal.EditorAssetLibrary
    if eal.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(path.rsplit('/', 1)[1], FOLDER, unreal.Material,
                                                                  unreal.MaterialFactoryNew())
    mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_ADDITIVE)
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    fres = mel.create_material_expression(mat, unreal.MaterialExpressionFresnel, -600, 0)
    fres.set_editor_property('exponent', 4.0)
    fres.set_editor_property('base_reflect_fraction', 0.05)
    col = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -600, 200)
    col.set_editor_property('constant', unreal.LinearColor(*[c * STRENGTH for c in _lin(hexcol)], 1.0))
    mul = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -300, 100)
    mel.connect_material_expressions(fres, '', mul, 'A')
    mel.connect_material_expressions(col, '', mul, 'B')
    place = mel.create_material_expression(mat, unreal.MaterialExpressionWorldPosition, -1100, 700)
    moving = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -150, 100)
    mel.connect_material_expressions(mul, '', moving, 'A')
    mel.connect_material_expressions(_shader(mat, WANDER, place, 700), '', moving, 'B')
    # not where another creature's legs or head stand, and not round human ears that are hidden
    _, _, off, rest = ear_hide.offset(mat, -1900, 1100)
    vi = mel.create_material_expression(mat, unreal.MaterialExpressionVertexInterpolator, -900, 1000)
    mel.connect_material_expressions(rest, '', vi, '')
    there = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, 0, 100)
    mel.connect_material_expressions(moving, '', there, 'A')
    mel.connect_material_expressions(body_cut.keep(mat, vi, -700, 1000), '', there, 'B')
    mel.connect_material_property(there, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    nrm = mel.create_material_expression(mat, unreal.MaterialExpressionVertexNormalWS, -600, 400)
    push = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -300, 400)
    push.set_editor_property('const_b', PUSH_CM)
    mel.connect_material_expressions(nrm, '', push, 'A')
    both = mel.create_material_expression(mat, unreal.MaterialExpressionAdd, -100, 400)
    mel.connect_material_expressions(push, '', both, 'A')
    mel.connect_material_expressions(off, '', both, 'B')
    mel.connect_material_property(both, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    mel.recompile_material(mat)
    eal.save_loaded_asset(mat)
    return mat


def aura_on(comps, hexcol, below=None, side=100000.0, above=0.0, no_ears=False):
    """Puts the aura over every mesh of the character (comps: name -> skeletal mesh component), but not where the body is
    left out (body_cut.gone); `no_ears`: the human ears are hidden."""
    mat = aura_material(hexcol)
    done = 0
    for name, comp in comps.items():
        if isinstance(comp, unreal.MeshComponent):
            mid = unreal.MaterialLibrary.create_dynamic_material_instance(comp, mat)
            mid.set_vector_parameter_value('Gone', unreal.LinearColor(*body_cut.gone(name, below, side, above)))
            for key, v in (ear_hide.where(comp) if no_ears and name == 'Face' else {}).items():
                mid.set_vector_parameter_value(key, unreal.LinearColor(*v))
            comp.set_overlay_material(mid)
            done += 1
    if not done:
        raise RuntimeError('no meshes to put the aura on')
    return done
