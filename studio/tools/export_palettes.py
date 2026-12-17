"""Exports MetaHuman Creator's skin-tone and iris palette textures to PNG for studio/tools/colour_map.cjs (PR 14).
Run in Studio:  UnrealEditor.exe <uproject> -ExecCmds="py <path>/export_palettes.py"
Writes <project>/Saved/palettes/skin_bar.png and iris.png, then quits. The PNGs are Epic's: never commit them."""
import os
import unreal

OUT = os.path.join(unreal.Paths.project_saved_dir(), 'palettes')
os.makedirs(OUT, exist_ok=True)
for name, path in [('skin_bar', '/MetaHumanCharacter/Textures/T_Skin_Bar_Color_Picker'),
                   ('iris', '/MetaHumanCharacter/Lookdev_UHM/Eye/Textures/T_iris_color_picker')]:
    task = unreal.AssetExportTask()
    task.object = unreal.load_asset(path)
    task.filename = os.path.join(OUT, name + '.png')
    task.automated = True
    task.prompt = False
    task.replace_identical = True
    unreal.log(f'[Inkwright] {name}: {unreal.Exporter.run_asset_export_task(task)} -> {task.filename}')
unreal.SystemLibrary.quit_editor()
