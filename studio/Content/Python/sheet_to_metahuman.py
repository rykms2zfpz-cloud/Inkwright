"""Maps an Inkwright character sheet onto a MetaHuman Character asset (UE 5.8+).

Uses the MetaHumanCharacterEditorSubsystem as documented in "Python Scripting for MetaHuman Creator":
try_add_object_to_edit, get_body_constraints / set_body_constraints (is_active, target_measurement),
commit_body_state, character.skin_settings + commit_skin_settings, character.eyes_settings + commit_eyes_settings,
remove_object_to_edit. Property names inside skin/eyes settings are not listed in the docs: print them in the spike
(dir(character.skin_settings)) and fill SKIN_MAP / EYE_MAP below."""
import unreal

import face_shape

SUB = unreal.MetaHumanCharacterEditorSubsystem


def _subsystem():
    return unreal.get_editor_subsystem(SUB)


def _norm(name):
    return str(name).lower().replace(' ', '_')


def load_or_create(asset_path):
    """Loads /Game/Inkwright/Characters/<id> or creates a new MetaHuman Character asset there."""
    if unreal.EditorAssetLibrary.does_asset_exist(asset_path):
        return unreal.load_asset(asset_path)
    folder, name = asset_path.rsplit('/', 1)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    factory = unreal.MetaHumanCharacterFactoryNew()  # verify the factory class name in the spike
    return tools.create_asset(name, folder, unreal.MetaHumanCharacter, factory)


# Spike day 2 (UE 5.9): the generator's placeholder names -> the real constraint names.
ALIASES = {
    'chest circumference': 'chest', 'waist circumference': 'waist', 'hip circumference': 'hip',
    'shoulder width': 'across_shoulder', 'neck circumference': 'neck',
}
# Default upper / lower arm lengths of the template (59.48 cm together): a sheet's 'Arm Length' is split by them.
ARM_SPLIT = 34.06 / (34.06 + 25.43)
# Fat, Muscularity and Masculine/Feminine are not 0..1 in MetaHuman but about -2.7..2.7 with 0 = average.
# The sheet keeps 0..1 fractions (body fat share, muscle); these convert them (tune by eye in Studio).
FAT_AVG, FAT_STEP = 0.25, 8.0
MUSCLE_AVG, MUSCLE_STEP = 0.35, 6.0
SEX_AXIS = {'female': 1.5, 'male': -1.5}  # sign checked by render on spike day 2


def to_constraints(body, sex):
    """Sheet body.metahuman values -> {constraint_name_normalised: value} in MetaHuman's units."""
    out = {}
    for key, value in body.items():
        k = ALIASES.get(_norm(key).replace('_', ' '), _norm(key))
        v = float(value)
        if k == 'arm_length':
            out['upper_arm_length'] = round(v * ARM_SPLIT, 2)
            out['lower_arm_length'] = round(v * (1 - ARM_SPLIT), 2)
            continue
        if k == 'fat' and 0 <= v <= 1:
            v = (v - FAT_AVG) * FAT_STEP
        elif k == 'muscularity' and 0 <= v <= 1:
            v = (v - MUSCLE_AVG) * MUSCLE_STEP
        out[k] = v
    if sex in SEX_AXIS and 'masculine/feminine' not in out:
        out['masculine/feminine'] = SEX_AXIS[sex]
    return out


def apply(sheet, race=None, asset_path=None, mh=None, face=None):
    """Applies body constraints and looks. Returns (character, report). Unknown constraint names are skipped and
    listed, so one renamed slider never blocks the rest. `mh` is what Inkwright worked out (PR 14:
    electron/studio/metahuman.cjs): {constraints: {real name: value}, skin: {u, v}, iris: {u, v, tint?}, coverage};
    without it the older sheet mapping below is used."""
    asset_path = asset_path or f"/Game/Inkwright/Characters/{sheet['id']}"
    character = load_or_create(asset_path)
    sub = _subsystem()
    report = {'applied': [], 'skipped': [], 'constraintNames': []}
    # Show the real skin: without this MetaHuman previews the grey clay material and no skin or eye colour shows
    # (checked by render, 20 Dec 2026). Set before the character opens for editing.
    _show_skin(character)
    added = sub.try_add_object_to_edit(character)
    try:
        if mh:
            targets = {_norm(k): float(v) for k, v in (mh.get('constraints') or {}).items()}
        else:
            body = dict((race or {}).get('presets', {}).get(sheet.get('sex', 'female'), {}).get('metahuman', {}))
            body.update((sheet.get('body') or {}).get('metahuman', {}))
            targets = to_constraints(body, sheet.get('sex'))
        constraints = sub.get_body_constraints(character)
        by_name = {_norm(c.name): c for c in constraints}
        report['constraintNames'] = sorted(by_name.keys())
        for key, value in targets.items():
            c = by_name.get(key)
            if c is None:
                report['skipped'].append(key)
                continue
            lo = c.get_editor_property('min_measurement')
            hi = c.get_editor_property('max_measurement')
            clamped = min(max(value, lo), hi)
            if clamped != value:
                report.setdefault('clamped', []).append(key)
            c.set_editor_property('is_active', True)
            c.set_editor_property('target_measurement', clamped)
            report['applied'].append(key)
        sub.set_body_constraints(character, list(by_name.values()))
        sub.commit_body_state(character)
        if mh:
            _apply_mh_looks(sub, character, mh, report)
        else:
            _apply_looks(sub, character, sheet, report)
        if face is not None:
            try:
                report['face'] = face_shape.apply(sub, character, face)
            except Exception as e:  # the body and colours still count
                report['face_error'] = f'Could not shape the face: {e}'
    finally:
        if added:
            sub.remove_object_to_edit(character)
    unreal.EditorAssetLibrary.save_loaded_asset(character)
    return character, report


