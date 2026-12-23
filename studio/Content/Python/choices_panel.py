"""Inkwright Studio's Choices panel (M15 14b, ADR 056).

The panel is a data asset (/Game/Inkwright/Choices/<character id>) of the Python class InkwrightChoices, opened in
Unreal's details editor: sex, races and shares, which race each body part comes from, the soul's race, integration,
overlays and parts, plus the stats Inkwright sends back. Its dropdowns are enums built at start-up from
Saved/inkwright-library.json, which Inkwright writes before it starts Studio.

Studio never saves anything itself: a tick checks the panel twice a second and keeps the newest snapshot of the
author's choices; Inkwright collects it (poll_choices), checks and saves the sheet, and answers with stats
(show_stats) or reshapes the character (apply_sheet with a 'panel' part)."""
import json
import os
import re

import unreal

import region_paint

FOLDER = '/Game/Inkwright/Choices'
REGIONS = ['head', 'face', 'eyes', 'ears', 'horns', 'torso', 'arms', 'hands', 'legs', 'feet', 'tail', 'wings', 'skin',
           'bones', 'organs', 'blood', 'channels']
MAX_RACES = 6


def _library():
    path = os.path.join(unreal.Paths.project_saved_dir(), 'inkwright-library.json')
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:  # Studio opened by hand before Inkwright ever started it: the races Studio always knows
        return {'races': [{'id': 'human', 'name': 'Human'}], 'overlays': [], 'parts': []}


def _key(i, item_id):
    """An enum entry name from an id ('high-elf' -> HIGH_ELF); prefixed when it would start with a digit."""
    k = re.sub(r'[^A-Za-z0-9]+', '_', item_id).strip('_').upper() or f'ITEM_{i}'
    return k if not k[0].isdigit() else f'I_{k}'


def _make_enum(name, items, first=None):
    """A UEnum named `name`: optional `first` (key, display) then one entry per library item. Returns (enum, key->id)."""
    body, ids = {}, {}
    n = 0
    if first:
        body[first[0]] = unreal.uvalue(n, meta={'DisplayName': first[1]})
        ids[first[0]] = None
        n += 1
    for i, it in enumerate(items):
        k = _key(i, it['id'])
        if k in body:
            continue
        body[k] = unreal.uvalue(n, meta={'DisplayName': it['name']})
        ids[k] = it['id']
        n += 1
    return unreal.uenum()(type(name, (unreal.EnumBase,), body)), ids


LIB = _library()
InkRace, RACE_IDS = _make_enum('InkRace', LIB['races'], ('NONE', '(none)'))
InkSoul, SOUL_IDS = _make_enum('InkSoul', [r for r in LIB['races'] if r['id'] != 'human'], ('HUMAN', 'Human (or no race)'))
InkOverlay, OVERLAY_IDS = _make_enum('InkOverlay', LIB['overlays'], ('NONE', '(none)'))
InkPart, PART_IDS = _make_enum('InkPart', LIB['parts'], ('NONE', '(none)'))


@unreal.uenum()
class InkSex(unreal.EnumBase):
    FEMALE = unreal.uvalue(0, meta={'DisplayName': 'Female'})
    MALE = unreal.uvalue(1, meta={'DisplayName': 'Male'})
    OTHER = unreal.uvalue(2, meta={'DisplayName': 'Other'})


def _region_props():
    return {r: unreal.uproperty(InkRace, meta={'Category': 'Chimera: which race each body part comes from',
                                               'DisplayName': r.capitalize(),
                                               'ToolTip': '(none) = from the base body (the race with the largest share)'})
            for r in REGIONS}


@unreal.ustruct()
class InkRaceShare(unreal.StructBase):
    race = unreal.uproperty(InkRace, meta={'DisplayName': 'Race'})
    share = unreal.uproperty(float, meta={'DisplayName': 'Share', 'ClampMin': '0', 'ClampMax': '1'})


