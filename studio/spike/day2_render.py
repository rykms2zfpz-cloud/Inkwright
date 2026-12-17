"""Spike day 2b: three characters side by side (template default, elf with Masculine/Feminine +1.5, elf with -1.5),
lit and captured to PNG, so we can see that the constraints really change the body and which sign is female."""
import copy, json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day2_render.json')
res = {'steps': []}
sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
state = {'frame': 0, 't0': time.time(), 'chars': [], 'captures': [], 'done': False}


def log(msg):
    res['steps'].append(f'{time.time() - state["t0"]:.1f}s {msg}')


def finish():
    if state['done']:
        return
    state['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.log('[Inkwright] day2 render written')
    unreal.SystemLibrary.quit_editor()


def make(name, sheet, race, x):
    import sheet_to_metahuman as s2m
    path = '/Game/Inkwright/Characters/' + name
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        unreal.EditorAssetLibrary.delete_asset(path)
    if sheet is None:
        ch = s2m.load_or_create(path)
        report = None
    else:
        ch, report = s2m.apply(sheet, race, path)
    sub.try_add_object_to_edit(ch)  # keep it open so the spawned actor follows it
    sub.assemble_for_preview(ch)
    actor = sub.spawn_meta_human_actor(ch, True)
    actor.set_actor_location(unreal.Vector(0, x, 0), False, False)
    actor.set_actor_rotation(unreal.Rotator(0, 0, -90), False)
    state['chars'].append(ch)
    log(f'{name}: spawned {actor.get_class().get_name()} report={json.dumps(report)}')


def setup():
    with open(os.path.join(HERE, '..', 'sample-sheets', 'elf.json'), encoding='utf-8') as f:
        req = json.load(f)
    plus = copy.deepcopy(req['sheet']); plus['body']['metahuman']['Masculine/Feminine'] = 1.5
    minus = copy.deepcopy(req['sheet']); minus['body']['metahuman']['Masculine/Feminine'] = -1.5
    make('spike_default', None, None, -110)
    make('spike_elf_plus', plus, req.get('race'), 0)
    make('spike_elf_minus', minus, req.get('race'), 110)
    # light
    sun = eas.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 500), unreal.Rotator(0, -40, 200))
    sun.light_component.set_intensity(2.5)
    sky = eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 300))
    sky.light_component.set_editor_property('source_type', unreal.SkyLightSourceType.SLS_SPECIFIED_CUBEMAP)
    sky.light_component.set_intensity(0.6)
    sky.light_component.recapture_sky()
    fill = eas.spawn_actor_from_class(unreal.PointLight, unreal.Vector(400, 0, 180))
    fill.light_component.set_intensity(1500)
    fill.light_component.set_attenuation_radius(2000)
    # cameras: front and side
    for label, loc, rot in (('front', unreal.Vector(520, 0, 100), unreal.Rotator(0, -2, 180)),
                            ('side', unreal.Vector(0, -620, 100), unreal.Rotator(0, -2, 90))):
        cap = eas.spawn_actor_from_class(unreal.SceneCapture2D, loc, rot)
        comp = cap.capture_component2d
        rt = unreal.RenderingLibrary.create_render_target2d(ues.get_editor_world(), 1600, 1000,
                                                             unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
        comp.set_editor_property('texture_target', rt)
        comp.set_editor_property('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR)
        comp.set_editor_property('fov_angle', 50)
        comp.set_editor_property('capture_every_frame', False)
        pp = comp.get_editor_property('post_process_settings')
        pp.set_editor_property('override_auto_exposure_method', True)
        pp.set_editor_property('auto_exposure_method', unreal.AutoExposureMethod.AEM_MANUAL)
        pp.set_editor_property('override_auto_exposure_bias', True)
        pp.set_editor_property('auto_exposure_bias', 7.0)
        pp.set_editor_property('override_bloom_intensity', True)
        pp.set_editor_property('bloom_intensity', 0.0)
        comp.set_editor_property('post_process_settings', pp)
        state['captures'].append((label, comp, rt))
    log('lights and cameras ready')


def tick(dt):
    if state['done']:
        return
    state['frame'] += 1
    try:
        if state['frame'] == 2:
            setup()
            return
        compiling = unreal.ShaderLibrary if False else None  # placeholder
        # give assembly and shader compiles time: capture at ~60 s, again at ~150 s
        el = time.time() - state['t0']
        for stamp in (45, 75):
            key = f'cap{stamp}'
            if el > stamp and key not in res:
                res[key] = []
                for label, comp, rt in state['captures']:
                    comp.capture_scene()
                    name = f'day2_{label}_{stamp}s'
                    unreal.RenderingLibrary.export_render_target(ues.get_editor_world(), rt, HERE, name)
                    res[key].append(name)
                log(f'captured at {stamp}s')
        if el > 80:
            finish()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()


unreal.register_slate_post_tick_callback(tick)
