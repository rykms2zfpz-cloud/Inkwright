"""Inkwright Studio bridge (docs/UNREAL-STUDIO.md). Inkwright calls these static functions over the Remote Control
API: PUT http://127.0.0.1:30010/remote/object/call with
    {"objectPath": "/Engine/PythonTypes.Default__InkwrightBridge", "functionName": "apply_sheet",
     "parameters": {"payload": "<json>"}}
Each function takes one JSON string and returns one JSON string, so the HTTP contract stays stable when the
internals change. API names follow the UE 5.8 MetaHuman Python docs; verify them in the spike (PR 12)."""
import json
import time
import traceback

import unreal

import sheet_to_metahuman
import turntable

import character_files
import lineup
import parts_stage
import photos
import universe

try:  # the Choices panel (14b); a problem there must not take the bridge down
    import choices_panel
except Exception:
    choices_panel = None
    unreal.log_error('[Inkwright] Choices panel not loaded:\n' + traceback.format_exc())

_state = {'character': None, 'sheet': None, 'last_values': {}, 'rest': 0,
          'adults': False}  # everybody on the stage is 18 or older: only then are pictures taken (ADR 111)


def _adult(req):
    """Inkwright says so, and the sheet does too. A missing age is not an adult."""
    age = req['sheet'].get('age')
    return req.get('adult') is True and isinstance(age, (int, float)) and age >= 18


def _touched(asset):
    """Whether the asset was changed since it was saved. Reading the sliders stops Studio for a fifth of a second and
    Inkwright asks once a second, so they are only read when this says so (step 5.4, ADR 095)."""
    name = asset.get_outermost().get_name()
    return any(p.get_name() == name for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages())


def _ok(**data):
    return json.dumps({'ok': True, **data})


def _err(message):
    unreal.log_warning(f'[Inkwright] {message}')
    return json.dumps({'ok': False, 'error': message})


