"""The elemental aura (M15 step 15k): a glowing see-through layer drawn over the whole character.

Each mesh of the character gets an overlay material: Unreal draws the mesh a second time with it. The overlay is
unlit and additive, pushed a little outward along the surface, and glows most at the edges (fresnel), so the
character looks wrapped in light of the aura's colour. One material per colour, kept for next time.
"""
import unreal

FOLDER = '/Game/Inkwright/Parts'
PUSH_CM = 0.8  # how far the glow sits outside the skin
STRENGTH = 2.2


def _lin(hexcol):
    h = (hexcol or '#ff6a10').lstrip('#')
    return [(int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4)]


def aura_material(hexcol):
    hexcol = (hexcol or '#ff6a10').lower()
    path = f'{FOLDER}/M_Aura2_{hexcol.lstrip("#")}'  # 2: second look (softer); the name changes with the look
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
    mel.connect_material_property(mul, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    nrm = mel.create_material_expression(mat, unreal.MaterialExpressionVertexNormalWS, -600, 400)
    push = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -300, 400)
    push.set_editor_property('const_b', PUSH_CM)
    mel.connect_material_expressions(nrm, '', push, 'A')
    mel.connect_material_property(push, '', unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    mel.recompile_material(mat)
    eal.save_loaded_asset(mat)
    return mat


def aura_on(comps, hexcol):
    """Puts the aura over every mesh of the character (comps: name -> skeletal mesh component)."""
    mat = aura_material(hexcol)
    done = 0
    for comp in comps.values():
        if isinstance(comp, unreal.MeshComponent):
            comp.set_overlay_material(mat)
            done += 1
    if not done:
        raise RuntimeError('no meshes to put the aura on')
    return done
