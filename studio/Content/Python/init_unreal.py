"""Runs when the Studio project opens: registers the Inkwright bridge so the Remote Control API can call it, and
writes the bridge's object path to Saved/inkwright-bridge.json so Inkwright never has to guess it."""
import json
import os

import unreal

import inkwright_bridge  # importing defines and registers the InkwrightBridge class

_cls = inkwright_bridge.InkwrightBridge.static_class()
_info = {
    'classPath': _cls.get_path_name(),
    'objectPath': unreal.get_default_object(_cls).get_path_name(),
    'engine': unreal.SystemLibrary.get_engine_version(),
}
_out = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir()), 'inkwright-bridge.json')
with open(_out, 'w', encoding='utf-8') as f:
    json.dump(_info, f, indent=1)
unreal.log('[Inkwright] Studio bridge ready: ' + _info['objectPath'])
