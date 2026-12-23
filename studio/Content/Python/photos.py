"""Pictures of whoever stands on the stage (M15 item 18, M18 item 28, ADR 111). A job over many ticks: Unreal needs some frames for
light and hair. Front, side, back and face get their own light and a plain background; "view" is the level as the author sees it.
Lights of the level are only hidden while the job runs, like with the eye icon, which Unreal never saves."""
import os
import time
import traceback

import unreal

import parts_stage

SHOTS = ('front', 'side', 'back', 'face', 'view', 'turn')
TURN = 144  # pictures once around: six seconds of video, 24 a second
WALL = 'M_Backdrop_v3'  # bump when the look changes
SETTLE = 14  # frames per picture before it is saved
_job = {'state': 'idle', 'files': [], 'error': None}
_run = {}


def _eas():
    return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def _world():
    return unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()


def start(folder, shots):
    if _job['state'] == 'running':
        raise RuntimeError('Studio is still taking the pictures before')
    cast = _cast()
    shots = [s for s in SHOTS if s in shots and (len(cast) == 1 or s not in ('side', 'face', 'turn'))]  # in a line they hide each other
    if not shots or not cast:
        raise RuntimeError('nobody is on the stage')
    os.makedirs(folder, exist_ok=True)
    _job.update(state='running', files=[], error=None)
    _run.clear()
    _run.update(folder=folder, todo=shots, made=[], hidden=[], wait=0, name=None, since=time.time(), box=_box(cast), alone=len(cast) == 1)
    _run['tick'] = unreal.register_slate_post_tick_callback(_tick)


def status():
    return dict(_job, files=list(_job['files']), turn=TURN)


def _cast():
    return [a for a in unreal.GameplayStatics.get_all_actors_with_tag(_world(), parts_stage.TAG) if 'Body' in parts_stage._components(a)]


def _staged():
    """Everything to photograph; the hidden players of moods stay out."""
    out = []
    for a in unreal.GameplayStatics.get_all_actors_with_tag(_world(), parts_stage.TAG):
        if not a.get_editor_property('hidden'):
            out += [a, *a.get_attached_actors()]
    return list(dict.fromkeys(out))


def _box(cast):
    """Around the characters and all their parts: low corner, high corner, and the first head."""
    points, head = [], None
    for a in cast:
        body = parts_stage._components(a)['Body']
        at = [body.get_socket_location(b) for b in ('hand_l', 'hand_r', 'foot_l', 'foot_r', 'head')]
        head = head or at[-1]
        points += [p + unreal.Vector(s * 14, s * 14, 0) for p in at for s in (-1, 1)] + [at[-1] + unreal.Vector(0, 0, 24), unreal.Vector(at[-1].x, at[-1].y, 0)]
    for a in _staged():
        # solid parts only: fur, hair and scales hug the body, and Unreal measures them as wide as the whole line
        if a not in cast and a.get_components_by_class(unreal.StaticMeshComponent):
            at, half = a.get_actor_bounds(False)
            if 0 < half.length() < 1000:
                points += [at - half, at + half]
    low = unreal.Vector(*(min(getattr(p, k) for p in points) for k in 'xyz'))
    return low, unreal.Vector(*(max(getattr(p, k) for p in points) for k in 'xyz')), head


def _light(yaw, pitch, lux, colour, shadow):
    a = _eas().spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 400), unreal.Rotator(0, pitch, yaw))
    light = a.light_component
    light.set_mobility(unreal.ComponentMobility.MOVABLE)
    light.set_intensity(lux)
    light.set_light_color(unreal.LinearColor(*colour, 1))
    light.set_cast_shadows(shadow)
    _run['made'].append(a)


def _studio(turn):
    """Key from the upper left, soft fill, a rim from behind; all turn with the camera."""
    if not _run['hidden']:
        for cls in (unreal.Light, unreal.SkyLight):
            for a in unreal.GameplayStatics.get_all_actors_of_class(_world(), cls):
                if a not in _run['made'] and not a.is_temporarily_hidden_in_editor():
                    a.set_is_temporarily_hidden_in_editor(True)
                    _run['hidden'].append(a)
    for i, (yaw, pitch, lux, colour) in enumerate(((38, -38, 2.3, (1, 0.96, 0.9)), (-48, -12, 0.8, (0.86, 0.92, 1)), (4, 18, 0.25, (1, 0.97, 0.93)), (155, -40, 2.2, (1, 1, 1)), (-160, -30, 1.4, (0.9, 0.95, 1)))):
        _light(turn + yaw, pitch, lux, colour, i == 0)