def _show_skin(character):
    try:
        character.set_editor_property('preview_material_type', unreal.MetaHumanCharacterSkinPreviewMaterial.EDITABLE)
    except Exception as e:  # an older MetaHuman without the setting: the colours are still stored
        unreal.log_warning(f'[Inkwright] could not switch the preview to the skin material: {e}')


SKIN_MAP = {}  # e.g. {'tone': 'skin_tone_u'}: fill in the spike from dir(character.skin_settings)
EYE_MAP = {}


def _apply_looks(sub, character, sheet, report):
    look = sheet.get('look') or {}
    if SKIN_MAP and look:
        skin = character.skin_settings
        for k, prop in SKIN_MAP.items():
            if k in look:
                skin.set_editor_property(prop, look[k])
        sub.commit_skin_settings(character, skin)
        report['applied'].append('skin')
    if EYE_MAP and look:
        eyes = character.eyes_settings
        for k, prop in EYE_MAP.items():
            if k in look:
                eyes.set_editor_property(prop, look[k])
        sub.commit_eyes_settings(character, eyes)
        report['applied'].append('eyes')


def _apply_mh_looks(sub, character, mh, report):
    """Skin tone, iris colour and the base clothing layer (always on: the coverage rule)."""
    settings = character.get_editor_property('skin_settings')
    skin = settings.get_editor_property('skin')
    if mh.get('skin'):
        skin.set_editor_property('u', float(mh['skin']['u']))
        skin.set_editor_property('v', float(mh['skin']['v']))
        report['applied'].append('skin')
    skin.set_editor_property('show_top_underwear', True)
    settings.set_editor_property('skin', skin)
    sub.commit_skin_settings(character, settings)
    report['coverage'] = bool(skin.get_editor_property('show_top_underwear'))
    iris_in = mh.get('iris')
    if iris_in:
        eyes = character.get_editor_property('eyes_settings')
        for side in ('eye_left', 'eye_right'):
            eye = eyes.get_editor_property(side)
            iris = eye.get_editor_property('iris')
            iris.set_editor_property('primary_color_u', float(iris_in['u']))
            iris.set_editor_property('primary_color_v', float(iris_in['v']))
            t = iris_in.get('tint')
            iris.set_editor_property('global_tint', unreal.LinearColor(t['r'], t['g'], t['b'], 1.0) if t else unreal.LinearColor(1.0, 1.0, 1.0, 1.0))
            eye.set_editor_property('iris', iris)
            eyes.set_editor_property(side, eye)
        sub.commit_eyes_settings(character, eyes)
        report['applied'].append('eyes')


def read_values(character):
    """Current constraint targets, for poll_changes. Keys match the sheet's body.metahuman keys."""
    sub = _subsystem()
    added = sub.try_add_object_to_edit(character)
    try:
        return {str(c.name): round(float(c.get_editor_property('target_measurement')), 2)
                for c in sub.get_body_constraints(character) if c.get_editor_property('is_active')}
    finally:
        if added:
            sub.remove_object_to_edit(character)


if __name__ == '__main__':
    # Spike day 2: run from the Unreal Python console with a sample sheet.
    import json, os
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, '..', '..', 'sample-sheets', 'elf.json'), encoding='utf-8') as f:
        req = json.load(f)
    _, rep = apply(req['sheet'], req.get('race'))
    unreal.log(json.dumps(rep, indent=2))
