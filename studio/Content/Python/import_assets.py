"""Registered assets in Inkwright Studio (M15 step 15a, ADR 061).

Inkwright keeps an asset registry (electron/studio/assets.cjs) for models that do not come from make_parts.py: the
author's own Blender work, Character Creator exports, cleaned-up image-to-3D meshes. With each character it sends
the sound entries (`forStudio`): id, what the model is for, its skeleton route and absolute file paths. This module
imports them into /Game/Inkwright/Assets/<id>/v<hash>/ (a new folder whenever their files change) along one of
three routes:

- `metahuman-body`: a skeletal mesh on MetaHuman's own body skeleton. On the stage it follows the body (leader pose),
  like clothing does.
- `own`: a skeletal mesh with a skeleton of its own (a horse body, a creature). Its idle comes with the file, or from
  another registered model (`idleFrom`) through an IK Rig for each skeleton and an IK Retargeter. Chains are found
  from bone names: bones called <chain>_01, <chain>_02 ... form one chain, so models made apart share an idle when
  their chains have the same names.
- `none`: a static mesh.
"""
import hashlib
import os

import unreal

import asset_textures

FOLDER = '/Game/Inkwright/Assets'
MH_SKELETON = '/MetaHumanCharacter/Female/Medium/NormalWeight/Body/metahuman_base_skel'
PAINTED = 'InkwrightPainted'  # 'yes' when the model wears its own textures
TAG = 'InkwrightAsset'  # the files' SHA-256 the imported assets were made from

_eal = unreal.EditorAssetLibrary
_tools = unreal.AssetToolsHelpers.get_asset_tools()


def _folder(entry):
    """Each version of a model gets its own folder (named after its files' hash): a remade model with other bones
    needs a new skeleton, and older versions are never deleted by script (Unreal asks before deleting an asset that
    others still use, and a question hangs a script)."""
    return f"{FOLDER}/{entry['id']}/v{hashlib.sha256(entry['sha256'].encode()).hexdigest()[:12]}"


def _clean(name):
    return ''.join(c if c.isalnum() else '_' for c in name)


def _import(filename, folder, name, ui):
    task = unreal.AssetImportTask()
    for k, v in (('filename', filename), ('destination_path', folder), ('destination_name', name),
                 ('automated', True), ('replace_existing', True), ('save', True)):
        task.set_editor_property(k, v)
    if ui is not None:
        task.set_editor_property('options', ui)
    _tools.import_asset_tasks([task])
    return [str(p) for p in task.get_editor_property('imported_object_paths')]


def _fbx_ui(kind, skeleton=None, animations=False):
    ui = unreal.FbxImportUI()
    ui.set_editor_property('import_materials', False)
    ui.set_editor_property('import_textures', False)
    if kind == 'static':
        ui.set_editor_property('import_mesh', True)
        ui.set_editor_property('import_as_skeletal', False)
        ui.static_mesh_import_data.set_editor_property('combine_meshes', True)
        ui.static_mesh_import_data.set_editor_property('auto_generate_collision', False)
        return ui
    if kind == 'animation':
        ui.set_editor_property('import_mesh', False)
        ui.set_editor_property('mesh_type_to_import', unreal.FBXImportType.FBXIT_ANIMATION)
    else:
        ui.set_editor_property('import_mesh', True)
        ui.set_editor_property('import_as_skeletal', True)
        ui.set_editor_property('mesh_type_to_import', unreal.FBXImportType.FBXIT_SKELETAL_MESH)
        ui.set_editor_property('create_physics_asset', False)
    ui.set_editor_property('import_animations', animations or kind == 'animation')
    if skeleton is not None:
        ui.set_editor_property('skeleton', skeleton)
    return ui


def _glb_options(kind, skeleton=None):
    """How Unreal's glTF importer (Interchange) takes a .glb: one mesh out of all its pieces, or only its motion."""
    p = unreal.InterchangeGenericAssetsPipeline()
    common = p.get_editor_property('common_skeletal_meshes_and_animations_properties')
    mesh = p.get_editor_property('mesh_pipeline')
    if kind == 'static':
        mesh.set_editor_property('combine_static_meshes_behavior', unreal.InterchangeCombineStaticMeshesBehavior.ALL)
        p.get_editor_property('common_meshes_properties').set_editor_property('force_all_mesh_as_type', unreal.InterchangeForceMeshType.IFMT_STATIC_MESH)
    elif kind == 'animation':
        common.set_editor_property('import_only_animations', True)
    else:
        mesh.set_editor_property('combine_skeletal_meshes_behavior', unreal.InterchangeCombineSkeletalMeshesBehavior.BY_SKELETON)
        mesh.set_editor_property('import_static_meshes', False)
        mesh.set_editor_property('create_physics_asset', False)
    if skeleton is not None:
        common.set_editor_property('skeleton', skeleton)
    stack = unreal.InterchangePipelineStackOverride()
    stack.add_pipeline(p)
    return stack