def _lights_back():
    for a in _run['hidden']:
        a.set_is_temporarily_hidden_in_editor(False)
    _run['hidden'] = []


def _backdrop():
    """A plain studio wall: lighter behind the subject, darker at the edges. It takes no light, so it has no grain and no shadow."""
    path = f'{parts_stage.FOLDER}/{WALL}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(WALL, parts_stage.FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    place = mel.create_material_expression(mat, unreal.MaterialExpressionScreenPosition, -900, 0)
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, -500, 0)
    node.set_editor_property('code', 'float2 d = (P.xy - float2(0.5, 0.45)) * float2(1.0, 0.8); return lerp(float3(0.3, 0.29, 0.275), float3(0.07, 0.068, 0.07), smoothstep(0.05, 0.75, length(d)));')
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT3)
    ci = unreal.CustomInput()
    ci.set_editor_property('input_name', 'P')
    node.set_editor_property('inputs', [ci])
    mel.connect_material_expressions(place, '', node, 'P')
    mel.connect_material_property(node, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    mel.get_statistics(mat)  # waits until the shaders are made: until then Unreal shows its grey pattern
    unreal.EditorAssetLibrary.save_asset(path, False)
    _run['fresh'] = True
    return mat


def _set_up(shot):
    low, high, head = _run['box']
    if shot == 'front' and not _run['alone']:
        high = high + unreal.Vector(0, 0, 22)  # the names
    ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    wide, tall = 1600, 2400
    if shot == 'view':
        _lights_back()  # the picture before had its own light
        at, turn = ues.get_level_viewport_camera_info()
        fov, wide, tall = 90.0, 1920, 1080
    else:
        if not _run['alone']:
            wide, tall = 2400, 1600
        # the camera looks along -y (front), from the character's side, or along +y (back)
        yaw = {'side': 180.0, 'back': 90.0}.get(shot, -90.0)
        fov, mid = 24.0, (low + high) * 0.5
        side, deep = (high.x - low.x, high.y - low.y) if shot != 'side' else (high.y - low.y, high.x - low.x)
        high_enough = max(high.z - low.z, side * tall / wide) * 1.08
        if shot == 'turn':  # wide enough from every side
            wide, tall = 1080, 1440
            side = deep = 2 * max(unreal.Vector(x - mid.x, y - mid.y, 0).length() for x in (low.x, high.x) for y in (low.y, high.y))
            high_enough = max(high.z - low.z, side * tall / wide) * 1.08
        if shot == 'face':
            mid, high_enough, deep, fov = head + unreal.Vector(0, 0, 4), 46.0, 0.0, 18.0
            yaw = -78.0
        across = high_enough * wide / tall
        far = across / 2 / unreal.MathLibrary.deg_tan(fov / 2) + deep / 2
        turn = unreal.Rotator(0, 0, yaw)
        at = mid - unreal.MathLibrary.get_forward_vector(turn) * far
        _studio(yaw)
    camera = _eas().spawn_actor_from_class(unreal.SceneCapture2D, at, turn)
    _run['made'].append(camera)
    k = camera.capture_component2d
    target = unreal.RenderingLibrary.create_render_target2d(_world(), wide, tall, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB, unreal.LinearColor(0.42, 0.42, 0.42, 1))
    for name, value in (('texture_target', target), ('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR), ('fov_angle', fov),
                        ('capture_every_frame', False), ('capture_on_movement', False), ('always_persist_rendering_state', True)):
        k.set_editor_property(name, value)
    if shot != 'view':
        back = _eas().spawn_actor_from_class(unreal.StaticMeshActor, at + unreal.MathLibrary.get_forward_vector(turn) * (far + 3500), unreal.Rotator(0, 0, turn.yaw))
        mesh = back.static_mesh_component
        mesh.set_mobility(unreal.ComponentMobility.MOVABLE)
        mesh.set_static_mesh(unreal.load_asset('/Engine/BasicShapes/Cube'))
        mesh.set_material(0, _backdrop())
        mesh.set_cast_shadow(False)
        back.set_actor_scale3d(unreal.Vector(0.1, 200, 200))
        _run['made'].append(back)
        k.primitive_render_mode = unreal.SceneCapturePrimitiveRenderMode.PRM_USE_SHOW_ONLY_LIST
        names = shot == 'front' and len(_cast()) > 1  # they are written to be read from the front
        k.show_only_actors = [*(a for a in _staged() if names or not isinstance(a, unreal.TextRenderActor)), back]
        post = k.post_process_settings
        for name, value in (('auto_exposure_method', unreal.AutoExposureMethod.AEM_MANUAL), ('auto_exposure_apply_physical_camera_exposure', False), ('auto_exposure_bias', 0.0),
                            ('motion_blur_amount', 0.0), ('vignette_intensity', 0.0)):
            post.set_editor_property(f'override_{name}', True)
            post.set_editor_property(name, value)
        k.post_process_settings = post
        k.post_process_blend_weight = 1.0
    else:  # the eye gets used to a dark level at once, not over seconds
        post = k.post_process_settings
        for name in ('auto_exposure_speed_up', 'auto_exposure_speed_down'):
            post.set_editor_property(f'override_{name}', True)
            post.set_editor_property(name, 100.0)
        k.post_process_settings = post
        k.post_process_blend_weight = 1.0
    _run.update(name=shot, camera=k, target=target, wait=SETTLE * (8 if _run.pop('fresh', False) else 1))
    if shot == 'turn':  # light and wall hang on the camera, so everything goes around together
        for a in _run['made'][:-2] + _run['made'][-1:]:
            a.attach_to_actor(camera, '', unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD, False)
        _run.update(turn=0, middle=mid, far=far, last=None)


def _around():
    """One picture of the turntable and the camera a step further. True when it is once around."""
    i = _run['turn']
    name = f'turn_{i:03d}.png'
    unreal.RenderingLibrary.export_render_target(_world(), _run['target'], _run['folder'], name)
    _job['files'].append(name)
    if i + 1 == TURN:
        _pace(1.0)
        return True
    now = time.time()
    if _run['last']:  # a picture takes longer than it is shown: moods go slower by as much
        _pace((1 / 24) / max(1 / 24, now - _run['last']))
    turn = unreal.Rotator(0, 0, -90.0 + 360.0 * (i + 1) / TURN)
    _run['camera'].get_owner().set_actor_location_and_rotation(_run['middle'] - unreal.MathLibrary.get_forward_vector(turn) * _run['far'], turn, False, True)
    _run.update(turn=i + 1, last=now)
    for _ in range(3):
        _run['camera'].capture_scene()
    return False


def _pace(rate):
    for a in unreal.GameplayStatics.get_all_actors_with_tag(_world(), parts_stage.TAG):
        for c in a.get_components_by_class(unreal.SkeletalMeshComponent):
            c.set_editor_property('global_anim_rate_scale', rate)


def _tear_down():
    for a in _run['made']:
        _eas().destroy_actor(a)
    _run['made'] = []


def _finish(error=None):
    if _run['name'] == 'turn':
        _pace(1.0)
    _tear_down()
    _lights_back()
    unreal.unregister_slate_post_tick_callback(_run['tick'])
    _job.update(state='failed' if error else 'done', error=error)


def _tick(_seconds):
    try:
        if time.time() - _run['since'] > (600 if _run['name'] == 'turn' else 240):
            return _finish('The pictures took too long.')
        if not _run['name']:
            if not _run['todo']:
                return _finish()
            return _set_up(_run['todo'].pop(0))
        if _run['wait'] > 0:
            _run['camera'].capture_scene()
            _run['wait'] -= 1
            return None
        if _run['name'] == 'turn':
            if not _around():
                return None
        else:
            name = f"{_run['name']}.png"
            unreal.RenderingLibrary.export_render_target(_world(), _run['target'], _run['folder'], name)
            _job['files'].append(name)
        _tear_down()
        _run['name'] = None
    except Exception as e:
        unreal.log_error(traceback.format_exc())
        _finish(str(e))
