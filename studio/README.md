# Inkwright Studio (Unreal Engine project scaffold)

The realistic character creator for Inkwright (see `repo/docs/UNREAL-STUDIO.md`). Draft scripts for the one-week
spike (PR 12). Not tested yet: they follow the UE 5.8 MetaHuman Python docs and must be checked in the editor.

## Set up (on the Windows PC)

1. Epic Games Launcher → Unreal Engine 5.8 or newer → Options → tick **MetaHuman Creator Core Data**.
2. New project (Blank, no starter content) named `InkwrightStudio` in its own repo folder.
3. Edit → Plugins: enable **MetaHuman Creator**, **Python Editor Script Plugin**, **Editor Scripting Utilities**,
   **Remote Control API**, **glTF Exporter**, **Movie Render Queue**. Restart.
4. Copy `Content/Python/` from this folder into the project's `Content/Python/`.
5. Project Settings → Plugins → Python → enable *Developer Mode* (gives Python type hints).
6. Restart the editor; the Output Log shows `[Inkwright] Studio bridge ready`.
7. Start the Remote Control server (console: `WebControl.StartServer`) and test from a terminal:

```powershell
curl -X PUT http://127.0.0.1:30010/remote/object/call -H "Content-Type: application/json" `
  -d '{"objectPath":"/Engine/PythonTypes.Default__InkwrightBridge","functionName":"ping","parameters":{"payload":"{}"}}'
```

## Files

| File | Purpose |
| --- | --- |
| `Content/Python/init_unreal.py` | Registers the bridge when the project opens |
| `Content/Python/inkwright_bridge.py` | `ping`, `apply_sheet`, `poll_changes`, `export`, `render_turntable` |
| `Content/Python/sheet_to_metahuman.py` | Sheet → body constraints, skin, eyes (fill `SKIN_MAP`/`EYE_MAP` in the spike) |
| `Content/Python/export_character.py` | Build, export geometry, `.glb` and `.fbx` |
| `Content/Python/turntable.py` | Stills and turntable frames with Movie Render Queue |
| `sample-sheets/elf.json` | A high-elf woman (sheet + race template) for spike day 2 |

Never commit MetaHuman assets or generated characters to a public repo.
