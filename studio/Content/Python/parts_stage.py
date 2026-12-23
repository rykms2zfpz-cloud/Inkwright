"""Inkwright Studio's stage with fantasy parts (M15 step 15).

Each time Inkwright sends a character with its parts, Studio puts the character on the stage (a preview actor in the
level, which follows every change to the MetaHuman Character) and attaches the parts it can build: the easy static
parts of parts.json. Their models come from make_parts.py (Blender, run by part_models.py) as <project>/Parts/<id>.fbx and are
imported once to /Game/Inkwright/Parts. Parts that need more (ears, tails, wings, scales …) come in later steps;
Inkwright tells the author which.

Placement: models are made in the character's frame around an anchor (the forehead, the lower lip, the chest), sized
for an average head; here they are scaled to the character's head (the distance between the eyes) and attached to a
bone, so they move with the head, jaw or chest. Claws and fins are made in their bone's own frame."""
import os
import re

import unreal

TAG = 'InkwrightStage'
FOLDER = '/Game/Inkwright/Parts'
EYES_CM = 6.0  # eye distance of the head the models are made for

# part id -> how it is placed. 'anchor': (component, bone) the model's origin sits on; 'bone': what it follows.
# 'frame': models made in the bone's own frame, attached to each listed bone.
FOREHEAD = ('Face', 'FACIAL_C_Forehead')
HEAD = ('Body', 'head')
PLACEMENT = {
    'ram-horns': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'horn'},
    'bull-horns': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'ivory'},
    'demon-horns': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'horn'},
    'dragon-horns': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'horn'},
    'oni-horns': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'ivory'},
    'antlers': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'antler'},
    'unicorn-horn': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'pearl'},
    'halo': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'halo'},
    'mushroom-cap': {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'mushroom'},
    'tusks': {'anchor': ('Face', 'FACIAL_C_LipLower'), 'bone': ('Face', 'FACIAL_C_Jaw'), 'material': 'ivory'},
    'visible-core': {'anchor': ('Body', 'spine_05'), 'forward_cm': 11.0, 'bone': ('Body', 'spine_05'), 'material': 'core'},
    'claws': {'frame': [('Body', f'{f}_03_{s}') for s in 'lr' for f in ('thumb', 'index', 'middle', 'ring', 'pinky')], 'material': 'claw'},
    'fins': {'frame': [('Body', 'lowerarm_l'), ('Body', 'lowerarm_r')], 'material': 'fin'},
}
# Ears (step 15b). Side ears are made for the left ear and mirrored for the right; animal ears sit on top of the head
# and the human ears are pressed flat (ear_hide.py).
EAR_BONES = [('Face', 'FACIAL_L_Ear'), ('Face', 'FACIAL_R_Ear')]
for _pid, _mat in (('long-elf-ears', 'skin'), ('short-elf-ears', 'skin'), ('goblin-ears', 'skin'), ('fin-ears', 'fin')):
    PLACEMENT[_pid] = {'pair': EAR_BONES, 'bone': HEAD, 'material': _mat, 'skeletal': True}
for _pid, _mat in (('cat-ears', 'fur'), ('wolf-ears', 'fur'), ('fox-ears', 'fur'), ('rabbit-ears', 'fur'), ('round-beast-ears', 'fur'),
                   ('dog-ears', 'fur'), ('deer-ears', 'fur'), ('bat-ears', 'skin')):
    PLACEMENT[_pid] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': _mat, 'skeletal': True}
ANIMAL_EARS = {'cat-ears', 'wolf-ears', 'fox-ears', 'rabbit-ears', 'round-beast-ears', 'dog-ears', 'deer-ears', 'bat-ears'}
# Tails and wings (step 15c): skeletal meshes with a bone chain and an idle loop (15e), on the pelvis and upper back,
# scaled to the body. Skin tails: mouse, demon, lizard, dragon; the rest are furred.
PELVIS = ('Body', 'pelvis')
UPPER_BACK = ('Body', 'spine_05')
for _pid in ('cat-tail', 'tiger-tail', 'lion-tail', 'monkey-tail', 'wolf-tail', 'dog-tail', 'fox-tail', 'horse-tail', 'bear-tail',
             'deer-tail', 'rabbit-tail', 'fox-tails-multiple'):
    PLACEMENT[_pid] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'fur', 'skeletal': True, 'body': True}
for _pid in ('mouse-tail', 'demon-tail', 'lizard-tail', 'dragon-tail'):
    PLACEMENT[_pid] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'skin', 'skeletal': True, 'body': True}
for _pid, _mat in (('bat-wings', 'skin'), ('dragon-wings', 'skin'), ('feathered-wings', 'fur'), ('angelic-wings', 'feather'),
                   ('insect-wings', 'insect')):
    PLACEMENT[_pid] = {'anchor': UPPER_BACK, 'bone': UPPER_BACK, 'material': _mat, 'skeletal': True, 'body': True}
