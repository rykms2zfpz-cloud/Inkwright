"""Click a body part on the 3D model to give it a race (step 5.5, ADR 096).

While "Click body parts to give them" on the Choices panel names a race, see-through shapes lie over the character on
the stage, one per body part, in the colour of the race that part comes from (grey: the base body). Unreal selects what
the author clicks; a tick sees the selected shape and tells the panel, which changes its own dropdown. From there on it
is an ordinary choice (ADR 056): Inkwright checks and saves it. Horns, tails, wings and other attached parts can be
clicked themselves."""
import unreal

import parts_stage

FOLDER = '/Game/Inkwright/Parts'
MARK = 'InkwrightRegion:'  # actor tag: MARK + region
# One colour per row of "Races and shares"; the base body is grey.
GREY = (0.72, 0.72, 0.76)
COLOURS = [(0.25, 0.5, 1.0), (1.0, 0.4, 0.1), (0.3, 1.0, 0.35), (1.0, 0.3, 0.9), (1.0, 0.85, 0.15), (0.2, 1.0, 1.0)]
_eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)

# Sizes in cm for a head bone at parts_stage.HEIGHT_CM; scaled to the character.
# (region, component, from bone, to bone, (width, depth)): an egg along a limb.
LIMBS = [(region, 'Body', f'{a}_{s}', f'{b}_{s}', size) for s in 'lr' for region, a, b, size in (
    ('arms', 'upperarm', 'lowerarm', (13, 13)), ('arms', 'lowerarm', 'hand', (11, 11)), ('hands', 'hand', 'middle_03', (13, 7)),
    ('legs', 'thigh', 'calf', (22, 22)), ('legs', 'calf', 'foot', (15, 15)))]
# (region, component, bone, size x y z, offset x y z): an egg around a bone. The character looks along +Y.
EGGS = [('head', 'Body', 'head', (19, 23, 25), (0, 1.5, 7)), ('face', 'Face', 'FACIAL_C_NoseTip', (15, 8, 19), (0, -1.5, 0)),
        ('eyes', 'Face', 'FACIAL_L_Eye', (5, 5, 4), (0, 3.5, 0)), ('eyes', 'Face', 'FACIAL_R_Eye', (5, 5, 4), (0, 3.5, 0)),
        ('ears', 'Face', 'FACIAL_L_Ear', (5, 7, 9), (0, 0, 0)), ('ears', 'Face', 'FACIAL_R_Ear', (5, 7, 9), (0, 0, 0)),
        ('feet', 'Body', 'foot_l', (12, 28, 13), (0, 6, -3)), ('feet', 'Body', 'foot_r', (12, 28, 13), (0, 6, -3))]


def _material(n):
    """The see-through material for race row n, or for the base body (None). Made once."""
    name = 'M_InkwrightRegion_' + ('base' if n is None else str(n % len(COLOURS)))
    path = f'{FOLDER}/{name}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel, prop = unreal.MaterialEditingLibrary, unreal.MaterialProperty
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    # it multiplies what lies behind it, like coloured glass: a tint of its own light would vanish on bright skin
    mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MODULATE)
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    col = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -400, 0)
    col.set_editor_property('constant', unreal.LinearColor(*(GREY if n is None else COLOURS[n % len(COLOURS)]), 1.0))
    mel.connect_material_property(col, '', prop.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def _region_of(actor, part_regions):
    """The body part an actor on the stage stands for, or None."""
    tags = [str(t) for t in actor.tags]
    for t in tags:
        if t.startswith(MARK):
            return t[len(MARK):]
    if parts_stage.TAG in tags:  # an attached part, labelled "<part id>" or "<part id> <bone>"
        return part_regions.get(actor.get_actor_label().split(' ')[0])
    return None


def hide():
    for a in _eas.get_all_level_actors():
        if any(str(t).startswith(MARK) for t in a.tags):
            _eas.destroy_actor(a)


def _egg(comp, bone, region, at, size, rot, label, mat):
    a = _eas.spawn_actor_from_class(unreal.StaticMeshActor, at, rot)
    c = a.static_mesh_component
    c.set_static_mesh(unreal.load_asset('/Engine/BasicShapes/Sphere'))  # 100 cm wide
    c.set_mobility(unreal.ComponentMobility.MOVABLE)
    c.set_material(0, mat)
    c.set_cast_shadow(False)
    c.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
    a.set_actor_scale3d(unreal.Vector(*(s / 100.0 for s in size)))
    a.tags = [parts_stage.TAG, MARK + region]  # TAG: gone when the stage is cleared
    a.set_actor_label(label)
    keep = unreal.AttachmentRule.KEEP_WORLD
    a.root_component.attach_to_component(comp, bone, keep, keep, keep, False)


def show(row_of, name_of):
    """Lays the shapes over the character on the stage. `row_of(region)`: the row of the race it comes from, or None for
    the base body; `name_of(region)`: that race's name. Nothing when a stand-in has taken the character's place."""
    hide()
    actor = parts_stage.LAST['actor']
    if actor is None or parts_stage.LAST.get('stand_in') is not None or not unreal.SystemLibrary.is_valid(actor):
        return 0
    comps = parts_stage._components(actor)
    body = comps.get('Body')
    if body is None or 'Face' not in comps:
        return 0
    k = max(0.4, min(2.5, (body.get_socket_location('head').z - actor.get_actor_location().z) / parts_stage.HEIGHT_CM))
    made = 0

    def place(region, cname, bone, at, size, rot):
        nonlocal made
        _egg(comps[cname], bone, region, at, size, rot, f'{region.capitalize()}: {name_of(region)}', _material(row_of(region)))
        made += 1
    flat = unreal.Rotator(0, 0, 0)
    low, high = body.get_socket_location('pelvis'), body.get_socket_location('neck_01')
    mid = (low + high) * 0.5
    place('torso', 'Body', 'spine_03', mid, (36 * k, 33 * k, (high.z - low.z) * 1.25), flat)
    for region, cname, a, b, (wide, deep) in LIMBS:
        if comps[cname].get_bone_index(a) < 0 or comps[cname].get_bone_index(b) < 0:
            continue
        p, q = comps[cname].get_socket_location(a), comps[cname].get_socket_location(b)
        place(region, cname, a, (p + q) * 0.5, ((q - p).length() * 1.15, wide * k, deep * k), unreal.MathLibrary.find_look_at_rotation(p, q))
    for region, cname, bone, size, off in EGGS:
        if comps[cname].get_bone_index(bone) < 0:
            continue
        at = comps[cname].get_socket_location(bone) + unreal.Vector(*(o * k for o in off))
        place(region, cname, bone, at, tuple(s * k for s in size), flat)
    return made


def clicked(part_regions):
    """The body part the author has just clicked, or None. The selection is cleared, so the next click counts again."""
    for a in _eas.get_selected_level_actors():
        region = _region_of(a, part_regions)
        if region:
            _eas.set_selected_level_actors([])
            return region
    return None
