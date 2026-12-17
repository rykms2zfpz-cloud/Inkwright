"""Inkwright Studio bridge (docs/UNREAL-STUDIO.md). Inkwright calls these static functions over the Remote Control
API: PUT http://127.0.0.1:30010/remote/object/call with
    {"objectPath": "/Engine/PythonTypes.Default__InkwrightBridge", "functionName": "apply_sheet",
     "parameters": {"payload": "<json>"}}
Each function takes one JSON string and returns one JSON string, so the HTTP contract stays stable when the
internals change. API names follow the UE 5.8 MetaHuman Python docs; verify them in the spike (PR 12)."""
import json
import traceback

import unreal

import sheet_to_metahuman
import export_character
import turntable

_state = {'character': None, 'sheet': None, 'last_values': {}}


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
        "metahuman": <values Inkwright worked out, PR 14>}"""
        try:
            req = json.loads(payload)
            character, report = sheet_to_metahuman.apply(req['sheet'], req.get('race'), req.get('asset'), req.get('metahuman'))
            _state['character'] = character
            _state['sheet'] = req['sheet']
            _state['last_values'] = sheet_to_metahuman.read_values(character)
            return _ok(report=report)
        except Exception as e:  # report every failure as JSON; Inkwright shows a plain sentence
            unreal.log_error(traceback.format_exc())
            return _err(f'Could not apply the character: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def poll_changes(payload):
        """Returns values the author changed in Studio since the last poll (body constraints, skin, eyes)."""
        try:
            ch = _state['character']
            if ch is None:
                return _ok(changes={})
            now = sheet_to_metahuman.read_values(ch)
            changes = {k: v for k, v in now.items() if _state['last_values'].get(k) != v}
            _state['last_values'] = now
            return _ok(changes=changes)
        except Exception as e:
            return _err(f'Could not read changes: {e}')

    @unreal.ufunction(static=True, params=[str], ret=str)
    def export(payload):
        """payload: {"formats": ["glb", "fbx", "png"], "folder": "<absolute path>", "name": "<file stem>", "minor": false}"""
        try:
            req = json.loads(payload)
            if _state['character'] is None:
                return _err('No character is open in Studio.')
            files = export_character.export(_state['character'], req)
            return _ok(files=files)
        except Exception as e:
            unreal.log_error(traceback.format_exc())
            return _err(f'Export failed: {e}')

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