# Custom bodies (step 15f): a lower body takes the place of the legs. Studio cuts MetaHuman's body below the hips
# (body_cut.py) and lifts the character so its pelvis sits at the model's waist height ('waist', metres, for the
# body the models are made for), then attaches the model to the pelvis. A lower body brings its own tail and feet.
# Hooves, talons and root feet take the place of the feet: the body is cut just above the ankles.
CUT_BELOW_PELVIS_CM = 8.0
CUT_ABOVE_ANKLE_CM = 4.0
LOWER = {'fish-tail': 0.94, 'snake-body': 0.94, 'horse-body': 1.30, 'spider-body': 1.05}
PLACEMENT['fish-tail'] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'skin', 'skeletal': True, 'body': True, 'scales': True}
PLACEMENT['snake-body'] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'skin', 'skeletal': True, 'body': True, 'scales': True}
PLACEMENT['horse-body'] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'fur', 'second': 'hoof', 'body': True}
PLACEMENT['spider-body'] = {'anchor': PELVIS, 'bone': PELVIS, 'material': 'chitin', 'body': True}
FEET = [('Body', 'foot_l'), ('Body', 'foot_r')]
for _pid, _mat in (('hooves', 'hoof'), ('talons', 'talon'), ('root-feet', 'root')):
    PLACEMENT[_pid] = {'pair': FEET, 'bone': None, 'material': _mat, 'feet': True}
# Half width and depth of the waist the models are made for (make_parts HIP_W, HIP_D); they are scaled to the character's
# own hips (body_fit), a little larger, so the ring lies over the skin.
HIP_REF_CM = (20.5, 13.7)
FIT = 1.03
# Goat legs: from the middle of the thigh (the body is cut there), scaled to it and stretched so the hoof meets the floor.
CUT_THIGH = 0.52  # how far up from the knee to the hip
LEG_OVERLAP_CM = 1.5
LEG_REF_CM = (8.5, 8.8, 78.0)  # half width, half depth and height of the thigh the leg is made for (make_parts)
PLACEMENT['digitigrade-legs'] = {'pair': [('Body', 'thigh_l'), ('Body', 'thigh_r')], 'bone': None, 'material': 'fur',
                                 'second': 'hoof', 'legs': True}
# Leaf hair (dryad, treefolk) and a second pair of arms (insectkin), step 15j.
PLACEMENT['leaf-hair'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'leaf', 'second': 'blossom'}
PLACEMENT['extra-arms'] = {'anchor': ('Body', 'spine_03'), 'bone': ('Body', 'spine_03'), 'material': 'chitin', 'body': True, 'skeletal': True}
# Effects (step 15k). Flame hair is a glowing model; the aura is a glowing layer drawn over the body (glow.py).
PLACEMENT['flame-hair'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'flame'}
# Arm wings (harpy): three feather pieces per arm, each following its own bone and stretched along its segment.
ARM_SEGMENTS = [('upperarm', 'lowerarm', 'arm-wings-upper', 28.0), ('lowerarm', 'hand', 'arm-wings-lower', 25.0),
                ('hand', 'middle_03', 'arm-wings-hand', 17.0)]
