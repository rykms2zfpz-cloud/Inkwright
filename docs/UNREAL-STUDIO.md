# Inkwright Studio: the realistic character creator (M15)

Inkwright Studio is a small Unreal Engine project that opens as its own window. The author designs and views a
character there in MetaHuman quality. Inkwright and Studio share the character sheet over a local bridge.

Since ADR 056 Studio is also where the author **makes the choices** (race, presets, overlays, parts, chimera body
regions, soul race, integration), because the model shows each change at once. The sheet stays the data: Studio
sends a change, Inkwright checks and saves it, and the model and stats follow (see §3b).

## 1. Architecture

```
Inkwright (Electron)                                   Inkwright Studio (Unreal Editor 5.8+)
─────────────────────                                  ───────────────────────────────────────
Cast view ── cast.save ──► .margin/inkwright/cast/*.json
electron/studio/bridge.cjs ── HTTP 127.0.0.1:30010 ──► Remote Control API
   apply_sheet(json)  ───────────────────────────────►   InkwrightBridge.apply_sheet → sheet_to_metahuman
   poll_changes()     ◄───────────────────────────────   values the author changed in Studio (sliders)
   export(json)       ───────────────────────────────►   character_files (glb) / photos (png)
Inkwright writes every change to the sheet file. Studio never writes into the novel folder,
except export files into Art/Characters/<name>/3D/ that Inkwright asked for (by absolute path).
```

- Launch: `UnrealEditor.exe <Studio.uproject> -RCWebControlEnable -RCWebInterfaceEnable` (Remote Control
  plugin enabled; check flag names on build day). Studio's `init_unreal.py` registers the bridge class.
- Calls: `PUT /remote/object/call` with `objectPath: /Engine/PythonTypes.Default__InkwrightBridge`,
  `functionName`, `parameters`. One JSON string in, one JSON string out, so the API stays stable.
- GPU: Inkwright's GPU queue gets a phase `studio`. Before launching Studio it unloads the writer model
  (Ollama/KoboldCpp) and ComfyUI models; it does not start a writing job while Studio is open.
- Licence: MetaHuman is free under USD 1M revenue; accept the current UE EULA (Oct 2026 removed the AI-use
  restriction) before renders go anywhere near ComfyUI. Never commit MetaHuman assets to the public repo.

## 2. Spike plan (one week, PR 12, no merge)

| Day | Goal | Pass when |
| --- | --- | --- |
| 1 | Install UE 5.8+ with *MetaHuman Creator Core Data*; enable MetaHuman Creator, Python Editor Script, Editor Scripting Utilities, Remote Control API, glTF Exporter, Movie Render Queue. Sign in for MetaHuman cloud. | A MetaHuman Character asset opens in the Creator |
| 2 | Run `studio/Content/Python/sheet_to_metahuman.py` on `studio/sample-sheets/elf.json` from the Python console | Height, chest, waist and muscularity change; constraint names printed |
| 3 | Bridge: start Remote Control, call `InkwrightBridge.ping` and `apply_sheet` with curl from the Windows terminal | JSON status comes back; character updates live |
| 4 | Export: `character_files.py` writes `.glb` (skin weights, pictures); Blender makes the `.fbx` (ADR 123) | Both open in Blender with the skeleton |
| 5 | Turntable: `turntable.render` makes a 6-second MP4 | File plays |
| 6 | Parts: attach a static horn mesh to the head socket; test an ear morph or skinned ear mesh | Visible and follows head animation |
| 7 | Measure VRAM with Studio open (Task Manager), with and without the writer model loaded; write ADR 050 | Numbers recorded; go/no-go decided |

## 3. Mapping the sheet to MetaHuman

| Sheet field | MetaHuman | Notes |
| --- | --- | --- |
| `body.metahuman` (Height, Chest Circumference …) | `set_body_constraints` with `is_active` + `target_measurement`, then `commit_body_state` | Names in `races.json` are placeholders; print the real names on day 2 and update the generator |
| `body.muscle`, `body.bodyFat` | Muscularity / fat constraints if present | — |
| `look.skin` | `character.skin_settings`, `commit_skin_settings` | Fantasy skin colours (green, red, blue) may need a material override |
| `look.eyes` | `character.eyes_settings`, `commit_eyes_settings` | Slit pupils and glow = eye material override |
| `look.hair` | wardrobe groom item + instance parameters | — |
| `outfit` | wardrobe slot selection | `base-layer` always present |
| `parts[]` | Studio-side part library (`/Game/Inkwright/Parts/<id>`) attached to sockets | Method per part in `parts.json` |
| `anatomy` | X-ray layer: skeleton mesh, organ meshes, mana splines from `anatomy.json` node positions | Positions are on a unit body (0 feet … 1 crown); scale by height |
| face | `set_face_model_coefficients` from a saved face preset, or landmarks | The description patch picks a preset; the author fine-tunes in Studio |

## 3b. Choices in Studio (ADR 056, PR 14b)

```
Studio panel (Editor Utility Widget)          Inkwright
  pick race / preset / part / region  ── push_change({field, value}) ──►  CharacterSheet check, cast.save
  model updates                       ◄── apply_sheet(json) ────────────  (the saved sheet)
  stats shown in the panel            ◄── stats(json) ──────────────────  cast.preview
```

- One change at a time, as a small JSON patch; Inkwright answers with the whole saved sheet, so both sides agree.
- A change Inkwright refuses (unknown race, a share above 1) comes back as a plain sentence for the panel.
- Chimera regions: the author picks a race in the panel and clicks a part of the body; parts nobody picked come
  from the base body (largest share), as in `src/castRegions.js`.
- Spike check (e): one panel change makes the round trip.

## 4. Exports

| File | How |
| --- | --- |
| `.glb` | `build_meta_human` (UE Optimized pipeline) → `export_geometry` (combined skeletal mesh) → `GLTFExporter.export_to_gltf` with `export_vertex_skin_weights`, `export_morph_targets`, `export_animation_sequences`; uniform scale 0.01 (cm → m). Complex materials are baked and lose detail. |
| `.fbx` | Same skeletal mesh through an asset export task with the FBX exporter. Test once in Blender. |
| PNGs | Front, side, back camera shots (Movie Render Queue, single frame) at 2048 px; neutral grey background. |
| Poster | Inkwright lays out the poster (name, race, stats, traits, handicaps) around the PNGs; no model draws text. |
| MP4 | Level sequence rotating the character 360° over 6 s; Movie Render Queue to PNG frames, then encode in Inkwright (H.264). |

Every export gets a sidecar JSON: sheet id and version, date, Unreal and MetaHuman versions, settings, licence note.
Characters under 18: no files at all from Studio (stricter than first planned, ADR 123).

## 5. Failure handling

- Studio not installed → Setup Check offers the download page; the three.js viewer is used.
- Bridge unreachable → plain sentence: "Inkwright Studio is not answering. Is it still starting? (It can take a
  minute.)" Retry once, then stop.
- MetaHuman cloud (auto-rig, textures) unavailable → keep the last built character; say what is out of date.
- A constraint name unknown → apply the rest, list the skipped names in the status.
