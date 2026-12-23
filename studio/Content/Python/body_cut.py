"""Custom bodies (M15 step 15f): leaves out MetaHuman's own legs where a lower body (horse, snake, spider, fish tail)
takes their place.

Hiding bones needs the editor to refresh the body every frame, which Unreal pauses when the window is not in use, so
the cut is done in the skin material instead: a copy of MetaHuman's skin material chain whose see-through mask also
drops everything below a height, measured on the body at rest (so the cut stays put whatever the pose). The body
gets a live instance of that copy carrying all of the character's own skin settings; the face is untouched.
"""
import unreal

FOLDER = '/Game/Inkwright/Parts/BodyCut'
VERSION = 'v5'  # bump when the cut changes: the copied chain is made again
CUT = 'InkwrightCutZ'
SIDE = 'InkwrightCutX'  # further out than this are the hands: they hang below the hips and stay
mel = unreal.MaterialEditingLibrary

# Keep a pixel when its rest-pose height is above the cut (a very low cut keeps everything).
CODE = 'return P.z > Cut || abs(P.x) > Side ? 1.0 : 0.0;'


def _chain(mat):
    """The instance chain from `mat` up to its base material, base last."""
    out = [mat]
    while isinstance(out[-1], unreal.MaterialInstance):
        parent = out[-1].get_editor_property('parent')
        if parent is None:
            break
        out.append(parent)
    return out


def _leaf(path):
    return path.rsplit('/', 1)[-1].split('.')[0]


def _copy(asset, name):
    path = f'{FOLDER}/{name}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path), False
    return unreal.EditorAssetLibrary.duplicate_asset(asset.get_path_name().split('.')[0], path), True


def _cut_master(base, code=CODE, mark=None):
    """A copy of the skin base material whose opacity mask also drops pixels below `InkwrightCutZ`."""
    mat, new = _copy(base, f'{_leaf(base.get_path_name())}_{mark or f"Cut_{VERSION}"}')
    if not new:
        return mat
    # MetaHuman's skin bundles its outputs into one 'material attributes' value: unpack it, cut its mask, pack it again
    bundled = mat.get_editor_property('use_material_attributes')
    if bundled:
        last = mel.get_material_property_input_node(mat, unreal.MaterialProperty.MP_MATERIAL_ATTRIBUTES)
        last_out = mel.get_material_property_input_node_output_name(mat, unreal.MaterialProperty.MP_MATERIAL_ATTRIBUTES)
        if last is None:
            raise RuntimeError('the skin material has no output to cut')
        brk = mel.create_material_expression(mat, unreal.MaterialExpressionBreakMaterialAttributes, -900, 1200)
        mel.connect_material_expressions(last, last_out or '', brk, '')
        make = mel.create_material_expression(mat, unreal.MaterialExpressionMakeMaterialAttributes, -500, 1200)
        for name in mel.get_material_expression_input_names(make):
            if name != 'OpacityMask':
                mel.connect_material_expressions(brk, name, make, name)
        old, old_out = brk, 'OpacityMask'
    else:
        old = mel.get_material_property_input_node(mat, unreal.MaterialProperty.MP_OPACITY_MASK)
        old_out = mel.get_material_property_input_node_output_name(mat, unreal.MaterialProperty.MP_OPACITY_MASK) if old else ''
    pos = mel.create_material_expression(mat, unreal.MaterialExpressionPreSkinnedPosition, -1600, 1400)
    vi = mel.create_material_expression(mat, unreal.MaterialExpressionVertexInterpolator, -1400, 1400)
    mel.connect_material_expressions(pos, '', vi, '')
    cut = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -1400, 1500)
    cut.set_editor_property('parameter_name', CUT)
    cut.set_editor_property('default_value', -100000.0)
    side = mel.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -1400, 1600)
    side.set_editor_property('parameter_name', SIDE)
    side.set_editor_property('default_value', 100000.0)
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, -1200, 1400)
    node.set_editor_property('code', code)
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    inputs = []
    for name in ('P', 'Cut', 'Side'):
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        inputs.append(ci)
    node.set_editor_property('inputs', inputs)
    mel.connect_material_expressions(vi, '', node, 'P')
    mel.connect_material_expressions(cut, '', node, 'Cut')
    mel.connect_material_expressions(side, '', node, 'Side')
    out = node
    if old is not None:
        out = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -1000, 1400)
        mel.connect_material_expressions(old, old_out or '', out, 'A')
        mel.connect_material_expressions(node, '', out, 'B')
    if bundled:
        mel.connect_material_expressions(out, '', make, 'OpacityMask')
        mel.connect_material_property(make, '', unreal.MaterialProperty.MP_MATERIAL_ATTRIBUTES)
    else:
        mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED)
        mel.connect_material_property(out, '', unreal.MaterialProperty.MP_OPACITY_MASK)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def _cut_parent(mid, master=_cut_master, mark=f'Cut_{VERSION}'):
    """The copied chain for the body's own material (made once): each saved instance above the character's live one
    is copied and re-parented onto the cut base, so every static switch and preset stays as MetaHuman set it.
    `master` and `mark`: another change of the base material, and what its copies are called (ear_hide)."""
    chain = _chain(mid)
    saved = [m for m in chain[1:] if not m.get_path_name().startswith('/Engine/Transient')]
    if not saved or not isinstance(saved[-1], unreal.Material):
        raise RuntimeError('the body material is not built on a saved MetaHuman skin material')
    parent = master(saved[-1])
    for inst in reversed(saved[:-1]):
        copy, new = _copy(inst, f'{_leaf(inst.get_path_name())}_{mark}')
        if new:
            mel.set_material_instance_parent(copy, parent)
            unreal.EditorAssetLibrary.save_loaded_asset(copy)
        parent = copy
    return parent