PLACEMENT['arm-wings'] = {'segments': ARM_SEGMENTS, 'material': 'fur'}
# Face parts (step 15i): around a face bone, following the head (fangs and the muzzle too: the face rests closed).
NOSE_TIP = ('Face', 'FACIAL_C_NoseTip')
PLACEMENT['muzzle'] = {'head': True}  # a whole animal head (make_heads, head_swap)
for _kind, _mat in (('reptile', 'skin'), ('bull', 'fur'), ('wolf', 'fur')):
    PLACEMENT[f'head-{_kind}'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': _mat, 'second': 'snout', 'scales': _kind == 'reptile'}
    PLACEMENT[f'head-{_kind}-face'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'iris', 'second': 'pupil'}
PLACEMENT['beak'] = {'anchor': NOSE_TIP, 'bone': HEAD, 'material': 'talon'}
PLACEMENT['whiskers'] = {'anchor': NOSE_TIP, 'bone': HEAD, 'material': 'whisker'}
PLACEMENT['mandibles'] = {'anchor': ('Face', 'FACIAL_C_LipLower'), 'bone': ('Face', 'FACIAL_C_Jaw'), 'material': 'chitin'}
PLACEMENT['antennae'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'chitin', 'skeletal': True}
PLACEMENT['compound-eyes'] = {'pair': [('Face', 'FACIAL_L_Eye'), ('Face', 'FACIAL_R_Eye')], 'bone': HEAD,
                              'material': 'compound'}
PLACEMENT['extra-eyes'] = {'anchor': FOREHEAD, 'bone': HEAD, 'material': 'insect-eyes'}
PLACEMENT['fangs'] = {'anchor': ('Face', 'FACIAL_C_LipUpper'), 'bone': HEAD, 'material': 'ivory'}
# Grooms: strands grown on the character's own body (groom_parts), tinted with a colour word.
PLACEMENT['full-fur'] = {'groom': True, 'tone': 'fur'}
PLACEMENT['feathers'] = {'groom': True, 'tone': 'fur'}
import body_cut  # noqa: E402
import body_fit  # noqa: E402
import ear_hide  # noqa: E402
import head_swap  # noqa: E402
import human_hair  # noqa: E402
import skin_tint  # noqa: E402
import glow  # noqa: E402
import part_models  # noqa: E402
import groom_parts  # noqa: E402
import moods  # noqa: E402  (breathing, walking, moods)
import inner_layers  # noqa: E402  (mana channels, organs and bones that show through the skin)
import import_assets  # noqa: E402  (registered models, step 15a)
import skin_layers  # noqa: E402  (scales, bark, stone, slit pupils … are drawn over the skin, not attached)
TOP_OF_HEAD = 1.1  # the crown is about a tenth above the head bone
HEIGHT_CM = 154.7  # head bone height of the body the tails and wings are made for

SUPPORTED = sorted(PLACEMENT)
TINTED = {'skin': 0.55, 'fur': 0.9}  # painted in the character's colours (Inkwright sends them): roughness

# material kind -> (base colour, roughness, emissive colour or None)
MATERIALS = {
    'horn': ((0.12, 0.10, 0.08), 0.45, None),
    'ivory': ((0.72, 0.66, 0.52), 0.4, None),
    'antler': ((0.28, 0.20, 0.13), 0.7, None),
    'pearl': ((0.85, 0.83, 0.88), 0.25, None),
    'halo': ((1.0, 0.85, 0.4), 0.3, (6.0, 4.8, 1.8)),
    'mushroom': ((0.55, 0.07, 0.04), 0.6, None),
    'claw': ((0.06, 0.05, 0.05), 0.3, None),
    'fin': ((0.08, 0.40, 0.42), 0.35, None),
    'core': ((0.2, 0.8, 1.0), 0.2, (1.0, 6.0, 9.0)),
    'feather': ((0.92, 0.9, 0.86), 0.7, (0.25, 0.22, 0.12)),
    'insect': ((0.55, 0.75, 0.8), 0.15, (0.05, 0.12, 0.14)),
    'hoof': ((0.05, 0.04, 0.035), 0.35, None),
    'chitin': ((0.012, 0.01, 0.014), 0.38, None),
    'insect-eyes': ((0.004, 0.004, 0.004), 0.45, None),  # dark, dull-shining eyes
    'compound': ((0.012, 0.003, 0.0015), 0.55, None),  # faceted insect eyes: matte, or the facets mirror the room
    'snout': ((0.012, 0.009, 0.009), 0.35, None),  # nose, nostrils and lips of an animal head
    'iris': ((0.6, 0.3, 0.02), 0.12, None),
    'pupil': ((0.0, 0.0, 0.0), 0.1, None),
    'whisker': ((0.86, 0.84, 0.8), 0.45, None),
    'talon': ((0.36, 0.28, 0.12), 0.55, None),
    'root': ((0.17, 0.11, 0.06), 0.85, None),
    'leaf': ((0.02, 0.07, 0.012), 0.6, None),
    'blossom': ((0.9, 0.55, 0.65), 0.55, None),
}

LAST = {'actor': None, 'stand_in': None}  # the character last put on the stage (tests and the camera use it)
_eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
_sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def _asset_name(pid):
    return 'SM_' + re.sub(r'[^A-Za-z0-9]', '_', pid)


def _parts_dir():
    return os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), 'Parts')


def mesh_for(pid, skeletal=False):
    """The part's static mesh, imported from <project>/Parts/<id>.fbx (again whenever that file changes). None when
    there is no model."""
    path = f'{FOLDER}/{_asset_name(pid)}'
    fbx = os.path.join(_parts_dir(), pid + '.fbx')
    stamp = str(int(os.path.getmtime(fbx))) if os.path.isfile(fbx) else None
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        mesh = unreal.load_asset(path)
        kind_ok = isinstance(mesh, unreal.SkeletalMesh) == skeletal
        if kind_ok and (stamp is None or unreal.EditorAssetLibrary.get_metadata_tag(mesh, 'InkwrightModel') == stamp):
            return mesh  # up to date (or the model file is gone: keep what was imported)
    if stamp is None:
        return None
    _forget(_asset_name(pid))  # a remade model: the old mesh, skeleton and idle loop go, so the new bones fit
    ui = unreal.FbxImportUI()
    ui.set_editor_property('import_mesh', True)
    ui.set_editor_property('import_as_skeletal', skeletal)
    if skeletal:  # tails and wings: keep their bones
        ui.set_editor_property('mesh_type_to_import', unreal.FBXImportType.FBXIT_SKELETAL_MESH)
        ui.set_editor_property('import_animations', True)   # the idle loop (step 15e)
        ui.set_editor_property('create_physics_asset', False)
    ui.set_editor_property('import_materials', False)
    ui.set_editor_property('import_textures', False)
    if not skeletal:
        ui.static_mesh_import_data.set_editor_property('combine_meshes', True)
        ui.static_mesh_import_data.set_editor_property('auto_generate_collision', False)
    task = unreal.AssetImportTask()
    for k, v in (('filename', fbx), ('destination_path', FOLDER), ('destination_name', _asset_name(pid)),
                 ('automated', True), ('replace_existing', True), ('save', True), ('options', ui)):
        task.set_editor_property(k, v)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    if not unreal.EditorAssetLibrary.does_asset_exist(path):
        return None
    mesh = unreal.load_asset(path)
    if skeletal and idle_for(mesh) is None:
        _import_idle(fbx, mesh)
    unreal.EditorAssetLibrary.set_metadata_tag(mesh, 'InkwrightModel', stamp)  # re-import when make_parts.py remakes it
    unreal.EditorAssetLibrary.save_loaded_asset(mesh)
    return mesh


def _forget(name):
    """Deletes the imported assets of one part (mesh, skeleton, idle loop) before it is imported again."""
    for p in unreal.EditorAssetLibrary.list_assets(FOLDER, recursive=False):
        leaf = p.rsplit('/', 1)[-1].split('.')[0]
        if leaf == name or leaf.startswith(name + '_'):
            unreal.EditorAssetLibrary.delete_asset(p.split('.')[0])


