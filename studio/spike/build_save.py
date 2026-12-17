"""Build the rigged elf (spike_elf_plus) into /Game/Inkwright/Built/rigged_aelith and SAVE the result to disk.
Writes build_save.json and quits."""
import json, os, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'build_save.json')
BUILT = '/Game/Inkwright/Built/rigged_aelith'
sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
res = {'steps': []}
st = {'frame': 0, 't0': time.time(), 'phase': 'build', 'done': False, 'last': -1, 'stable': time.time()}


def log(m):
    res['steps'].append(f'{time.time() - st["t0"]:.1f}s {m}')


def finish():
    st['done'] = True
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, default=str)
    unreal.SystemLibrary.quit_editor()


def tick(dt):
    if st['done']:
        return
    st['frame'] += 1
    if st['frame'] < 3:
        return
    try:
        if st['phase'] == 'build':
            ch = unreal.load_asset('/Game/Inkwright/Characters/spike_elf_plus')
            sub.try_add_object_to_edit(ch)
            p = unreal.MetaHumanCharacterEditorBuildParameters()
            p.set_editor_property('absolute_build_path', BUILT)
            t = time.time()
            sub.build_meta_human(ch, p)
            log(f'build {time.time() - t:.1f}s')
            st['phase'] = 'wait'
        elif st['phase'] == 'wait':
            n = len(unreal.EditorAssetLibrary.list_assets(BUILT, True, False))
            if n != st['last']:
                st['last'], st['stable'] = n, time.time()
            if n and time.time() - st['stable'] > 15:
                ok = unreal.EditorAssetLibrary.save_directory(BUILT, False, True)
                res['saved'] = bool(ok)
                res['count'] = n
                log(f'saved {n} assets: {ok}')
                finish()
        if time.time() - st['t0'] > 600:
            res['timeout'] = True
            finish()
    except Exception:
        res['error'] = traceback.format_exc()
        finish()


unreal.register_slate_post_tick_callback(tick)
