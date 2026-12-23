"""The character on the stage as a 3D file (.glb) for other programs (M18 item 27, ADR 123).

Unreal's glTF exporter paints the skin, the clothing on it and the eyes into pictures and writes skeletons and weights.
Two things it can't do alone: it skips the character, which is a preview and so counts as temporary, unless something that
isn't hangs on it (the markers below); and it can't write strands of hair, so the hair goes along as the flat strips
(cards) MetaHuman keeps for far away. Inkwright checks and repairs the file (electron/studio/files3d.cjs)."""
import math
import os
import time
import traceback

import unreal

import body_cut
import ear_hide
import parts_stage
import skin_layers

CARDS = 'M_HairCards_v1'  # bump when the look changes
_job = {'state': 'idle', 'left': [], 'error': None, 'shape': {}}
_run = {}


def status():
    return dict(_job, left=list(_job['left']))


def start(folder, parts):
    """`parts`: what stage() reported. The file is written on a later tick, so this call answers at once."""
    if _job['state'] == 'running':
        raise RuntimeError('Studio is still making the file before')
    actor = parts_stage.LAST['actor']
    if actor is None:
        raise RuntimeError('nobody is on the stage')
    if parts_stage.LAST.get('stand_in'):
        raise RuntimeError('this character is shown with your own 3D model, so use the file of that model')
    os.makedirs(folder, exist_ok=True)
    _job.update(state='running', left=[], error=None, shape={})
    _run.update(folder=folder, parts=parts or {}, since=time.time(), made=[], tick=unreal.register_slate_post_tick_callback(_tick))


def _eas():
    return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def hair_colour(spec):
    """The strands' colour as plain RGB, the way Unreal's hair shader works it out: melanin, how red, whiteness, dye."""
    c, deep = (spec or {}).get('color') or {}, 5.89
    melanin = -math.log(max(1.0 - min(1.0, float(c.get('Melanin', 0.5))), 0.0001))
    red = float(c.get('Redness', 0.0))
    dark, warm = melanin * (1.0 - red), melanin * red
    dye = str((spec or {}).get('dye') or '').lstrip('#')
    tint = [((int(dye[i:i + 2], 16) / 255.0) ** 2.2) for i in (0, 2, 4)] if len(dye) == 6 else (1.0, 1.0, 1.0)
    rgb = [math.exp(-math.sqrt(dark * a + warm * b + (math.log(max(t, 0.0001)) / deep) ** 2) * deep) for a, b, t in zip((0.506, 0.841, 1.653), (0.343, 0.733, 1.924), tint)]
    white = min(1.0, max(0.0, float(c.get('Whiteness', 0.0))))
    return unreal.LinearColor(*(max(0.006, v + (0.7 - v) * white) for v in rgb), 1.0)