def idle_for(mesh):
    """The idle loop imported with a skeletal part, or None."""
    name = mesh.get_name()
    for p in unreal.EditorAssetLibrary.list_assets(FOLDER, recursive=False):
        leaf = p.rsplit('/', 1)[-1].split('.')[0]
        if leaf.startswith(name + '_Anim'):
            a = unreal.load_asset(p.split('.')[0])
            if isinstance(a, unreal.AnimSequence):
                return a
    return None


def _import_idle(fbx, mesh):
    """The importer sometimes brings in a part's mesh without its idle loop: import the loop on its own, onto the
    part's skeleton."""
    ui = unreal.FbxImportUI()
    ui.set_editor_property('import_mesh', False)
    ui.set_editor_property('import_animations', True)
    ui.set_editor_property('import_materials', False)
    ui.set_editor_property('import_textures', False)
    ui.set_editor_property('mesh_type_to_import', unreal.FBXImportType.FBXIT_ANIMATION)
    ui.set_editor_property('skeleton', mesh.get_editor_property('skeleton'))
    task = unreal.AssetImportTask()
    for k, v in (('filename', fbx), ('destination_path', FOLDER), ('destination_name', mesh.get_name() + '_Anim'),
                 ('automated', True), ('replace_existing', True), ('save', True), ('options', ui)):
        task.set_editor_property(k, v)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])


def _play_idle(comp, mesh, anim=None):
    """Plays the part's idle loop, in the editor too (Studio is the editor), so tails sway and ears flick."""
    anim = anim or idle_for(mesh)
    if anim is None:
        return False
    comp.set_update_animation_in_editor(True)
    # refresh the bones every frame, not only when the editor viewport draws the part (renders and stills need it)
    comp.set_editor_property('visibility_based_anim_tick_option',
                             unreal.VisibilityBasedAnimTickOption.ALWAYS_TICK_POSE_AND_REFRESH_BONES)
    comp.set_animation_mode(unreal.AnimationMode.ANIMATION_SINGLE_NODE)
    comp.set_editor_property('animation_data', unreal.SingleAnimationPlayData(anim_to_play=anim, saved_looping=True, saved_playing=True))
    comp.play_animation(anim, True)
    return True


def _skeletal_ok(mat):
    """Materials on tails and wings must be marked for skeletal meshes, or Unreal draws its default grey."""
    base = mat
    while isinstance(base, unreal.MaterialInstance):
        base = base.get_editor_property('parent')
    if base is not None and not base.get_editor_property('used_with_skeletal_mesh'):
        base.set_editor_property('used_with_skeletal_mesh', True)
        unreal.MaterialEditingLibrary.recompile_material(base)
        unreal.EditorAssetLibrary.save_loaded_asset(base)
    return mat


def material_for(kind):
    """The part material for a kind, made once and remade when its MATERIALS entry changes (a tag holds it)."""
    if kind == 'flame':  # it moves (glow.py)
        return glow.flame_material()
    path = f'{FOLDER}/M_Part_{kind}'
    made_from = repr(MATERIALS[kind])
    eal = unreal.EditorAssetLibrary
    if eal.does_asset_exist(path):
        old = unreal.load_asset(path)
        if eal.get_metadata_tag(old, 'InkwrightDef') == made_from:
            return old
        eal.delete_asset(path)
    base, rough, shine = MATERIALS[kind]
    mel = unreal.MaterialEditingLibrary
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(f'M_Part_{kind}', FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    col = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -300, 0)
    col.set_editor_property('constant', unreal.LinearColor(*base, 1.0))
    mel.connect_material_property(col, '', unreal.MaterialProperty.MP_BASE_COLOR)
    r = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -300, 200)
    r.set_editor_property('r', rough)
    mel.connect_material_property(r, '', unreal.MaterialProperty.MP_ROUGHNESS)
    if shine:
        e = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -300, 400)
        e.set_editor_property('constant', unreal.LinearColor(*shine, 1.0))
        mel.connect_material_property(e, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    eal.set_metadata_tag(mat, 'InkwrightDef', made_from)
    eal.save_loaded_asset(mat)
    return mat


def _hex(h):
    h = h.lstrip('#')
    return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))  # sRGB -> linear


