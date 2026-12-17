"""Spike day 2: apply sample-sheets/elf.json to a new MetaHuman Character, record what happened, then quit."""
import json, os, sys, time, traceback
import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'day2_apply.json')
res = {}


def props(obj):
    out = {}
    for n in dir(obj):
        if n.startswith('_'):
            continue
        try:
            v = obj.get_editor_property(n)
        except Exception:
            continue
        out[n] = repr(v)[:200]
    return out


try:
    import sheet_to_metahuman as s2m
    with open(os.path.join(HERE, '..', 'sample-sheets', 'elf.json'), encoding='utf-8') as f:
        req = json.load(f)
    sub = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
    path = '/Game/Inkwright/Characters/spike_' + req['sheet']['id']
    t = time.time()
    ch = s2m.load_or_create(path)
    res['created'] = {'path': path, 'class': ch.get_class().get_name() if ch else None, 's': round(time.time() - t, 1)}
    # Before: constraint list with current values
    added = sub.try_add_object_to_edit(ch)
    res['addedForEdit'] = bool(added)
    before = sub.get_body_constraints(ch)
    res['constraintsBefore'] = [{'name': str(c.name), 'active': c.get_editor_property('is_active'),
                                 'target': c.get_editor_property('target_measurement'),
                                 'props': props(c)} for c in before][:60]
    res['skinSettings'] = props(ch.get_editor_property('skin_settings'))
    res['eyesSettings'] = props(ch.get_editor_property('eyes_settings'))
    res['characterProps'] = sorted(props(ch).keys())
    sub.remove_object_to_edit(ch)
    t = time.time()
    _, report = s2m.apply(req['sheet'], req.get('race'), path)
    res['apply'] = {'report': report, 's': round(time.time() - t, 1)}
    res['after'] = s2m.read_values(ch)
except Exception:
    res['error'] = traceback.format_exc()

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(res, f, indent=1, default=str)
unreal.log('[Inkwright] day2 written to ' + OUT)
unreal.SystemLibrary.quit_editor()