PAINT_CATEGORY = 'Chimera: which race each body part comes from'
_props = {
    'status': unreal.uproperty(str, meta={'Category': '1 Inkwright', 'DisplayName': 'Inkwright says', 'MultiLine': 'true'}),
    'stats': unreal.uproperty(str, meta={'Category': '1 Inkwright', 'DisplayName': 'Stats (from Inkwright)', 'MultiLine': 'true'}),
    'sex': unreal.uproperty(InkSex, meta={'Category': '2 Body', 'DisplayName': 'Sex'}),
    'races': unreal.uproperty(unreal.Array(InkRaceShare), meta={'Category': '2 Body', 'DisplayName': 'Races and shares'}),
    'soul_race': unreal.uproperty(InkSoul, meta={'Category': '3 Soul', 'DisplayName': "Soul's race",
                                                 'ToolTip': 'Intelligence, wisdom and charisma come from the soul'}),
    'integration': unreal.uproperty(float, meta={'Category': '3 Soul', 'DisplayName': 'Integration', 'ClampMin': '0', 'ClampMax': '1',
                                                 'ToolTip': 'How far the body has accepted the soul (0 = fresh, 1 = fully)'}),
    'overlays': unreal.uproperty(unreal.Array(InkOverlay), meta={'Category': '4 Overlays and parts', 'DisplayName': 'Overlays'}),
    'parts': unreal.uproperty(unreal.Array(InkPart), meta={'Category': '4 Overlays and parts', 'DisplayName': 'Parts'}),
    'character_id': unreal.uproperty(str, meta={'Category': '1 Inkwright', 'DisplayName': 'Character'}),
}
_props['paint_with'] = unreal.uproperty(InkRace, meta={
    'Category': PAINT_CATEGORY, 'DisplayName': 'Click body parts to give them',
    'ToolTip': 'Pick a race from "Races and shares", then click body parts of the character in the main view. '
               'Click a part again to give it back to the base body. (none) = off'})
_props.update(_region_props())
InkwrightChoices = unreal.uclass()(type('InkwrightChoices', (unreal.PrimaryDataAsset,), _props))

PART_REGIONS = {p['id']: p['region'] for p in LIB['parts'] if p.get('region') in REGIONS}  # an older Inkwright sends no regions
RACE_NAMES = {r['id']: r['name'] for r in LIB['races']}
_state = {'id': None, 'asset': None, 'last': None, 'pending': None, 'tick': 0.0, 'shown': None}


def _ids_to_key(ids, value, default):
    for k, v in ids.items():
        if v == value:
            return k
    return default


def _enum(enum_cls, key):
    return getattr(enum_cls, key)


def _key_of(value):
    return str(value.name) if hasattr(value, 'name') else str(value).split('.')[-1].rstrip('>').split(':')[0]


def snapshot(asset):
    """The author's choices on the panel, in Inkwright's terms (electron/studio/choices.cjs)."""
    races = []
    for rs in asset.get_editor_property('races'):
        rid = RACE_IDS.get(_key_of(rs.get_editor_property('race')))
        if rid:
            races.append({'race': rid, 'share': round(float(rs.get_editor_property('share')), 3)})
    regions = {}
    for r in REGIONS:
        rid = RACE_IDS.get(_key_of(asset.get_editor_property(r)))
        if rid:
            regions[r] = rid
    return {
        'sex': _key_of(asset.get_editor_property('sex')).lower(),
        'races': races,
        'regions': regions,
        'soulRace': SOUL_IDS.get(_key_of(asset.get_editor_property('soul_race'))),
        'integration': round(float(asset.get_editor_property('integration')), 3),
        'overlays': [x for x in (OVERLAY_IDS.get(_key_of(o)) for o in asset.get_editor_property('overlays')) if x],
        'parts': [x for x in (PART_IDS.get(_key_of(p)) for p in asset.get_editor_property('parts')) if x],
    }


def _fill(asset, ch):
    """Puts Inkwright's saved choices on the panel."""
    asset.set_editor_property('sex', _enum(InkSex, {'female': 'FEMALE', 'male': 'MALE'}.get(ch.get('sex'), 'OTHER')))
    rows = []
    for r in ch.get('races', [])[:MAX_RACES]:
        row = InkRaceShare()
        row.set_editor_property('race', _enum(InkRace, _ids_to_key(RACE_IDS, r['race'], 'NONE')))
        row.set_editor_property('share', float(r['share']))
        rows.append(row)
    asset.set_editor_property('races', rows)
    for r in REGIONS:
        asset.set_editor_property(r, _enum(InkRace, _ids_to_key(RACE_IDS, ch.get('regions', {}).get(r), 'NONE')))
    asset.set_editor_property('soul_race', _enum(InkSoul, _ids_to_key(SOUL_IDS, ch.get('soulRace'), 'HUMAN')))
    asset.set_editor_property('integration', float(ch.get('integration', 0)))
    asset.set_editor_property('overlays', [_enum(InkOverlay, _ids_to_key(OVERLAY_IDS, o, 'NONE')) for o in ch.get('overlays', [])])
    asset.set_editor_property('parts', [_enum(InkPart, _ids_to_key(PART_IDS, p, 'NONE')) for p in ch.get('parts', [])])


