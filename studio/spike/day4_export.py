"""Spike day 4: find the export API fields in UE 5.9, then build + export the elf to .glb and .fbx. Writes
day4_export.json and quits. Runs inside a slate tick so async build steps get frames."""
import json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day4_export.json')
EXP = os.path.join(HERE, 'export')
res = {'steps': []}
st = {'frame': 0, 't0': time.time(), 'phase': 'start', 'done': False}
sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def log(m):
    res['steps'].append(f'{time.time() - st["t0"]:.1f}s {m}')


def fields(cls_name):
    c = getattr(unreal, cls_name, None)
    if c is None:
        return None
    try:
        o = c()
    except Exception as e:
        return {'doc': (c.__doc__ or '')[:2500], 'ctor': str(e)}
    out = {}
    for n in dir(o):
        if n.startswith('_'):
            continue
        try:
            out[n] = repr(o.get_editor_property(n))[:160]
        except Exception:
            pass
    return out


def funcs(cls_name):
    c = getattr(unreal, cls_name, None)
    return {n: (getattr(c, n).__doc__ or '').strip()[:700] for n in dir(c)
            if not n.startswith('_') and n not in dir(unreal.Object)} if c else None


def finish():
    if st['done']:
        return
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def assets_under(path):
    return [a for a in unreal.EditorAssetLibrary.list_assets(path, True, False)]


def step():
    ph = st['phase']
    if ph == 'start':
        res['buildParams'] = fields('MetaHumanCharacterEditorBuildParameters')
        res['geometryParams'] = fields('MetaHumanGeometryExportParams')
        res['dccParams'] = fields('MetaHumanDCCExportParams')
        res['exportLib'] = funcs('MetaHumanCharacterExportBlueprintLibrary')
        res['gltfOptions'] = sorted((fields('GLTFExportOptions') or {}).keys())
        res['gltfExporter'] = funcs('GLTFExporter')
        res['pipelineTypes'] = [n for n in dir(unreal.MetaHumanDefaultPipelineType) if not n.startswith('_')] \
            if hasattr(unreal, 'MetaHumanDefaultPipelineType') else None
        import sheet_to_metahuman as s2m
        with open(os.path.join(HERE, '..', 'sample-sheets', 'elf.json'), encoding='utf-8') as f:
            req = json.load(f)
        ch, _ = s2m.apply(req['sheet'], req.get('race'), '/Game/Inkwright/Characters/export_aelith')
        st['ch'] = ch
        sub.try_add_object_to_edit(ch)
        res['canBuild'] = sub.can_build_meta_human(ch, True)
        log('character ready, canBuild=%s' % res['canBuild'])
        st['phase'] = 'build'
    elif ph == 'build':
        ch = st['ch']
        p = unreal.MetaHumanGeometryExportParams()
        p.set_editor_property('project_path', '/Game/Inkwright/Built/export_aelith')
        p.set_editor_property('full_body_skeletal_mesh', True)
        t = time.time()
        try:
            unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(ch, p)
            log(f'export_geometry returned after {time.time() - t:.1f}s')
        except Exception:
            res['buildError'] = traceback.format_exc()
        st['phase'] = 'wait_build'
        st['since'] = time.time()
    elif ph == 'wait_build':
        if time.time() - st['since'] > 10:
            res['builtAssets'] = assets_under('/Game/Inkwright/Built')
            log(f'{len(res["builtAssets"])} built assets')
            st['phase'] = 'export'
    elif ph == 'export':
        os.makedirs(EXP, exist_ok=True)
        meshes = []
        for a in res.get('builtAssets', []):
            d = unreal.EditorAssetLibrary.find_asset_data(a)
            cls = str(d.asset_class_path.asset_name)
            if cls == 'SkeletalMesh':
                meshes.append(a)
        res['skeletalMeshes'] = meshes
        res['exports'] = []
        for a in meshes:
            mesh = unreal.load_asset(a)
            name = a.rsplit('.', 1)[-1]
            g = os.path.join(EXP, name + '.glb')
            try:
                o = unreal.GLTFExportOptions()
                for k in ('export_vertex_skin_weights', 'export_morph_targets'):
                    try:
                        o.set_editor_property(k, True)
                    except Exception as e:
                        log(f'gltf opt {k}: {e}')
                t = time.time()
                ok = unreal.GLTFExporter.export_to_gltf(mesh, g, o, set())
                res['exports'].append({'mesh': a, 'glb': g, 'ok': bool(ok), 's': round(time.time() - t, 1),
                                       'bytes': os.path.getsize(g) if os.path.exists(g) else 0})
            except Exception:
                res['exports'].append({'mesh': a, 'glbError': traceback.format_exc()[-600:]})
            fbx = os.path.join(EXP, name + '.fbx')
            try:
                task = unreal.AssetExportTask()
                task.set_editor_property('object', mesh)
                task.set_editor_property('filename', fbx)
                task.set_editor_property('automated', True)
                task.set_editor_property('prompt', False)
                task.set_editor_property('replace_identical', True)
                ok = unreal.Exporter.run_asset_export_task(task)
                res['exports'].append({'mesh': a, 'fbx': fbx, 'ok': bool(ok),
                                       'bytes': os.path.getsize(fbx) if os.path.exists(fbx) else 0})
            except Exception:
                res['exports'].append({'mesh': a, 'fbxError': traceback.format_exc()[-600:]})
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
    if time.time() - st['t0'] > 600:
        res['timeout'] = True
        finish()


unreal.register_slate_post_tick_callback(tick)
