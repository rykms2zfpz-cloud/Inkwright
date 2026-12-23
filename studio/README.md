# Inkwright Studio (Unreal Engine project scaffold)

The realistic character creator for Inkwright (see `docs/UNREAL-STUDIO.md`). The spike passed on Unreal Engine 5.9
(ADR 050), and these scripts are in use (ADR 056, 061).

## Set up (on the Windows PC)

1. Epic Games Launcher → Unreal Engine 5.8 or newer → Options → tick **MetaHuman Creator Core Data**.
2. New project (Blank, no starter content) named `InkwrightStudio` in its own repo folder.
3. Edit → Plugins: enable **MetaHuman Creator**, **Python Editor Script Plugin**, **Editor Scripting Utilities**,
   **Remote Control API**, **glTF Exporter**, **Movie Render Queue**. Restart.
4. Pick the project folder in Inkwright (Cast › Pick Studio folder…). Each time Inkwright opens Studio it puts its
   `Content/Python/` files there (ADR 097); before the first time, or without Inkwright, copy them by hand.
5. Project Settings → Plugins → Python → enable *Developer Mode* (gives Python type hints).
6. Fantasy parts (M15 step 15): install Blender. Studio makes the models a character needs into the project's `Parts`
   folder by itself, and again when `make_parts.py` changes (ADR 100). By hand, for all of them:
   `blender -b --factory-startup --python Content/Python/make_parts.py -- <project>/Parts`.
   Registry assets (step 15a) are made only when named: `-- <folder> horse-body-rigged quadruped-ref` (the centaur's
   horse body with its own skeleton, and the pony that carries the shared four-legged idle), and `elf-ears-shared`
   (needs `mh_body_ref.fbx` and `.json`, which Studio writes into `Parts` from a MetaHuman body; set
   `INKWRIGHT_MH_REF` to that folder). Register them in Inkwright; never commit them with MetaHuman data in them.
7. Restart the editor; the Output Log shows `[Inkwright] Studio bridge ready`.
8. Start the Remote Control server (console: `WebControl.StartServer`) and test from a terminal:

```powershell
curl -X PUT http://127.0.0.1:30010/remote/object/call -H "Content-Type: application/json" `
  -d '{"objectPath":"/Engine/PythonTypes.Default__InkwrightBridge","functionName":"ping","parameters":{"payload":"{}"}}'
```

## Files

| File | Purpose |
| --- | --- |
| `Content/Python/init_unreal.py` | Registers the bridge when the project opens |
| `Content/Python/inkwright_bridge.py` | `ping`, `apply_sheet`, `poll_changes`, `export`, `render_turntable`, `poll_choices`, `show_stats` |
| `Content/Python/choices_panel.py` | The Choices panel (14b, ADR 056) |
| `Content/Python/parts_stage.py` | Puts the character on the stage and attaches its parts (step 15) |
| `Content/Python/import_assets.py` | Imports models from Inkwright's asset registry (step 15a, ADR 061): on MetaHuman's body skeleton, with a skeleton of their own (idle retargeted from a reference rig through IK Rigs and an IK Retargeter), or static |
| `Content/Python/asset_textures.py` | A registered model’s own textures: imports them, builds a material per set (ADR 093) |
| `Content/Python/region_paint.py` | The tinted shapes over the character: click a body part to give it a race (ADR 096) |
| `Content/Python/ear_hide.py` | Takes the human ears off the head under animal ears (ADR 098) |
| `Content/Python/skin_layers.py` | Scales, bark, stone, seams, markings, slit pupils … drawn over the skin (step 15d) |
| `Content/Python/body_fit.py` | Measures the hips and thighs of the character, so lower bodies and goat legs fit (ADR 099) |
| `Content/Python/body_cut.py` | Leaves out the legs (or feet) where a horse, snake, spider or fish body (or hooves) takes their place (step 15f) |
| `Content/Python/glow.py` | The elemental aura: a glowing overlay material on every mesh of the character, in the element's colour (step 15k) |
| `Content/Python/groom_parts.py` | Fur and feathers: grows strands on the character's own body with Blender and binds them as an Unreal groom (step 15h; needs Blender 4.2+) |
| `Content/Python/make_grooms.py` | The Blender script `groom_parts.py` runs: grows fur or feathers on a body and saves them as Alembic |
| `Content/Python/face_shape.py` | The shape of the face from the sheet's words (`electron/studio/face.cjs`, ADR 104); leaves a hand-shaped face alone |
| `Content/Python/inner_layers.py` | The inside of a character: mana channels, organs and bones that show through the skin (ADR 106 and 107) |
| `Content/Python/lineup.py` | Several characters side by side at their true sizes (ADR 109) |
| `Content/Python/moods.py` | Breathing, walking and moods, with MetaHuman's own loops (ADR 108) |
| `Content/Python/make_inner.py` | Makes the bones and organs with Blender (ADR 107) |
| `Content/Python/skin_tint.py` | Green, blue, grey and other skin colours no human has (ADR 105) |
| `Content/Python/human_hair.py` | MetaHuman's own hair, brows, lashes and beards; the style and colour come from Inkwright (`electron/studio/hair.cjs`, ADR 103) |
| `Content/Python/head_swap.py`, `make_heads.py` | Whole animal heads for a muzzle: hides the human head; Blender makes the reptile, bull and wolf (ADR 101) |
| `Content/Python/part_models.py` | Runs Blender for the part models a character needs (ADR 100) |
| `Content/Python/make_parts.py` | Blender: the static part models (horns, antlers, halo, tusks, claws, fins, 12 kinds of ears), tails, wings and ears with bones and a looping idle motion, the lower bodies and feet, harpy arm feathers, goat legs, face parts, leaf hair, extra arms and flame hair, made from code |
| `Content/Python/sheet_to_metahuman.py` | Sheet → body constraints, skin, eyes (fill `SKIN_MAP`/`EYE_MAP` in the spike) |
| `Content/Python/universe.py`, `space_math.py` | The novel's universe to fly through, and where things are in it (ADR 062) |
| `Content/Python/character_files.py` | The character on the stage as a `.glb` (ADR 123) |
| `Content/Python/turntable.py` | Stills and turntable frames with Movie Render Queue |
| `sample-sheets/elf.json` | A high-elf woman (sheet + race template) for spike day 2 |

Never commit MetaHuman assets or generated characters to a public repo.
