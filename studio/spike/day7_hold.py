"""Spike day 7: keep Studio open with the built elf in view for a while so GPU memory can be measured from outside
(nvidia-smi). Captures a 1024px frame every 5 s (a still render while measuring) and logs capture times; quits after
HOLD seconds."""
import json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day7_hold.json')
HOLD = 330
BP = '/Game/Inkwright/Built/rigged_aelith/spike_elf_plus/BP_spike_elf_plus'
ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
res = {'captures': []}
st = {'frame': 0, 't0': time.time(), 'ready': False, 'next': 0, 'done': False}


def finish():
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def setup():
    a = eas.spawn_actor_from_class(unreal.EditorAssetLibrary.load_blueprint_class(BP), unreal.Vector(0, 0, 0))
    a.set_actor_rotation(unreal.Rotator(0, 0, -90), False)
    l = eas.spawn_actor_from_class(unreal.RectLight, unreal.Vector(260, -200, 220), unreal.Rotator(0, -25, 140))
    l.light_component.set_intensity(60)
    sky = eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 300))
    sky.light_component.recapture_sky()
    cap = eas.spawn_actor_from_class(unreal.SceneCapture2D, unreal.Vector(420, 0, 90), unreal.Rotator(0, 0, 180))
    comp = cap.capture_component2d
    rt = unreal.RenderingLibrary.create_render_target2d(ues.get_editor_world(), 1024, 1024,
                                                         unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    comp.set_editor_property('texture_target', rt)
    comp.set_editor_property('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR)
    comp.set_editor_property('fov_angle', 30)
    comp.set_editor_property('capture_every_frame', False)
    st.update(comp=comp, rt=rt)
    with open(os.path.join(HERE, 'day7_ready.txt'), 'w') as f:
        f.write(str(time.time()))


def tick(dt):
    if st['done']:
        return
    st['frame'] += 1
    try:
        el = time.time() - st['t0']
        if not st['ready'] and st['frame'] > 2:
            setup()
            st['ready'] = True
        elif st['ready'] and el > st['next']:
            st['next'] = el + 5
            t = time.time()
            st['comp'].capture_scene()
            unreal.RenderingLibrary.export_render_target(ues.get_editor_world(), st['rt'], HERE, 'day7_last')
            res['captures'].append([round(el, 1), round((time.time() - t) * 1000)])
        if el > HOLD:
            finish()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()


unreal.register_slate_post_tick_callback(tick)