def _paint_race(asset):
    return RACE_IDS.get(_key_of(asset.get_editor_property('paint_with')))


def _shapes(asset, again=False):
    """Shows, recolours or removes the shapes to click on, when what they show has changed."""
    snap = snapshot(asset)
    want = (snap['regions'], [r['race'] for r in snap['races']]) if _paint_race(asset) else None
    if want == _state['shown'] and not again:
        return
    _state['shown'] = want
    if want is None:
        region_paint.hide()
        return
    regions, races = want
    base = max(snap['races'], key=lambda r: r['share'])['race'] if snap['races'] else 'human'
    region_paint.show(lambda r: races.index(regions[r]) if regions.get(r) in races else None,
                      lambda r: RACE_NAMES.get(regions.get(r, base), base))


def paint(asset, region):
    """The author clicked a body part: it comes from the picked race now, or from the base body again."""
    race = _paint_race(asset)
    if race not in [r['race'] for r in snapshot(asset)['races']]:
        asset.set_editor_property('status', f'Add {RACE_NAMES.get(race, race)} to "Races and shares" first, then click body parts.')
        return False
    given = RACE_IDS.get(_key_of(asset.get_editor_property(region))) == race
    asset.set_editor_property(region, _enum(InkRace, 'NONE' if given else _ids_to_key(RACE_IDS, race, 'NONE')))
    return True


def _asset_for(cid):
    path = f'{FOLDER}/{re.sub(r"[^A-Za-z0-9_]", "_", cid)}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        a = unreal.load_asset(path)
        if isinstance(a, InkwrightChoices):
            return a
        unreal.EditorAssetLibrary.delete_asset(path)
    factory = unreal.DataAssetFactory()
    factory.set_editor_property('data_asset_class', InkwrightChoices)
    folder, name = path.rsplit('/', 1)
    return unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, folder, InkwrightChoices, factory)


def show(cid, panel):
    """From apply_sheet: fill the panel with the saved choices and stats; open it when asked."""
    asset = _asset_for(cid)
    _fill(asset, panel.get('choices') or {})
    asset.set_editor_property('character_id', cid)
    asset.set_editor_property('stats', panel.get('stats') or '')
    asset.set_editor_property('status', 'Saved in Inkwright. Change anything here; Inkwright checks and saves it.')
    _state.update(id=cid, asset=asset, last=snapshot(asset), pending=None)
    try:  # the stage was built anew, and the shapes went with it
        _shapes(asset, again=True)
    except Exception as e:
        unreal.log_warning(f'[Inkwright] could not show the body parts to click: {e}')
    if panel.get('open'):
        unreal.get_editor_subsystem(unreal.AssetEditorSubsystem).open_editor_for_assets([asset])


def set_stats(cid, msg):
    """From show_stats: the numbers after a saved change, or why a change was not saved (then the saved choices)."""
    asset = _state['asset']
    if asset is None or _state['id'] != cid:
        return
    if msg.get('choices') and msg.get('error'):
        _fill(asset, msg['choices'])
        _state['last'] = snapshot(asset)
    if msg.get('stats') is not None:
        asset.set_editor_property('stats', msg['stats'])
    asset.set_editor_property('status', msg.get('error') or 'Saved in Inkwright.')


def take(cid):
    """For poll_choices: the newest unsent snapshot of the author's choices, or None."""
    if _state['id'] != cid:
        return None
    p, _state['pending'] = _state['pending'], None
    return p


def _tick(dt):
    _state['tick'] += dt
    if _state['tick'] < 0.5 or _state['asset'] is None:
        return
    _state['tick'] = 0.0
    try:
        now = snapshot(_state['asset'])
    except Exception:  # the asset was deleted or the editor is closing
        _state['asset'] = None
        return
    try:
        region = region_paint.clicked(PART_REGIONS) if _paint_race(_state['asset']) else None
        if region and paint(_state['asset'], region):
            now = snapshot(_state['asset'])
        _shapes(_state['asset'])
    except Exception as e:  # clicking is an extra: the panel works without it
        unreal.log_warning(f'[Inkwright] clicking body parts: {e}')
    if now != _state['last']:
        _state['last'] = now
        _state['pending'] = now
        _state['asset'].set_editor_property('status', 'Sending to Inkwright…')


unreal.register_slate_post_tick_callback(_tick)