def _options(filename, kind, skeleton=None):
    return (_glb_options if filename.lower().endswith('.glb') else _fbx_ui)(kind, skeleton)


def _loaded(folder, cls):
    for p in _eal.list_assets(folder, recursive=True):  # a .glb is put into folders of its own
        a = unreal.load_asset(p.split('.')[0])
        if isinstance(a, cls):
            yield a


def _first(folder, cls):
    return next(_loaded(folder, cls), None)


def bone_names(mesh):
    pose = mesh.get_editor_property('skeleton').get_reference_pose()
    return [str(n) for n in unreal.AnimPoseExtensions.get_bone_names(pose)]


def chains_of(names):
    """{chain: (first bone, last bone)} for bones named <chain>_NN, in bone order."""
    chains = {}
    for n in names:
        head, _, tail = n.rpartition('_')
        if head and tail.isdigit():
            first, _ = chains.get(head, (n, n))
            chains[head] = (first, n)
    return chains


def _made(name, folder, cls, factory):
    """The asset of that name, made now if it is missing. Assets that reference each other (IK Rigs, retargeters) are
    reused and set up again, never deleted: deleting a referenced asset makes Unreal ask, which hangs a script."""
    path = f'{folder}/{name}'
    if _eal.does_asset_exist(path):
        a = unreal.load_asset(path)
        if isinstance(a, cls):
            return a
    return _tools.create_asset(name, folder, cls, factory)


def ik_rig_for(mesh, folder):
    """An IK Rig with one retarget chain per <chain>_NN group and `root` (or the first bone) as the retarget root."""
    rig = _made('IK_' + mesh.get_name(), folder, unreal.IKRigDefinition, unreal.IKRigDefinitionFactory())
    ctl = unreal.IKRigController.get_controller(rig)
    ctl.set_skeletal_mesh(mesh)
    for c in list(ctl.get_retarget_chains()):
        ctl.remove_retarget_chain(c.get_editor_property('chain_name') if hasattr(c, 'chain_name') else c)
    names = bone_names(mesh)
    ctl.set_retarget_root('root' if 'root' in names else names[0])
    for chain, (start, end) in chains_of(names).items():
        ctl.add_retarget_chain(chain, start, end, '')
    _eal.save_loaded_asset(rig)
    return rig


def retarget_idle(source_mesh, source_anim, target_mesh, folder):
    """The source's idle on the target's skeleton, through an IK Retargeter that maps chains of the same name."""
    src_rig = ik_rig_for(source_mesh, folder)
    tgt_rig = ik_rig_for(target_mesh, folder)
    rtg = _made('RTG_' + target_mesh.get_name(), folder, unreal.IKRetargeter, unreal.IKRetargetFactory())
    ctl = unreal.IKRetargeterController.get_controller(rtg)
    ctl.remove_all_ops()
    ctl.set_ik_rig(unreal.RetargetSourceOrTarget.SOURCE, src_rig)
    ctl.set_ik_rig(unreal.RetargetSourceOrTarget.TARGET, tgt_rig)
    ctl.add_default_ops()
    ctl.assign_ik_rig_to_all_ops(unreal.RetargetSourceOrTarget.SOURCE, src_rig)
    ctl.assign_ik_rig_to_all_ops(unreal.RetargetSourceOrTarget.TARGET, tgt_rig)
    ctl.auto_map_chains(unreal.AutoMapChainType.EXACT, True)
    _eal.save_loaded_asset(rtg)
    made = unreal.IKRetargetBatchOperation.duplicate_and_retarget(
        assets_to_retarget=[_eal.find_asset_data(source_anim.get_path_name())], source_mesh=source_mesh,
        target_mesh=target_mesh, ik_retarget_asset=rtg, search='', replace='', prefix='',
        suffix='_' + _clean(target_mesh.get_name()), target_path=folder, include_referenced_assets=False)
    for a in made or []:
        obj = a.get_asset() if hasattr(a, 'get_asset') else a
        if isinstance(obj, unreal.AnimSequence):
            dest = f'{folder}/A_{target_mesh.get_name()}_Idle'
            src = obj.get_path_name().split('.')[0]
            if src != dest:
                if _eal.does_asset_exist(dest):
                    _eal.delete_asset(dest)
                _eal.rename_asset(src, dest)
            return unreal.load_asset(dest)
    return None