def _card_master(picture):
    """Flat strips with the strands cut out: a colour, and a picture that says where hair is."""
    path = f'{parts_stage.FOLDER}/{CARDS}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(CARDS, parts_stage.FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED)
    mat.set_editor_property('two_sided', True)
    colour = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, -500, 0)
    colour.set_editor_property('parameter_name', 'Colour')
    where = mel.create_material_expression(mat, unreal.MaterialExpressionTextureSampleParameter2D, -500, 300)
    where.set_editor_property('parameter_name', 'Where')
    where.set_editor_property('texture', picture)  # Unreal checks the kind of picture against the one it starts with
    kind, plain = unreal.MaterialSamplerType, picture.get_editor_property('compression_settings') != unreal.TextureCompressionSettings.TC_MASKS
    where.set_editor_property('sampler_type', kind.SAMPLERTYPE_COLOR if picture.get_editor_property('srgb') else kind.SAMPLERTYPE_LINEAR_COLOR if plain else kind.SAMPLERTYPE_MASKS)
    rough = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -500, 600)
    rough.set_editor_property('r', 0.45)
    mel.connect_material_property(colour, '', unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(where, 'R', unreal.MaterialProperty.MP_OPACITY_MASK)
    mel.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(mat)
    mel.get_statistics(mat)  # waits until the shaders are made
    unreal.EditorAssetLibrary.save_asset(path, False)
    return mat


def _marker(mesh=None, label='marker'):
    a = _eas().spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
    a.set_actor_label(label)
    a.static_mesh_component.set_mobility(unreal.ComponentMobility.MOVABLE)
    if mesh:
        a.static_mesh_component.set_static_mesh(mesh)
    _run['made'].append(a)
    return a


def _hair(actor, face):
    """The finest strips of every group of hair, on the head. Returns the slots that have none."""
    without, colour = [], hair_colour(parts_stage.LAST.get('hair'))
    keep = unreal.AttachmentRule.KEEP_WORLD
    for comp in actor.get_components_by_class(unreal.GroomComponent):
        groom, slot = comp.get_editor_property('groom_asset'), comp.get_name()
        if groom is None or not comp.is_visible():  # under an animal head the human hair is hidden
            continue
        best = {}
        for c in groom.get_editor_property('hair_groups_cards'):
            mesh, group, lod = c.get_editor_property('imported_mesh'), c.get_editor_property('group_index'), c.get_editor_property('lod_index')
            textures = c.get_editor_property('textures')
            pictures = [t for t in textures.get_editor_property('textures')]
            usual = textures.get_editor_property('layout') in (unreal.HairTextureLayout.LAYOUT0, unreal.HairTextureLayout.LAYOUT2) and len(pictures) > 1 and pictures[1]
            if mesh and usual and lod >= 0 and (group not in best or lod < best[group][0]):
                best[group] = (lod, mesh, pictures[1])
        if not best:
            without.append(slot)
        for group, (_lod, mesh, picture) in best.items():
            a = _marker(mesh, f'{slot} {group + 1}')
            a.set_actor_location(actor.get_actor_location(), False, False)
            a.attach_to_component(face, 'head', keep, keep, keep, False)
            mat = a.static_mesh_component.create_dynamic_material_instance(0, _card_master(picture))
            mat.set_vector_parameter_value('Colour', colour)
            mat.set_texture_parameter_value('Where', picture)
    return without


def _shape(comps):
    """What Studio only paints away and the file still holds: the legs under a lower body, the head under an animal's, the
    ears under animal ears. The app takes them out (cm, the body at rest)."""
    out = {}
    for name in ('Body', 'Face'):
        mat = next((m for m in comps[name].get_materials() if isinstance(m, unreal.MaterialInstanceDynamic)
                    and any(k in m.get_path_name() for k in ('_Cut_', '_Neck_', '_Ears_'))), None)
        if mat is None:
            continue
        cut = mat.get_scalar_parameter_value(body_cut.CUT)
        if name == 'Body' and cut > -9999:
            out['legs'] = {'below': cut, 'side': mat.get_scalar_parameter_value(body_cut.SIDE)}
        elif name == 'Face' and '_Neck_' in mat.get_path_name():
            out['head'] = {'above': cut}
        elif name == 'Face':
            ears = [mat.get_vector_parameter_value(k) for k in (ear_hide.L, ear_hide.R)]
            out['ears'] = [[c.r, c.g, c.b, c.a] for c in ears if c.a > 0]
    return out


def _export():
    import photos
    actor, parts = parts_stage.LAST['actor'], _run['parts']
    comps = parts_stage._components(actor)
    snap = unreal.AttachmentRule.SNAP_TO_TARGET
    for k in ('Body', 'Face'):
        _marker(label=f'{k} marker').attach_to_component(comps[k], '', snap, snap, snap, False)
    left = []
    try:
        left += [s.lower() for s in _hair(actor, comps['Face'])]
    except Exception:
        unreal.log_warning('[Inkwright] The hair could not go along:\n' + traceback.format_exc())
        left.append('hair')
    how = parts_stage.PLACEMENT
    left += [p for p in parts.get('attached') or [] if how.get(p, {}).get('groom') or p in skin_layers.LAYERS or p == 'elemental-aura']
    options = unreal.GLTFExportOptions()
    options.reset_to_default()
    for k, v in {'export_uniform_scale': 0.01, 'export_vertex_skin_weights': True, 'export_morph_targets': False, 'export_animation_sequences': False, 'export_cameras': False, 'export_lights': False,
                 'export_hidden_in_game': False, 'bake_material_inputs': unreal.GLTFMaterialBakeMode.USE_MESH_DATA, 'make_skinned_meshes_root': True}.items():
        options.set_editor_property(k, v)
    path = os.path.join(_run['folder'], 'character.glb').replace('\\', '/')
    unreal.GLTFExporter.export_to_gltf(photos._world(), path, options, set(photos._staged() + _run['made']))
    if not os.path.exists(path):
        raise RuntimeError('Unreal wrote no file; see the Output Log')
    _job.update(left=left, shape=_shape(comps))


def _tick(_seconds):
    if time.time() - _run['since'] < 0.5:  # let the answer to start() go out first
        return
    unreal.unregister_slate_post_tick_callback(_run['tick'])
    error = None
    try:
        _export()
    except Exception as e:
        unreal.log_error(traceback.format_exc())
        error = str(e)
    for a in _run['made']:
        _eas().destroy_actor(a)
    _run['made'] = []
    _job.update(state='failed' if error else 'done', error=error)
