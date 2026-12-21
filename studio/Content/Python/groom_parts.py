"""Body grooms for Inkwright Studio (M15 step 15h): fur over the whole body, feathers on arms, shoulders and neck.

Each character's body has its own shape, so the strands are grown on that very body: Studio saves the body's mesh,
Blender grows the strands on it (`make_grooms.py`, next to this file) and Unreal imports them as a groom, which is
bound to the body. (Unreal can also move a groom from one body onto another, but it matches the bodies by texture
coordinates in 0..1, and MetaHuman bodies use the second tile, 1..2.)

Needs Blender 4.2 or later: INKWRIGHT_BLENDER, or the newest one under Program Files/Blender Foundation.
Work files go to <project>/Parts/Grooms/work.
"""
import glob
import os
import re
import subprocess

import unreal

FOLDER = '/Game/Inkwright/Parts/Grooms'
HAIR_MATERIAL = '/MetaHumanCharacter/Materials/MI_Hair'
GROOMS = {  # strand width at the root (cm) and the tip's share of it
    'full-fur': {'width': 0.024, 'tip': 0.3},
    'feathers': {'width': 0.07, 'tip': 0.6},  # downy plumage: short, wide, lying flat
}
HERE = os.path.dirname(os.path.abspath(__file__))


def blender():
    """Where Blender is, or None."""
    env = os.environ.get('INKWRIGHT_BLENDER')
    if env and os.path.exists(env):
        return env
    found = sorted(glob.glob(r'C:\Program Files\Blender Foundation\Blender *\blender.exe'),
                   key=lambda p: [int(x) for x in re.findall(r'\d+', os.path.basename(os.path.dirname(p)))])
    return found[-1] if found else None


def work():
    path = os.path.join(unreal.Paths.project_dir(), 'Parts', 'Grooms', 'work')
    os.makedirs(path, exist_ok=True)
    return path


def export_body(body, path):
    """Save the body's mesh (at rest, its own space) as FBX for Blender."""
    t = unreal.AssetExportTask()
    t.object = body.get_skeletal_mesh_asset()
    t.filename = path
    t.automated, t.prompt, t.replace_identical = True, False, True
    t.exporter = unreal.SkeletalMeshExporterFBX()
    return unreal.Exporter.run_asset_export_task(t)


def grow(body, gid, key, cut_cm=None):
    """The groom asset for this body: grown by Blender on the body, imported as <FOLDER>/<key>_<gid>.
    Returns (groom, None) or (None, why)."""
    exe = blender()
    if exe is None:
        return None, 'blender not found'
    name = re.sub(r'[^A-Za-z0-9_]', '_', f'{key}_{gid}')
    fbx = os.path.join(work(), f'{name}.fbx')
    abc = os.path.join(work(), f'{name}.abc')
    if not export_body(body, fbx):
        return None, 'body export failed'
    args = [exe, '-b', '--factory-startup', '--python', os.path.join(HERE, 'make_grooms.py'), '--', fbx, abc, gid]
    if cut_cm is not None:
        args.append(f'{cut_cm:.2f}')
    run = subprocess.run(args, capture_output=True, text=True, timeout=600)
    if run.returncode != 0 or not os.path.exists(abc):
        return None, 'blender failed: ' + (run.stderr or run.stdout)[-300:]
    dest = f'{FOLDER}/{name}'
    eal = unreal.EditorAssetLibrary
    if eal.does_asset_exist(dest):
        eal.delete_asset(dest)
    opts = unreal.GroomImportOptions()
    conv = opts.get_editor_property('conversion_settings')  # Blender writes Y up; Unreal's default turns it back
    conv.set_editor_property('rotation', unreal.Vector(90, 0, 0))
    conv.set_editor_property('scale', unreal.Vector(1, -1, 1))
    opts.set_editor_property('conversion_settings', conv)
    task = unreal.AssetImportTask()
    task.filename = abc
    task.destination_path = FOLDER
    task.destination_name = name
    task.automated, task.save, task.replace_existing = True, False, True
    task.options = opts
    task.factory = unreal.HairStrandsFactory()  # .abc files go to the mesh importer unless told otherwise
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    if not eal.does_asset_exist(dest):
        return None, 'groom import failed'
    groom = eal.load_asset(dest)
    spec = GROOMS[gid]
    rendering = groom.get_editor_property('hair_groups_rendering')
    for r in rendering:
        geo = r.get_editor_property('geometry_settings')
        geo.set_editor_property('hair_width_override', True)
        geo.set_editor_property('hair_width', spec['width'])
        geo.set_editor_property('hair_root_scale', 1.0)
        geo.set_editor_property('hair_tip_scale', spec['tip'])
        r.set_editor_property('geometry_settings', geo)
    groom.set_editor_property('hair_groups_rendering', rendering)
    return groom, None


def _tint(comp, rgb):
    """MetaHuman's hair material on the groom, its melanin and redness set from the colour (#rrggbb)."""
    base = unreal.EditorAssetLibrary.load_asset(HAIR_MATERIAL)
    if base is None:
        return
    mid = comp.create_dynamic_material_instance(0, base)
    if mid is None or not rgb:
        return
    r, g, b = (int(rgb[i:i + 2], 16) / 255 for i in (1, 3, 5))
    light = (max(r, g, b) + min(r, g, b)) / 2
    mid.set_scalar_parameter_value('hairMelanin', max(0.0, min(1.0, 1.0 - light * 1.15)))
    mid.set_scalar_parameter_value('hairRedness', max(0.0, min(1.0, (r - b) * 1.6)))


def attach(body, gid, key, rgb=None, cut_cm=None):
    """Grow a groom on this body and put it on: a groom actor bound to the body. Returns (actor, None) or (None, why)."""
    groom, why = grow(body, gid, key, cut_cm)
    if groom is None:
        return None, why
    eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    actor = eas.spawn_actor_from_class(unreal.GroomActor, body.get_world_location(), body.get_world_rotation())
    actor.set_actor_label(f'Part {gid}')
    comp = actor.get_component_by_class(unreal.GroomComponent)
    comp.set_groom_asset(groom)
    binding = unreal.GroomLibrary.create_new_groom_binding_asset(groom, body.get_skeletal_mesh_asset(), 100, None, 0)
    if binding is not None:
        comp.set_binding_asset(binding)
    _tint(comp, rgb)
    actor.root_component.attach_to_component(body, '', unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD,
                                             unreal.AttachmentRule.KEEP_WORLD, False)
    return actor, None