def _paint(mesh, entry, folder, report):
    """The model's own textures, if it has any. True when it wears them; a failure is reported and tried again next time."""
    if not entry.get('textures'):
        # a .glb brings its materials along; without a picture in it the model is painted in the character's colours
        return entry['models'][0].lower().endswith('.glb') and _first(folder, unreal.Texture2D) is not None
    try:
        if not asset_textures.paint(mesh, entry['textures'], folder, _clean(entry['id'])):
            return False
    except Exception as ex:  # the model itself is fine: it is shown in the character's colours
        report['failed'][entry['id']] = f'Its textures could not be used: {ex}'
        return False
    _eal.set_metadata_tag(mesh, PAINTED, 'yes')
    _eal.save_loaded_asset(mesh)
    return True


def ensure(entry, by_id, report):
    """Imports one registry entry unless its files are unchanged. Returns {'mesh', 'anim'} or None."""
    aid, folder = entry['id'], _folder(entry)
    mesh_cls = unreal.StaticMesh if entry['skeleton'] == 'none' else unreal.SkeletalMesh
    mesh = _first(folder, mesh_cls) if _eal.does_directory_exist(folder) else None
    if mesh is not None and _eal.get_metadata_tag(mesh, TAG) == entry['sha256']:
        painted = _eal.get_metadata_tag(mesh, PAINTED) == 'yes' or _paint(mesh, entry, folder, report)  # failed last time: once more
        return {'mesh': mesh, 'anim': _first(folder, unreal.AnimSequence), 'painted': painted}
    model = entry['models'][0]
    name = 'SK_' + _clean(aid) if mesh_cls is unreal.SkeletalMesh else 'SM_' + _clean(aid)
    if entry['skeleton'] == 'none':
        ui = _options(model, 'static')
    elif entry['skeleton'] == 'metahuman-body':
        ui = _options(model, 'skeletal', unreal.load_asset(MH_SKELETON))
    else:
        ui = _options(model, 'skeletal')
    _import(model, folder, name, ui)
    mesh = _first(folder, mesh_cls)
    if mesh is None:
        report['failed'][aid] = f'Unreal did not import {os.path.basename(model)}.'
        return None
    anim = None
    if entry['skeleton'] == 'own' and entry.get('idle'):
        anim = _first(folder, unreal.AnimSequence)  # a .glb can have brought it with the mesh
        if anim is None:
            _import(entry['idle'], folder, 'A_' + name + '_Idle', _options(entry['idle'], 'animation', mesh.get_editor_property('skeleton')))
            anim = _first(folder, unreal.AnimSequence)
    src_id = entry.get('idleFrom')
    if entry['skeleton'] == 'own' and anim is None and src_id:
        src = by_id.get(src_id)
        got = ensure(src, by_id, report) if src else None
        if got and got['anim'] is not None:
            anim = retarget_idle(got['mesh'], got['anim'], mesh, folder)
            report['retargeted'].append(aid)
        else:
            report['failed'][aid] = f'Its idle comes from "{src_id}", which has no idle in Studio.'
    painted = _paint(mesh, entry, folder, report)
    _eal.set_metadata_tag(mesh, TAG, entry['sha256'])
    _eal.save_loaded_asset(mesh)
    report['imported'].append(aid)
    return {'mesh': mesh, 'anim': anim, 'painted': painted}


def run(entries):
    """Imports every entry; {'imported', 'retargeted', 'failed': {id: sentence}, 'assets': {id: {'mesh', 'anim'}}}."""
    report = {'imported': [], 'retargeted': [], 'failed': {}, 'assets': {}}
    by_id = {e['id']: e for e in entries or []}
    for e in entries or []:
        try:
            got = ensure(e, by_id, report)
            if got:
                report['assets'][e['id']] = got
        except Exception as ex:  # one bad model must not stop the others
            report['failed'][e['id']] = f'Could not import it: {ex}'
    return report


def for_race(report, entries):
    """The whole body or creature registered for the character's race (the newest wins), with its entry, or None.
    Inkwright only sends those of the character's main race."""
    for e in reversed(entries or []):
        if e.get('kind') in ('body', 'creature') and e['id'] in report['assets']:
            return e, report['assets'][e['id']]
    return None


def for_part(report, entries, pid):
    """The imported model registered for part `pid` (the newest entry wins), with its entry, or None."""
    for e in reversed(entries or []):
        if e.get('kind') == 'part' and (e.get('for') or {}).get('part') == pid and e['id'] in report['assets']:
            return e, report['assets'][e['id']]
    return None
