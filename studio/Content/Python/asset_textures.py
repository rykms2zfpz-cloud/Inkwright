"""A registered model's own textures (ADR 093).

Inkwright sorts the files (electron/studio/textures.cjs) and sends one set per material: {'name', 'base', 'normal',
'flip', 'rough', 'metal', 'ao', 'orm', 'opacity', 'glow'}, each a file path. This module imports them, builds one
material per set and puts it on the model's material slots: a slot gets the set whose name it shares, else the first.
"""
import unreal

_eal = unreal.EditorAssetLibrary
_mel = unreal.MaterialEditingLibrary
_tools = unreal.AssetToolsHelpers.get_asset_tools()
P = unreal.MaterialProperty
# kind: [(output pin of the texture, material input)]
WIRES = {
    'base': [('RGB', P.MP_BASE_COLOR)],
    'normal': [('RGB', P.MP_NORMAL)],
    'rough': [('R', P.MP_ROUGHNESS)],
    'metal': [('R', P.MP_METALLIC)],
    'ao': [('R', P.MP_AMBIENT_OCCLUSION)],
    'orm': [('R', P.MP_AMBIENT_OCCLUSION), ('G', P.MP_ROUGHNESS), ('B', P.MP_METALLIC)],
    'opacity': [('R', P.MP_OPACITY_MASK)],
    'glow': [('RGB', P.MP_EMISSIVE_COLOR)],
}
COLOUR = ('base', 'glow')


def _clean(name):
    return ''.join(c if c.isalnum() else '_' for c in str(name)).lower()


def _texture(filename, folder, name, kind, flip):
    task = unreal.AssetImportTask()
    for k, v in (('filename', filename), ('destination_path', folder), ('destination_name', name),
                 ('automated', True), ('replace_existing', True), ('save', False)):
        task.set_editor_property(k, v)
    _tools.import_asset_tasks([task])
    tex = unreal.load_asset(f'{folder}/{name}')
    if not isinstance(tex, unreal.Texture2D):
        raise RuntimeError(f'Unreal did not import {filename}')
    tex.set_editor_property('srgb', kind in COLOUR)
    if kind == 'normal':
        tex.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_NORMALMAP)
        tex.set_editor_property('flip_green_channel', bool(flip))  # OpenGL maps have it the other way round
    elif kind not in COLOUR:
        tex.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_MASKS)
    _eal.save_loaded_asset(tex)
    return tex


def _material(tset, folder, name, skeletal):
    path = f'{folder}/{name}'
    if _eal.does_asset_exist(path):  # used by the model: emptied and built again, never deleted
        mat = unreal.load_asset(path)
        _mel.delete_all_material_expressions(mat)
    else:
        mat = _tools.create_asset(name, folder, unreal.Material, unreal.MaterialFactoryNew())
    if skeletal:
        mat.set_editor_property('used_with_skeletal_mesh', True)
    if tset.get('opacity'):
        mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED)
        mat.set_editor_property('two_sided', True)
    kinds = [k for k in WIRES if tset.get(k) and not (tset.get('orm') and k in ('rough', 'metal', 'ao'))]
    for i, kind in enumerate(kinds):
        tex = _texture(tset[kind], folder, f'T_{name[2:]}_{kind}', kind, tset.get('flip'))
        node = _mel.create_material_expression(mat, unreal.MaterialExpressionTextureSample, -500, i * 280)
        node.set_editor_property('texture', tex)
        node.set_editor_property('sampler_type', unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL if kind == 'normal' else
                                 unreal.MaterialSamplerType.SAMPLERTYPE_COLOR if kind in COLOUR else
                                 unreal.MaterialSamplerType.SAMPLERTYPE_MASKS)
        for pin, prop in WIRES[kind]:
            if not _mel.connect_material_property(node, pin, prop):
                raise RuntimeError(f'the {kind} texture could not be connected')
    if not (tset.get('rough') or tset.get('orm')):  # Unreal's default of 0.5 looks like plastic on skin and horn
        r = _mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -500, -200)
        r.set_editor_property('r', 0.7)
        _mel.connect_material_property(r, '', P.MP_ROUGHNESS)
    _mel.recompile_material(mat)
    _eal.save_loaded_asset(mat)
    return mat


def set_for(slot, names):
    """Which set a material slot gets: the longest set name it contains (or that contains it), else the first."""
    s = _clean(slot)
    hits = [n for n in names if n and (_clean(n) in s or (len(s) > 2 and s in _clean(n)))]
    return max(hits, key=len) if hits else names[0]


def paint(mesh, sets, folder, name):
    """Puts the sets on the model. True when it now wears its own textures."""
    sets = [s for s in sets or [] if isinstance(s, dict) and s.get('base')]
    if not sets:
        return False
    skeletal = isinstance(mesh, unreal.SkeletalMesh)
    made = {s.get('name', ''): _material(s, folder, f'M_{name}_{_clean(s.get("name") or "own")}', skeletal) for s in sets}
    names = list(made)
    key = 'materials' if skeletal else 'static_materials'
    slots = list(mesh.get_editor_property(key))
    for slot in slots:
        slot.set_editor_property('material_interface', made[set_for(slot.get_editor_property('material_slot_name'), names)])
    mesh.set_editor_property(key, slots)
    return True