def tinted_for(kind, hexcol):
    """A material instance in the character's skin or fur colour (one per colour, kept for next time)."""
    hexcol = (hexcol or '#c8a088').lower()
    path = f'{FOLDER}/MI_Part_{kind}_{hexcol.lstrip("#")}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    parent_path = f'{FOLDER}/M_Part_Tinted_{kind}'
    mel = unreal.MaterialEditingLibrary
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    if unreal.EditorAssetLibrary.does_asset_exist(parent_path):
        parent = unreal.load_asset(parent_path)
    else:
        parent = tools.create_asset(f'M_Part_Tinted_{kind}', FOLDER, unreal.Material, unreal.MaterialFactoryNew())
        col = mel.create_material_expression(parent, unreal.MaterialExpressionVectorParameter, -300, 0)
        col.set_editor_property('parameter_name', 'Color')
        mel.connect_material_property(col, '', unreal.MaterialProperty.MP_BASE_COLOR)
        r = mel.create_material_expression(parent, unreal.MaterialExpressionConstant, -300, 200)
        r.set_editor_property('r', TINTED[kind])
        mel.connect_material_property(r, '', unreal.MaterialProperty.MP_ROUGHNESS)
        parent.set_editor_property('two_sided', True)  # thin ears: both faces show
        mel.recompile_material(parent)
        unreal.EditorAssetLibrary.save_loaded_asset(parent)
    folder, name = path.rsplit('/', 1)
    mi = tools.create_asset(name, folder, unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(mi, parent)
    mel.set_material_instance_vector_parameter_value(mi, 'Color', unreal.LinearColor(*_hex(hexcol), 1.0))
    mel.update_material_instance(mi)
    unreal.EditorAssetLibrary.save_loaded_asset(mi)
    return mi


def _components(actor):
    return {c.get_name(): c for c in actor.get_components_by_class(unreal.SkeletalMeshComponent)}


def _local(comp, bone):
    return comp.get_socket_transform(bone, unreal.RelativeTransformSpace.RTS_COMPONENT).translation


def _at(comp, fit):
    """The middle of a measured slice of the body, in the world."""
    return comp.get_world_transform().transform_location(unreal.Vector(fit['x'], fit['y'], fit['z']))


def _part_component(a):
    return a.skeletal_mesh_component if isinstance(a, unreal.SkeletalMeshActor) else a.static_mesh_component


def _arm_wings(comps, how, mat, k, report):
    """Feathers along each arm: one piece per segment (upper arm, forearm, hand), its X along the segment (stretched to
    its length), its Z up, following the segment's bone; the right arm mirrors the left (Y scale -1 keeps them behind)."""
    body = comps['Body']
    up = unreal.Vector(0, 0, 1)
    for side, mirror in (('l', 1), ('r', -1)):
        for bone, nxt, model, ref_cm in how['segments']:
            b, n = f'{bone}_{side}', f'{nxt}_{side}'
            if body.get_bone_index(b) < 0 or body.get_bone_index(n) < 0:
                continue
            mesh = mesh_for(model)
            if mesh is None:
                report['missing'].append(model)
                return
            start, end = body.get_socket_location(b), body.get_socket_location(n)
            seg = end - start
            a = _spawn_part(mesh, mat, f'arm-wings {b}')
            a.set_actor_location_and_rotation(start, unreal.MathLibrary.make_rot_from_xz(seg, up), False, False)
            a.set_actor_scale3d(unreal.Vector(seg.length() / ref_cm, mirror * k, k))
            a.root_component.attach_to_component(body, b, unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD,
                                                 unreal.AttachmentRule.KEEP_WORLD, False)
    report['attached'].append('arm-wings')


def _spawn_part(mesh, material, label, anim=None):
    """`material` None: the model keeps its own materials (a registered model that brings textures)."""
    if isinstance(mesh, unreal.SkeletalMesh):
        a = _eas.spawn_actor_from_class(unreal.SkeletalMeshActor, unreal.Vector(0, 0, 0))
        comp = a.skeletal_mesh_component
        comp.set_skeletal_mesh_asset(mesh)
        for m in (material if isinstance(material, list) else [material]) if material is not None else []:
            _skeletal_ok(m)
        _play_idle(comp, mesh, anim)
    else:
        a = _eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
        comp = a.static_mesh_component
        comp.set_static_mesh(mesh)
    a.tags = [TAG]
    a.set_actor_label(label)
    comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    if material is not None:
        mats = material if isinstance(material, list) else [material]
        for i in range(max(1, comp.get_num_materials())):
            comp.set_material(i, mats[min(i, len(mats) - 1)])
    comp.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
    return a


def clear():
    """Empties the stage. Looks by tag in the world: the editor's own list leaves out temporary actors, and MetaHuman's
    characters are temporary, so with that list every character sent before stayed standing in the same place."""
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    moods.stop(world)
    for a in unreal.GameplayStatics.get_all_actors_with_tag(world, TAG):
        if not _eas.destroy_actor(a):
            a.destroy_actor()


def _leader_follow(comps, mesh, mat, pid, anim):
    """A registered model on MetaHuman's own body skeleton (step 15a): it follows the body bone for bone, like clothing."""
    body = comps['Body']
    a = _spawn_part(mesh, mat, pid, anim)
    a.root_component.attach_to_component(body, '', unreal.AttachmentRule.SNAP_TO_TARGET, unreal.AttachmentRule.SNAP_TO_TARGET,
                                         unreal.AttachmentRule.SNAP_TO_TARGET, False)
    _part_component(a).set_leader_pose_component(body)
    return a


def _worn_body(comps, entry, got, parts, registered, assets, tones, report):
    """A race's body on MetaHuman's body skeleton (step 5.2, ADR 094): it moves with the character and is seen in place of
    the MetaHuman body; the character keeps the head. Returns the parts that still make sense: what stands on the legs
    or grows out of the hidden skin does not."""
    body = comps['Body']
    mat = None if got.get('painted') else tinted_for('skin', (tones or {}).get('skin'))
    _leader_follow(comps, got['mesh'], mat, entry['id'], None)
    # hidden, but still moving: the new body, the head and the parts follow its bones
    body.set_editor_property('visibility_based_anim_tick_option',
                             unreal.VisibilityBasedAnimTickOption.ALWAYS_TICK_POSE_AND_REFRESH_BONES)
    body.set_visibility(False, False)

    def fits(pid):
        how = PLACEMENT.get(pid, {})
        if pid in LOWER or how.get('feet') or how.get('legs'):
            return False
        return not how.get('groom') or import_assets.for_part(registered, assets, pid) is not None
    report['body'] = entry['id']
    report['covered'] = [p for p in parts if not fits(p)]
    return [p for p in parts if fits(p)]


def _stand_in(actor, comps, entry, got, tones):
    """A race's body or creature with bones of its own, or none (step 5.2, ADR 094): it takes the place of the whole
    character, standing on the floor. A body is made as tall as the character; a creature keeps the size it was made in."""
    mesh = got['mesh']
    mat = None if got.get('painted') else tinted_for('skin', (tones or {}).get('skin'))
    a = _spawn_part(mesh, mat, entry['id'], got.get('anim'))
    box = mesh.get_bounds()
    k = 1.0
    if entry['kind'] == 'body':
        head = comps['Body'].get_socket_location('head').z - actor.get_actor_location().z
        k = max(0.05, min(20.0, head * TOP_OF_HEAD / max(1.0, 2 * box.box_extent.z)))
    at = actor.get_actor_location()
    a.set_actor_location_and_rotation(unreal.Vector(at.x, at.y, at.z - (box.origin.z - box.box_extent.z) * k),
                                      actor.get_actor_rotation(), False, False)
    a.set_actor_scale3d(unreal.Vector(k, k, k))
    actor.set_is_temporarily_hidden_in_editor(True)
    actor.set_actor_hidden_in_game(True)
    LAST['stand_in'] = a
    return a, 2 * k * max(box.box_extent.x, box.box_extent.y, box.box_extent.z)


def stage(character, parts, frame_camera=False, location=None, clear_first=True, tones=None, assets=None, hair=None, tint=None, inside=None, mood=None, sex=None):
    """Puts `character` on the stage with `parts` (ids). Returns {'attached': [...], 'missing': [...], 'later': [...]}.
    `tones`: {'skin', 'fur', 'eyes', 'mark': '#hex'} for parts in the character's colours (mark: glowing markings and
    rune seams). `assets`: registered models (step 15a, import_assets); one registered for a part takes the place of
    the model make_parts.py made.
    `inside`: {'channels', 'organs', 'bones'} what to show inside the character (inner_layers).
    `mood`: what the character does (moods.MOODS), else it stands still; `sex` picks the loop.
    `location` and `clear_first` let a test stand several characters side by side."""
    registered = None
    if assets:
        registered = import_assets.run(assets)
    if clear_first:
        clear()
    _sub.try_add_object_to_edit(character)  # stays open, so the stage actor follows every later change
    bald = None
    try:
        bald = human_hair.put_on(_sub, character, hair)
        if bald:
            bald = 'Not on this PC: ' + ', '.join(bald)
    except Exception as e:
        bald = f'Could not put the hair on: {e}'
        _sub.assemble_for_preview(character)
    actor = _sub.spawn_meta_human_actor(character, True)
    actor.tags = [TAG]
    actor.set_actor_label('Inkwright character')
    LAST.update(actor=actor, stand_in=None, hair=hair)
    actor.set_actor_location(location or unreal.Vector(0, 0, 0), False, False)
    actor.set_actor_rotation(unreal.Rotator(0, 0, 0), False)
    comps = _components(actor)
    face, body = comps.get('Face'), comps.get('Body')
    report = {'attached': [], 'missing': [], 'later': []}
    if bald:
        report['hair_error'] = bald
    if registered is not None:
        report['registered'] = {k: v for k, v in registered.items() if k != 'assets'}
    if face is None or body is None:
        report['error'] = 'The stage character has no Body or Face mesh.'
        return report
    try:  # before the cuts below: they copy the skin's settings
        skin_tint.apply(comps, tint, any(p in skin_layers.LAYERS for p in parts))
    except Exception as e:
        report['tint_error'] = f'Could not colour the skin: {e}'
    whole = import_assets.for_race(registered, assets) if registered else None
    if whole and whole[0]['skeleton'] != 'metahuman-body':
        a, size = _stand_in(actor, comps, whole[0], whole[1], tones)
        report['body'], report['covered'] = whole[0]['id'], list(parts)
        if frame_camera:
            fwd = actor.get_actor_right_vector()
            unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(
                a.get_actor_bounds(False)[0] + fwd * size * 1.6, unreal.Rotator(0, 0, actor.get_actor_rotation().yaw - 90))
        return report
    if whole:
        parts = _worn_body(comps, whole[0], whole[1], parts, registered, assets, tones, report)
    lower = next((p for p in parts if p in LOWER), None)
    if lower:  # its own tail and feet: other tails and feet would hang in the air
        report['covered'] = [p for p in parts if p != lower and (p in LOWER or p.endswith('-tail') or p == 'fox-tails-multiple'
                                                                  or PLACEMENT.get(p, {}).get('feet'))]
        parts = [p for p in parts if p not in report['covered']]
    if 'digitigrade-legs' in parts:  # goat legs end in their own hooves
        report.setdefault('covered', []).extend(p for p in parts if PLACEMENT.get(p, {}).get('feet'))
        parts = [p for p in parts if not PLACEMENT.get(p, {}).get('feet')]
    feet = any(PLACEMENT.get(p, {}).get('feet') for p in parts)
    legs = 'digitigrade-legs' in parts
    animal = None  # an animal head: the human one goes, with what was made for a human face
    if 'muzzle' in parts and not (registered and import_assets.for_part(registered, assets, 'muzzle')):
        animal = head_swap.kind_for(parts)
        gone = [p for p in parts if p in head_swap.HUMAN_FACE]
        report.setdefault('covered', []).extend(gone)
        parts = [m for p in parts if p not in gone for m in ([f'head-{animal}', f'head-{animal}-face'] if p == 'muzzle' else [p])]
    cut_z = None  # where the body is cut (its own space, cm): grooms grow only above it
    try:
        need = [p for p in parts if p in PLACEMENT and not PLACEMENT[p].get('groom')
                and not (registered and import_assets.for_part(registered, assets, p))]
        need = [m for p in need for m in ([x[2] for x in PLACEMENT[p]['segments']] if 'segments' in PLACEMENT[p] else [p])]
        problem = part_models.ensure(need, _parts_dir(), groom_parts.blender())
    except Exception as e:
        problem = f'Could not make the models: {e}'
    if problem:
        report['models_error'] = problem
    fits = {}  # the hips or thighs a model grows from, measured on this body
    side = abs(_local(body, 'hand_l').x) * 0.72  # between the hips and the hands
    try:
        shape = body_fit.points(body) if lower or legs else []
        if lower:
            k = max(0.4, min(2.5, (body.get_socket_location('head').z - actor.get_actor_location().z) / HEIGHT_CM))
            pelvis = _local(body, 'pelvis').z
            lift = LOWER[lower] * 100.0 * k - pelvis
            actor.set_actor_location(actor.get_actor_location() + unreal.Vector(0, 0, lift), False, False)
            cut_z = pelvis - CUT_BELOW_PELVIS_CM
            fits[lower] = {**(body_fit.ring(shape, cut_z, pelvis, -side, side) or {}), 'z': pelvis}
        elif legs:
            knee, hip = _local(body, 'calf_l').z, _local(body, 'thigh_l').z
            cut_z = knee + (hip - knee) * CUT_THIGH
            for bone, a, b in (('thigh_l', 0, side), ('thigh_r', -side, 0)):
                fits[bone] = {**(body_fit.ring(shape, cut_z, cut_z + LEG_OVERLAP_CM, a, b) or {}), 'z': cut_z + LEG_OVERLAP_CM}
        elif feet:
            cut_z = max(_local(body, 'foot_l').z, _local(body, 'foot_r').z) + CUT_ABOVE_ANKLE_CM
        if cut_z is not None:
            body_cut.apply(body, cut_z, side)
    except Exception as e:
        report['body_error'] = f'Could not shape the body: {e}'
    no_ears = False
    if animal is None and any(p in ANIMAL_EARS for p in parts):  # they sit on top of the head: the human ears would show below them
        try:
            no_ears = ear_hide.apply(face) > 0
        except Exception as e:
            report['ear_error'] = f'Could not hide the human ears: {e}'
    eye_l, eye_r = face.get_socket_location('FACIAL_L_Eye'), face.get_socket_location('FACIAL_R_Eye')
    scale = max(0.5, min(2.0, (eye_l - eye_r).length() / EYES_CM))
    body_scale = max(0.4, min(2.5, (body.get_socket_location('head').z - actor.get_actor_location().z) / HEIGHT_CM))
    neck = 0.0
    if animal:
        try:
            neck = head_swap.hide_head(actor, face, scale)
        except Exception as e:
            report['head_error'] = f'Could not hide the human head: {e}'
    rot = actor.get_actor_rotation()
    fwd = actor.get_actor_right_vector()  # a preview MetaHuman faces its +Y
    try:
        drawn = skin_layers.apply(comps, parts, tones, no_ears=no_ears, neck=neck, below=cut_z, side=side)
    except Exception as e:
        drawn = []
        report['layer_error'] = f'Could not draw the skin layers: {e}'
    report['attached'].extend(drawn)
    for pid in parts:
        if pid in drawn:
            continue
        if pid == 'elemental-aura':
            try:
                glow.aura_on(comps, (tones or {}).get('aura'), cut_z, side, neck, no_ears)
                report['attached'].append(pid)
            except Exception as e:
                report['missing'].append(pid)
                report['aura_error'] = f'Could not make the glow: {e}'
            continue
        how = PLACEMENT.get(pid)
        reg = import_assets.for_part(registered, assets, pid) if registered else None
        anim = None
        if reg and reg[0]['skeleton'] == 'metahuman-body':
            mat = None if reg[1].get('painted') or how is None else (
                tinted_for(how['material'], (tones or {}).get(how['material'])) if how['material'] in TINTED else material_for(how['material']))
            _leader_follow(comps, reg[1]['mesh'], mat, pid, None)
            report['attached'].append(pid)
            continue
        if how is None:
            report['later'].append(pid)
            continue
        if how.get('groom'):  # strands grown on this very body (Blender), above any cut
            try:
                _, why = groom_parts.attach(body, pid, character.get_name(), (tones or {}).get(how['tone']), cut_z)
            except Exception as e:
                why = str(e)
            if why:
                report['missing'].append(pid)
                report.setdefault('groom_error', {})[pid] = why
            else:
                report['attached'].append(pid)
            continue
        if 'segments' in how:
            kind = how['material']
            _arm_wings(comps, how, tinted_for(kind, (tones or {}).get(kind)) if kind in TINTED else material_for(kind), body_scale, report)
            continue
        if reg:  # a registered model (own skeleton or static) in the same place, with its own or a borrowed idle
            mesh, anim = reg[1]['mesh'], reg[1]['anim']
        else:
            mesh = mesh_for(pid, skeletal=how.get('skeletal', False))
        if mesh is None:
            report['missing'].append(pid)
            continue
        kind = how['material']
        mat = tinted_for(kind, (tones or {}).get(kind)) if kind in TINTED else material_for(kind)
        if how.get('second'):  # a second material on the model's second slot (hooves)
            mat = [mat, material_for(how['second'])]
        if reg and reg[1].get('painted'):
            mat = None  # its own textures were imported (ADR 093); if that failed it keeps the character's colour
        if 'pair' in how:  # made for the left side; mirrored (x scale -1) on the right
            for (cname, bone), sign in zip(how['pair'], (1, -1)):
                comp = comps.get(cname)
                if comp is None or comp.get_bone_index(bone) < 0:
                    continue
                bcomp, bbone = how['bone'] or (cname, bone)  # no bone given: the part follows its own (feet)
                k = body_scale if how.get('feet') or how.get('legs') else scale
                kz = k
                at, kx, ky = comp.get_socket_location(bone), k, k
                fit = fits.get(bone) if how.get('legs') else None
                if fit and 'w' in fit:  # on the thigh, as wide as it is, and the hoof meets the floor
                    at = _at(comp, fit)
                    kx, ky, kz = fit['w'] * FIT / LEG_REF_CM[0], fit['d'] * FIT / LEG_REF_CM[1], fit['z'] / LEG_REF_CM[2]
                a = _spawn_part(mesh, mat, f'{pid} {bone}', anim)
                a.set_actor_location_and_rotation(at, rot, False, False)
                a.set_actor_scale3d(unreal.Vector(sign * kx, ky, kz))
                a.root_component.attach_to_component(comps[bcomp], bbone, unreal.AttachmentRule.KEEP_WORLD,
                                                     unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD, False)
        elif 'frame' in how:
            for cname, bone in how['frame']:
                comp = comps.get(cname)
                if comp is None or comp.get_bone_index(bone) < 0:
                    continue
                a = _spawn_part(mesh, mat, f'{pid} {bone}', anim)
                a.root_component.attach_to_component(comp, bone, unreal.AttachmentRule.SNAP_TO_TARGET,
                                                     unreal.AttachmentRule.SNAP_TO_TARGET, unreal.AttachmentRule.KEEP_WORLD, False)
                a.root_component.set_relative_scale3d(unreal.Vector(scale, scale, scale))
        else:
            acomp, abone = how['anchor']
            at = comps[acomp].get_socket_location(abone) + fwd * how.get('forward_cm', 0.0) * scale
            a = _spawn_part(mesh, mat, pid, anim)
            if how.get('scales'):
                skin_layers.scales_on(_part_component(a), tones)
            a.set_actor_location_and_rotation(at, rot, False, False)
            k = body_scale if how.get('body') else scale
            size = unreal.Vector(k, k, k)
            fit = None if reg else fits.get(pid)
            if fit and 'w' in fit:  # a lower body: on the hips, as wide and deep as they are
                a.set_actor_location(_at(comps[acomp], fit), False, False)
                size = unreal.Vector(fit['w'] * FIT / HIP_REF_CM[0], fit['d'] * FIT / HIP_REF_CM[1], k)
            a.set_actor_scale3d(size)
            bcomp, bbone = how['bone']
            a.root_component.attach_to_component(comps[bcomp], bbone, unreal.AttachmentRule.KEEP_WORLD,
                                                 unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD, False)
        report['attached'].append(pid)
    if inside:
        try:
            tall = (body.get_socket_location('head').z - body.get_world_location().z) * TOP_OF_HEAD
            problem = part_models.ensure(inner_layers.models(inside), _parts_dir(), groom_parts.blender(), inner_layers.SCRIPT)
            if problem:
                report['inside_error'] = problem
            report['inside'] = inner_layers.draw(comps, inside, tall, TAG, mesh_for, legs=not (lower or legs), head=not animal)
            inner_layers.veil(comps, cut_z, side, neck, no_ears)
        except Exception as e:
            report['inside_error'] = f'Could not show the inside: {e}'
    try:  # last: everything is put in place on the body at rest
        # a snake, fish, horse or spider body has no steps of its own yet, so its upper half doesn't walk alone
        report['mood'] = moods.play(actor, comps, 'breathing' if mood == 'walking' and lower else mood, sex)
    except Exception as e:
        report['mood_error'] = f'Could not move the character: {e}'
    if f'head-{animal}' in report['attached']:  # said as the part the author knows
        report['attached'] = [p for p in report['attached'] if not p.startswith('head-')] + ['muzzle']
    if frame_camera:
        head = body.get_socket_location('head')
        unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(
            head + fwd * 160 + unreal.Vector(0, 0, 5), unreal.Rotator(0, -3, rot.yaw - 90))
    return report