@unreal.uclass()
class InkwrightBridge(unreal.BlueprintFunctionLibrary):

    @unreal.ufunction(static=True, params=[str], ret=str)
    def ping(payload):
        return _ok(engine=unreal.SystemLibrary.get_engine_version(), studio='0.1.0')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def apply_sheet(payload):
        """payload: {"sheet": <CharacterSheet>, "race": <Race template>, "asset": "/Game/Inkwright/Characters/<id>",
        "metahuman": <values Inkwright worked out, PR 14>,
        "parts": [part ids Studio can build, step 15], "tones": {"skin": "#hex", "fur": "#hex"} (their colours),
        "inside": {"channels": …} (what glows through the skin, inner_layers.py),
        "mood": "breathing" (what the character does, moods.py; Inkwright sends it for adults only),
        "lineup": {"first": bool, "name": "<text>"} (next to the others instead of alone, lineup.py),
        "assets": [registered models for its parts and race, step 15a: assets.forStudio entries],
        "panel": {"open": bool, "choices": {...}, "stats": "<text>"} (14b: fill the Choices panel; open it and the character)}"""
        try:
            universe.close()
            req = json.loads(payload)
            character, report = sheet_to_metahuman.apply(req['sheet'], req.get('race'), req.get('asset'), req.get('metahuman'), req.get('face'))
            line = req.get('lineup')
            before, _state['adults'] = _state['adults'], False  # until this character stands there
            _state['character'] = None if line else character  # in a line-up nobody's sliders are read back
            _state['sheet'] = None if line else req['sheet']
            _state['last_values'] = None if line else sheet_to_metahuman.read_values(character)
            try:  # step 15: the character on the stage with the parts Studio can build
                how = dict(parts=req.get('parts') or [], tones=req.get('tones'), assets=req.get('assets'), hair=req.get('hair'),
                           tint=(req.get('metahuman') or {}).get('tint'), inside=req.get('inside'), mood=req.get('mood'), sex=req['sheet'].get('sex'))
                if line:
                    report['parts'] = lineup.add(character, bool(line.get('first')), str(line.get('name') or ''), **how)
                else:
                    report['parts'] = parts_stage.stage(character, frame_camera=bool((req.get('panel') or {}).get('open')), **how)
            except Exception as e:
                unreal.log_error(traceback.format_exc())
                report['parts'] = {'error': f'Could not attach the parts: {e}'}
            _state['parts'] = None if line else report['parts']
            _state['adults'] = _adult(req) and (before or not line or bool(line.get('first')))
            panel = req.get('panel')
            if panel and choices_panel is not None:
                choices_panel.show(req['sheet']['id'], panel)
                report['panel'] = True
            if panel and panel.get('open'):
                unreal.get_editor_subsystem(unreal.AssetEditorSubsystem).open_editor_for_assets([character])
            return _ok(report=report)
        except Exception as e:  # report every failure as JSON; Inkwright shows a plain sentence
            unreal.log_error(traceback.format_exc())
            return _err(f'Could not apply the character: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def poll_changes(payload):
        """payload: {"id"?: "<character id>"} -> {"changes": <body sliders moved since the last poll>, "values": <all in use>}
        (step 5.4). Nothing for another character than the one last sent."""
        try:
            ch = _state['character']
            want = json.loads(payload or '{}').get('id')
            if ch is None or (want and want != (_state['sheet'] or {}).get('id')):
                return _ok(changes={}, values={})
            if not _touched(ch) or time.time() < _state['rest']:
                return _ok(changes={}, values={})
            now = sheet_to_metahuman.read_values(ch)
            changes = {k: v for k, v in now.items() if (_state['last_values'] or {}).get(k) != v}
            _state['last_values'] = now
            if not changes:  # the sliders stand still: saved, so the next asks are free again
                unreal.EditorAssetLibrary.save_loaded_asset(ch)
                _state['rest'] = time.time() + 10 if _touched(ch) else 0
            return _ok(changes=changes, values=now)
        except Exception as e:
            return _err(f'Could not read changes: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def export(payload):
        """payload: {"pictures": {"folder", "shots"}} to photograph the stage (photos.py), then {"pictures": "status"} until it is done;
        or {"model": {"folder"}} for the character as a 3D file (character_files.py), then {"model": "status"}"""
        try:
            req = json.loads(payload)
            if 'pictures' in req:
                if req['pictures'] != 'status':
                    if not _state['adults']:
                        return _err('Pictures are only taken of characters aged 18 or older.')
                    photos.start(req['pictures']['folder'], req['pictures']['shots'])
                return _ok(**photos.status())
            if 'model' in req:
                if req['model'] != 'status':
                    if not _state['adults']:
                        return _err('3D files are only made of characters aged 18 or older.')
                    if _state['character'] is None:
                        return _err('A 3D file holds one character. Show that character alone first.')
                    character_files.start(req['model']['folder'], _state.get('parts'))
                return _ok(**character_files.status())
            return _err('This Studio does not know that kind of export. Close and open Studio to update it.')
        except Exception as e:
            unreal.log_error(traceback.format_exc())
            return _err(f'Export failed: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def universe(payload):
        """payload: {"show": "<universe.json>", "to": "<place id>"} builds the universe and flies there; {"to"} flies on, {"layers": {…}}
        switches layers, {"close": true} takes it away. Answers where the camera is (universe.py, ADR 062)"""
        try:
            return _ok(**universe.ask(json.loads(payload)))
        except Exception as e:
            unreal.log_error(traceback.format_exc())
            return _err(f'The universe could not be shown: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def render_turntable(payload):
        """payload: {"folder": "<absolute path>", "seconds": 6, "fps": 30, "minor": false}"""
        try:
            req = json.loads(payload)
            if req.get('minor'):
                return _err('Turntables are not made for characters under 18.')
            out = turntable.render(_state['character'], req)
            return _ok(frames=out)
        except Exception as e:
            unreal.log_error(traceback.format_exc())
            return _err(f'Turntable failed: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def poll_choices(payload):
        """payload: {"id": "<character id>"} -> {"choices": <newest change on the Choices panel> or null} (14b)"""
        try:
            if choices_panel is None:
                return _err('The Choices panel did not load in Studio; see its Output Log.')
            return _ok(choices=choices_panel.take(json.loads(payload).get('id')))
        except Exception as e:
            return _err(f'Could not read the Choices panel: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def show_stats(payload):
        """payload: {"id", "stats"?: "<text>", "error"?: "<why not saved>", "choices"?: {...}} (14b)"""
        try:
            if choices_panel is not None:
                req = json.loads(payload)
                choices_panel.set_stats(req.get('id'), req)
            return _ok()
        except Exception as e:
            return _err(f'Could not show the stats: {e}')