NOTHING = (-100000.0, 100000.0, 100000.0, 0.0)  # 'Gone' for a whole body: below, side, above


def keep(mat, pos, x, y):
    """For materials drawn over the body (scales, aura, the view inside): 1 where the body is there, 0 where it was left
    out, by the 'Gone' setting. They draw the whole mesh again, so without this a snake body has human legs too.
    `pos`: the node with the pixel's place at rest."""
    gone = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, x, y + 150)
    gone.set_editor_property('parameter_name', 'Gone')
    gone.set_editor_property('default_value', unreal.LinearColor(*NOTHING))
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, x + 400, y)
    node.set_editor_property('code', 'return (P.z > G.x || abs(P.x) > G.y) && P.z < G.z ? 1.0 : 0.0;')
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    inputs = []
    for name in 'PG':
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        inputs.append(ci)
    node.set_editor_property('inputs', inputs)
    mel.connect_material_expressions(pos, '', node, 'P')
    mel.connect_material_expressions(gone, 'RGBA', node, 'G')
    return node


def gone(name, below=None, side=100000.0, above=0.0):
    """The 'Gone' setting for the Body or Face mesh: the body is left out below a height but not further out than `side`
    (the hands), the head above one."""
    low = below if name == 'Body' and below is not None else NOTHING[0]
    return [float(low), float(side), float(above or NOTHING[2]), 0.0]


def apply(body, cut_z, side=100000.0):
    """Leaves out the body below `cut_z` (cm, body at rest) and not further out than `side` (the hands). Returns the live material, or None when nothing is cut."""
    if cut_z is None:
        return None
    mats = body.get_materials()
    if not mats:
        return None
    current = mats[0]
    parent = _cut_parent(current)
    mid = body.create_dynamic_material_instance(0, parent)
    if isinstance(current, unreal.MaterialInstance):
        mid.copy_material_instance_parameters(current, False)  # the character's own skin, textures included
    mid.set_scalar_parameter_value(CUT, float(cut_z))
    mid.set_scalar_parameter_value(SIDE, float(side))
    return mid
