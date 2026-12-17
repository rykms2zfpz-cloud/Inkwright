"""Spike day 4b: the rigged, textured elf (spike_elf_plus): status, build_meta_human, export glb/fbx with morph
targets, DCC export. Writes day4b_rigged.json and quits."""
import json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day4b_rigged.json')
EXP = os.path.join(HERE, 'export_rigged')
res = {'steps': []}
st = {'frame': 0, 't0': time.time(), 'phase': 'start', 'done': False}
sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
PATH = '/Game/Inkwright/Characters/spike_elf_plus'
BUILT = '/Game/Inkwright/Built/rigged_aelith'


def log(m):
    res['steps'].append(f'{time.time() - st["t0"]:.1f}s {m}')


def finish():
    if st['done']:
        return
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def assets_under(path):
    return list(unreal.EditorAssetLibrary.list_assets(path, True, False))


def classes(paths):
    out = {}
    for a in paths:
        d = unreal.EditorAssetLibrary.find_asset_data(a)
        out[a] = str(d.asset_class_path.asset_name)
    return out


def export_mesh(a, tag):
    mesh = unreal.load_asset(a)
    name = a.rsplit('.', 1)[-1]
    r = {'mesh': a, 'morphs': len(mesh.get_editor_property('morph_targets') or [])}
    g = os.path.join(EXP, f'{tag}_{name}.glb')
    o = unreal.GLTFExportOptions()
    for k in ('export_vertex_skin_weights', 'export_morph_targets'):
        o.set_editor_property(k, True)
    t = time.time()
    r['glbOk'] = bool(unreal.GLTFExporter.export_to_gltf(mesh, g, o, set()))
    r['glbS'] = round(time.time() - t, 1)
    fbx = os.path.join(EXP, f'{tag}_{name}.fbx')
    task = unreal.AssetExportTask()
    task.set_editor_property('object', mesh)
    task.set_editor_property('filename', fbx)
    task.set_editor_property('automated', True)
    task.set_editor_property('prompt', False)
    task.set_editor_property('replace_identical', True)
    r['fbxOk'] = bool(unreal.Exporter.run_asset_export_task(task))
    return r


def step():
    ph = st['phase']
    if ph == 'start':
        ch = unreal.load_asset(PATH)
        st['ch'] = ch
        sub.try_add_object_to_edit(ch)
        res['canBuild'] = sub.can_build_meta_human(ch, True)
        os.makedirs(EXP, exist_ok=True)
        log(f'loaded, canBuild={res["canBuild"]}')
        st['phase'] = 'build'
    elif ph == 'build':
        p = unreal.MetaHumanCharacterEditorBuildParameters()
        p.set_editor_property('absolute_build_path', BUILT)
        p.set_editor_property('pipeline_type', unreal.MetaHumanDefaultPipelineType.OPTIMIZED
                              if hasattr(unreal.MetaHumanDefaultPipelineType, 'OPTIMIZED')
                              else p.get_editor_property('pipeline_type'))
        res['pipelineTypes'] = [n for n in dir(unreal.MetaHumanDefaultPipelineType) if n.isupper()]
        t = time.time()
        try:
            sub.build_meta_human(st['ch'], p)
            log(f'build_meta_human returned after {time.time() - t:.1f}s')
        except Exception:
            res['buildError'] = traceback.format_exc()[-800:]
        st['phase'] = 'wait'
        st['since'] = time.time()
        st['last'] = -1
    elif ph == 'wait':
        n = len(assets_under(BUILT)) if unreal.EditorAssetLibrary.does_directory_exist(BUILT) else 0
        if n != st['last']:
            st['last'] = n
            st['stable'] = time.time()
        if (n and time.time() - st['stable'] > 20) or time.time() - st['since'] > 300:
            built = assets_under(BUILT)
            res['built'] = classes(built)
            log(f'{len(built)} built assets')
            st['phase'] = 'export'
    elif ph == 'export':
        res['exports'] = []
        for a, cls in res.get('built', {}).items():
            if cls == 'SkeletalMesh':
                try:
                    res['exports'].append(export_mesh(a, 'built'))
                except Exception:
                    res['exports'].append({'mesh': a, 'error': traceback.format_exc()[-600:]})
        # geometry route too, for comparison (morphs on the head?)
        try:
            gp = unreal.MetaHumanGeometryExportParams()
            gp.set_editor_property('project_path', '/Game/Inkwright/Built/rigged_geom')
            gp.set_editor_property('full_body_skeletal_mesh', True)
            unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(st['ch'], gp)
            g = classes(assets_under('/Game/Inkwright/Built/rigged_geom'))
            for a, cls in g.items():
                if cls == 'SkeletalMesh':
                    res['exports'].append(export_mesh(a, 'geom'))
        except Exception:
            res['geomError'] = traceback.format_exc()[-600:]
        log('exports done')
        finish()


def tick(dt):
    if st['done']:
        return
    st['frame'] += 1
    if st['frame'] < 3:
        return
    try:
        step()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()
    if time.time() - st['t0'] > 900:
        res['timeout'] = True
        finish()


unreal.register_slate_post_tick_callback(tick)
