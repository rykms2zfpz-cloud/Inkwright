"""Spike day 1: dump what the MetaHuman Python API offers in this engine build, then quit."""
import json, os, traceback
import unreal

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'probe_api.json')
res = {'engine': unreal.SystemLibrary.get_engine_version()}


def names(obj):
    return [n for n in dir(obj) if not n.startswith('_')]


try:
    res['metahumanClasses'] = sorted(n for n in dir(unreal) if 'metahuman' in n.lower())
    sub_cls = getattr(unreal, 'MetaHumanCharacterEditorSubsystem', None)
    res['subsystem'] = names(sub_cls) if sub_cls else None
    res['subsystemDocs'] = {}
    if sub_cls:
        for n in res['subsystem']:
            doc = getattr(getattr(sub_cls, n), '__doc__', '') or ''
            res['subsystemDocs'][n] = doc.strip()[:600]
    for cls in ('MetaHumanCharacter', 'MetaHumanCharacterBodyConstraint', 'MetaHumanCharacterSkinSettings',
                'MetaHumanCharacterEyesSettings', 'MetaHumanCharacterFactoryNew'):
        c = getattr(unreal, cls, None)
        res[cls] = (c.__doc__ or '')[:3000] if c else None
    res['remoteControl'] = sorted(n for n in dir(unreal) if 'remotecontrol' in n.lower())[:80]
    res['gltf'] = sorted(n for n in dir(unreal) if 'gltf' in n.lower())[:80]
except Exception:
    res['error'] = traceback.format_exc()

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(res, f, indent=1)
unreal.log('[Inkwright] probe written to ' + OUT)
unreal.SystemLibrary.quit_editor()
