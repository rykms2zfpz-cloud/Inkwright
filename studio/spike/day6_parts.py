"""Spike day 6: import the Blender stand-in parts, attach them to the head bone of the built elf, let the idle
animation run in the editor and check the parts follow the head; render front + side. Writes day6_parts.json."""
import json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day6_parts.json')
BP = '/Game/Inkwright/Built/rigged_aelith/spike_elf_plus/BP_spike_elf_plus'
res = {'steps': []}
st = {'frame': 0, 't0': time.time(), 'phase': 'setup', 'done': False, 'samples': []}
ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def log(m):
    res['steps'].append(f'{time.time() - st["t0"]:.1f}s {m}')


def finish():
    if st['done']:
        return
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def import_part(name):
    task = unreal.AssetImportTask()
    task.set_editor_property('filename', os.path.join(HERE, 'parts', name + '.fbx'))
    task.set_editor_property('destination_path', '/Game/Inkwright/Parts')
    task.set_editor_property('automated', True)
    task.set_editor_property('replace_existing', True)
    task.set_editor_property('save', True)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    return unreal.load_asset(f'/Game/Inkwright/Parts/{name}')


def vec(v):
    return [round(v.x, 2), round(v.y, 2), round(v.z, 2)]


def setup():
    parts = {n: import_part(n) for n in ('SM_Part_Horn', 'SM_Part_ElfEarTip')}
    res['imported'] = {n: (m.get_path_name() if m else None) for n, m in parts.items()}
    actor = eas.spawn_actor_from_class(unreal.EditorAssetLibrary.load_blueprint_class(BP), unreal.Vector(0, 0, 0))
    actor.set_actor_rotation(unreal.Rotator(0, 0, -90), False)
    comps = actor.get_components_by_class(unreal.SkeletalMeshComponent)
    res['components'] = {c.get_name(): c.get_num_bones() for c in comps}
    body = next((c for c in comps if 'body' in c.get_name().lower()), comps[0])
    face = next((c for c in comps if 'face' in c.get_name().lower()), None)
    names = [str(body.get_bone_name(i)) for i in range(body.get_num_bones())]
    res['headBones'] = [n for n in names if n.lower() in ('head', 'neck_02', 'neck_01')]
    if face:
        fn = [str(face.get_bone_name(i)) for i in range(face.get_num_bones())]
        res['faceEarBones'] = [n for n in fn if 'ear' in n.lower()][:20]
    placed = []
    # horns: two, on top of the head; ear tips: on the ear bones if the face has them, else head-relative
    for side, y in (('L', 6.0), ('R', -6.0)):
        h = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
        h.static_mesh_component.set_static_mesh(parts['SM_Part_Horn'])
        h.static_mesh_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        h.root_component.attach_to_component(body, 'head', unreal.AttachmentRule.SNAP_TO_TARGET,
                                             unreal.AttachmentRule.SNAP_TO_TARGET,
                                             unreal.AttachmentRule.KEEP_WORLD, False)
        h.root_component.set_relative_location(unreal.Vector(11.0, -2.0, y * 0.8), False, False)
        h.root_component.set_relative_rotation(unreal.Rotator(0, -90, 0), False, False)
        placed.append(h)
    res['placed'] = len(placed)
    st.update(actor=actor, body=body, parts=placed)
    for c in comps:  # let the template idle animation run in the editor viewport
        try:
            c.set_update_animation_in_editor(True)
        except Exception as e:
            log(f'anim in editor: {e}')
    # light, backdrop, camera (same as day 5)
    for loc, rot, i in ((unreal.Vector(260, -200, 220), unreal.Rotator(0, -25, 140), 60),
                        (unreal.Vector(260, 220, 150), unreal.Rotator(0, -10, 220), 20),
                        (unreal.Vector(-250, 0, 230), unreal.Rotator(0, -30, 0), 40)):
        l = eas.spawn_actor_from_class(unreal.RectLight, loc, rot)
        l.light_component.set_intensity(i)
    sky = eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 300))
    sky.light_component.set_intensity(0.4)
    sky.light_component.recapture_sky()
    caps = []
    for name, loc, rot, fov in (('front', unreal.Vector(160, 0, 165), unreal.Rotator(0, -2, 180), 30),
                                ('side', unreal.Vector(0, -160, 165), unreal.Rotator(0, -2, 90), 30)):
        cap = eas.spawn_actor_from_class(unreal.SceneCapture2D, loc, rot)
        comp = cap.capture_component2d
        rt = unreal.RenderingLibrary.create_render_target2d(ues.get_editor_world(), 1024, 1024,
                                                             unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
        comp.set_editor_property('texture_target', rt)
        comp.set_editor_property('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR)
        comp.set_editor_property('fov_angle', fov)
        comp.set_editor_property('capture_every_frame', False)
        caps.append((name, comp, rt))
    st['caps'] = caps
    log('setup done')


def sample():
    w = unreal.EditorLevelLibrary.get_game_world()
    if not w:
        return
    actors = [a for a in unreal.GameplayStatics.get_all_actors_of_class(w, unreal.Actor)
              if any('body' in c.get_name().lower() for c in a.get_components_by_class(unreal.SkeletalMeshComponent))]
    parts = [a for a in unreal.GameplayStatics.get_all_actors_of_class(w, unreal.StaticMeshActor)
             if a.root_component.get_attach_parent()]
    if not actors or not parts:
        st['samples'].append({'t': round(time.time() - st['t0'], 1), 'missing': [len(actors), len(parts)]})
        return
    comps = actors[0].get_components_by_class(unreal.SkeletalMeshComponent)
    body = next((c for c in comps if 'body' in c.get_name().lower()), comps[0])
    head = body.get_socket_transform('head', unreal.RelativeTransformSpace.RTS_WORLD)
    part = parts[0].root_component.get_world_transform()
    st['samples'].append({'t': round(time.time() - st['t0'], 1), 'head': vec(head.translation),
                          'headRot': [round(head.rotation.rotator().roll, 2), round(head.rotation.rotator().pitch, 2),
                                      round(head.rotation.rotator().yaw, 2)],
                          'horn': vec(part.translation)})


def tick(dt):
    if st['done']:
        return
    st['frame'] += 1
    try:
        el = time.time() - st['t0']
        les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
        if st['phase'] == 'setup' and st['frame'] > 2:
            setup()
            st['phase'] = 'warm'
        elif st['phase'] == 'warm' and el > 60:
            for name, comp, rt in st['caps']:
                comp.capture_scene()
                unreal.RenderingLibrary.export_render_target(ues.get_editor_world(), rt, HERE, f'day6_{name}')
            log('captured; starting Simulate')
            les.editor_play_simulate()
            st['phase'] = 'sim'
            st['animSet'] = False
            st['next'] = el + 3
        elif st['phase'] == 'sim':
            if not st['animSet']:
                w = unreal.EditorLevelLibrary.get_game_world()
                if w:
                    anim = unreal.load_asset('/MetaHumanCharacter/Optional/Animation/TemplateAnimations/Technical_Loops/BodyROM/mhc_body_rom_body')
                    res['anim'] = anim.get_path_name() if anim else None
                    for a in unreal.GameplayStatics.get_all_actors_of_class(w, unreal.Actor):
                        for sk in a.get_components_by_class(unreal.SkeletalMeshComponent):
                            if 'body' in sk.get_name().lower() and anim:
                                sk.set_animation_mode(unreal.AnimationMode.ANIMATION_SINGLE_NODE)
                                sk.play_animation(anim, True)
                                res['animPlaying'] = sk.get_name()
                    st['animSet'] = True
            if el > st['next']:
                st['next'] = el + 2
                sample()
            if el > 100:
                les.editor_request_end_play()
                s = [x for x in st['samples'] if 'head' in x]
                res['samples'] = st['samples']
                if s:
                    res['headMovedCm'] = [round(sum((a - b) ** 2 for a, b in zip(x['head'], s[0]['head'])) ** 0.5, 2) for x in s]
                    res['hornToHeadCm'] = [round(sum((a - b) ** 2 for a, b in zip(x['horn'], x['head'])) ** 0.5, 2) for x in s]
                log('simulate done')
                finish()
        if el > 400:
            res['timeout'] = True
            finish()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()

unreal.register_slate_post_tick_callback(tick)
