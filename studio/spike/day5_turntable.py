"""Spike day 5: front/side/back stills and a 360-degree turntable of the rigged, textured elf, captured with a
SceneCapture2D (no Movie Render Queue level needed). Settings in day5_cfg.json:
{"mode": "stills" | "turntable", "biases": [..], "frames": 180, "size": 1024}. Writes day5_<mode>.json and quits."""
import json, math, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(HERE, 'day5_cfg.json'), encoding='utf-8'))
MODE = CFG.get('mode', 'stills')
OUT = os.path.join(HERE, f'day5_{MODE}.json')
FRAMES_DIR = os.path.join(HERE, 'turntable')
res = {'steps': [], 'cfg': CFG}
st = {'frame': 0, 't0': time.time(), 'done': False, 'phase': 'setup', 'i': 0}
sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
SIZE = CFG.get('size', 1024)
HEIGHT_CM = 180.0


def log(m):
    res['steps'].append(f'{time.time() - st["t0"]:.1f}s {m}')


def finish():
    if st['done']:
        return
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def make_capture(bias):
    # camera 4.2 m in front, framing the whole 1.8 m body
    cap = eas.spawn_actor_from_class(unreal.SceneCapture2D, unreal.Vector(420, 0, HEIGHT_CM / 2),
                                     unreal.Rotator(0, 0, 180))
    comp = cap.capture_component2d
    rt = unreal.RenderingLibrary.create_render_target2d(ues.get_editor_world(), SIZE, SIZE,
                                                         unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    comp.set_editor_property('texture_target', rt)
    comp.set_editor_property('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR)
    comp.set_editor_property('fov_angle', 30)
    comp.set_editor_property('capture_every_frame', False)
    pp = comp.get_editor_property('post_process_settings')
    for k, v in (('auto_exposure_method', unreal.AutoExposureMethod.AEM_MANUAL), ('auto_exposure_bias', bias),
                 ('bloom_intensity', 0.0), ('vignette_intensity', 0.0)):
        pp.set_editor_property('override_' + k, True)
        pp.set_editor_property(k, v)
    comp.set_editor_property('post_process_settings', pp)
    return comp, rt


def setup():
    bp = unreal.EditorAssetLibrary.load_blueprint_class(
        '/Game/Inkwright/Built/rigged_aelith/spike_elf_plus/BP_spike_elf_plus')
    actor = eas.spawn_actor_from_class(bp, unreal.Vector(0, 0, 0))
    res['actorClass'] = actor.get_class().get_name()
    actor.set_actor_location(unreal.Vector(0, 0, 0), False, False)
    st['actor'] = actor
    # three-point light + soft sky, grey backdrop
    key = eas.spawn_actor_from_class(unreal.RectLight, unreal.Vector(260, -200, 220), unreal.Rotator(0, -25, 140))
    key.light_component.set_intensity(60)
    fill = eas.spawn_actor_from_class(unreal.RectLight, unreal.Vector(260, 220, 150), unreal.Rotator(0, -10, 220))
    fill.light_component.set_intensity(20)
    rim = eas.spawn_actor_from_class(unreal.RectLight, unreal.Vector(-250, 0, 230), unreal.Rotator(0, -30, 0))
    rim.light_component.set_intensity(40)
    sky = eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 300))
    sky.light_component.set_intensity(0.4)
    sky.light_component.recapture_sky()
    wall = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(-300, 0, 100))
    wall.static_mesh_component.set_static_mesh(unreal.load_asset('/Engine/BasicShapes/Cube'))
    wall.set_actor_scale3d(unreal.Vector(0.1, 20, 10))
    floor = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, -5))
    floor.static_mesh_component.set_static_mesh(unreal.load_asset('/Engine/BasicShapes/Cube'))
    floor.set_actor_scale3d(unreal.Vector(10, 20, 0.1))
    st['caps'] = [(b, *make_capture(b)) for b in CFG.get('biases', [3.0])]
    log('scene ready')


def capture(name):
    for bias, comp, rt in st['caps']:
        comp.capture_scene()
        stem = name if len(st['caps']) == 1 else f'{name}_ev{bias:g}'
        unreal.RenderingLibrary.export_render_target(ues.get_editor_world(), rt, st['dir'], stem)


def tick(dt):
    if st['done']:
        return
    st['frame'] += 1
    try:
        el = time.time() - st['t0']
        if st['phase'] == 'setup' and st['frame'] > 2:
            setup()
            st['phase'] = 'warm'
        elif st['phase'] == 'warm' and el > 60:  # shaders, textures, grooms
            st['dir'] = FRAMES_DIR if MODE == 'turntable' else HERE
            os.makedirs(st['dir'], exist_ok=True)
            st['phase'] = MODE
            st['i'] = 0
            st['tick'] = 0
        elif st['phase'] == 'stills':
            views = [('front', -90), ('side', 0), ('back', 90)]
            if st['i'] < len(views):
                n, yaw = views[st['i']]
                st['actor'].set_actor_rotation(unreal.Rotator(0, 0, yaw), False)
                st['tick'] += 1
                if st['tick'] >= 4:  # let the rotation render a few frames
                    capture(f'day5_{n}')
                    st['i'] += 1
                    st['tick'] = 0
            else:
                log('stills done')
                finish()
        elif st['phase'] == 'turntable':
            total = CFG.get('frames', 180)
            if st['i'] < total:
                yaw = -90 + 360.0 * st['i'] / total
                st['actor'].set_actor_rotation(unreal.Rotator(0, 0, yaw), False)
                st['tick'] += 1
                if st['tick'] >= 2:
                    capture(f'frame_{st["i"]:04d}')
                    st['i'] += 1
                    st['tick'] = 0
            else:
                log(f'{total} frames done')
                finish()
        if el > 900:
            res['timeout'] = True
            finish()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()


unreal.register_slate_post_tick_callback(tick)
