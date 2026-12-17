"""Exports the open character: .glb (glTF exporter), .fbx (asset export task), PNG views (Movie Render Queue).
Pipeline: build_meta_human (UE Optimized) -> export_geometry (combined skeletal mesh into the project) -> file export.
Names per the UE 5.8 docs; verify parameter struct fields in the spike."""
import os

import unreal


def _sub():
    return unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def _build(character, folder='/Game/Inkwright/Built'):
    sub = _sub()
    params = unreal.MetaHumanCharacterEditorBuildParameters()
    params.set_editor_property('pipeline_type', 'UE Optimized')  # check: enum or name in 5.8
    params.set_editor_property('pipeline_quality', unreal.MetaHumanQualityLevel.HIGH)
    params.set_editor_property('absolute_build_path', f"{folder}/{character.get_name()}")
    sub.build_meta_human(character, params)


def _geometry(character, folder='/Game/Inkwright/Export'):
    lib = unreal.MetaHumanCharacterExportBlueprintLibrary
    p = unreal.MetaHumanGeometryExportParams()
    p.set_editor_property('project_path', f"{folder}/{character.get_name()}")  # check field names in the spike
    lib.export_geometry(character, p)
    return unreal.load_asset(f"{folder}/{character.get_name()}/{character.get_name()}_Combined")  # check asset name


def export(character, req):
    folder = req['folder']
    name = req.get('name') or character.get_name()
    os.makedirs(folder, exist_ok=True)
    files = []
    sub = _sub()
    added = sub.try_add_object_to_edit(character)  # export_geometry requires the character open for editing
    try:
        _build(character)
        mesh = _geometry(character)
    finally:
        if added:
            sub.remove_object_to_edit(character)

    if 'glb' in req.get('formats', []):
        opts = unreal.GLTFExportOptions()
        opts.set_editor_property('export_vertex_skin_weights', True)
        opts.set_editor_property('export_morph_targets', True)
        opts.set_editor_property('export_animation_sequences', True)
        path = os.path.join(folder, f'{name}.glb')
        unreal.GLTFExporter.export_to_gltf(mesh, path, opts, set())
        files.append(path)

    if 'fbx' in req.get('formats', []):
        task = unreal.AssetExportTask()
        task.set_editor_property('object', mesh)
        task.set_editor_property('filename', os.path.join(folder, f'{name}.fbx'))
        task.set_editor_property('automated', True)
        task.set_editor_property('prompt', False)
        task.set_editor_property('exporter', unreal.SkeletalMeshExporterFBX())
        unreal.Exporter.run_asset_export_task(task)
        files.append(task.get_editor_property('filename'))

    if 'png' in req.get('formats', []) and not req.get('minor'):
        import turntable
        files += turntable.stills(character, folder, name)
    return files
