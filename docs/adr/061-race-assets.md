# ADR 061: Race and part assets go through a registry, and reach Studio on one of three skeleton routes

- Date: 2026-12-21
- Status: Accepted (route left to the agent by the author, 16 Dec 2026: "the character building happens in Unreal;
  how assets get there is up to you"; HANDOFF-BUILDERS Part D, M15 item 15a)

## Context
M15 step 15 (15a–15k) made every race part from code: `studio/tools/make_parts.py` builds the models in Blender
into `<Studio project>/Parts`, and `parts_stage.py` imports and places them. That covers what can be made from
code. Better models will come from elsewhere: the author's own Blender work, a Character Creator 5 export (needs
their licence), or a mesh from a local image-to-3D model cleaned up in Blender. Those files differ in where they
come from, what the author may do with them, and how they are rigged, and Studio must know all three.

Item 15a also asks for two proofs: a humanoid part on MetaHuman's own skeleton, and a body with a skeleton of its
own that reuses an idle through Unreal's retargeting.

## Decision
1. **A registry in Inkwright** (`electron/studio/assets.cjs`, strict types): `<userData>/studio/assets/registry.json`
   and a copy of every file in `<userData>/studio/assets/files/<id>/`. An entry has an id, what it is for (a part or a
   race), its kind (`part`, `body`, `creature`, or `rig`: a reference rig that only carries an idle), its source
   (`inkwright-script`, `blender`, `cc5`, `image-to-3d`, `other`), a **licence (required)**, its skeleton route, and
   each file's SHA-256 and size. Model files must really be FBX or glTF binary (the first bytes are checked).
   A copy that changed or went missing after registering is reported and not sent to Studio.
2. **Shareable** means Inkwright's own models, or an open licence (MIT, CC0, CC-BY, Apache 2.0) on anything that is
   not from Character Creator. Exports and the public repo use only shareable models; nothing in the registry is ever
   committed (it lives in the profile, not the repo).
3. **Three skeleton routes**, recorded per entry and handled by `studio/Content/Python/import_assets.py`:
   - `metahuman-body`: a skeletal mesh on MetaHuman's body skeleton (`metahuman_base_skel`); on the stage it follows
     the body with a leader pose, like clothing.
   - `own`: a skeletal mesh with its own skeleton. Its idle is in its own file, or borrowed from a registered
     reference rig (`idleFrom`): Studio makes an IK Rig for both skeletons and an IK Retargeter, maps chains by name
     and retargets the idle with `IKRetargetBatchOperation.duplicate_and_retarget`. Chains come from bone names:
     `<chain>_01`, `<chain>_02` … So one pony idle reaches any four-legged body whose chains are called `spine`,
     `leg_fl`, `leg_fr`, `leg_hl`, `leg_hr`, `tail`, whatever its bone count and proportions.
   - `none`: a static mesh.
4. **Versioned folders in Unreal**: each version of a model is imported to `/Game/Inkwright/Assets/<id>/v<hash>/`.
   Scripts never delete imported assets: deleting one that another asset still uses (an IK Rig used by a
   retargeter) makes Unreal ask a question, and a question hangs a script that runs without a window. IK Rigs and
   retargeters that already exist are set up again instead of made anew.
5. **A registered model wins** over the one `make_parts.py` made for the same part.
6. `make_parts.py` keeps making the built-in parts. It also makes two registry assets on request:
   `horse-body-rigged` (the centaur's horse body with a four-legged skeleton and no motion) and `quadruped-ref` (a
   pony with other bone counts and lengths that carries the standing idle).

7. **Registry models are built in centimetres** (Blender unit scale 0.01, `FBX_SCALE_NONE`). With the default
   metres export, Unreal puts the 100× metres-to-centimetres factor on the top bone (the armature object, or `root`
   once that is named `Armature`). An idle of the model's own keeps it; an idle retargeted by Unreal writes scale 1
   there and the model shrinks a hundredfold. The built-in parts keep their metres export, since they bring their own
   idles.
8. **MetaHuman-skeleton parts are built on a copy of the real skeleton**: Studio exports a MetaHuman body to
   `<project>/Parts/mh_body_ref.fbx` with its bone and ear positions (`mh_body_ref.json`); Blender reads it, finds the
   axis order between Unreal and the file from the bones, adds the model weighted to `head` and exports it again. Such
   a file contains MetaHuman data, so it is registered as not shareable and never leaves the PC.

## Checked live (21 Dec 2026, UE 5.9, Blender 5.3)
- Registry → `bridge.applyPayload` → `apply_sheet` → `import_assets.run`: the pony and the horse body import; IK Rigs
  for both and the retargeter are made by script; the horse gets a 4 s idle (back ±0.7°, weight shift ±2.5°, tail
  swish ±23°). On the stage the centaur's horse body stands on its own skeleton and moves (tail 16 cm, back 2 cm
  between two frames 1.3 s apart; `Spike/a15a_side_a.png`, `_b.png`).
- The elf's long ears, on MetaHuman's skeleton, follow the head with a leader pose (`Spike/a15a_elf_a.png`). The human
  ear still shows under them (hiding it needs face sculpting, as in 15b).
- The horse body's idle exported as `.glb` opens in Blender: 21 bones, skin weights, one 0–96 frame action.
- `IKRetargetBatchOperation.duplicate_and_retarget` is deprecated in 5.9 (it still works; `run_batch_retarget` with an
  inputs struct replaces it). Move over when its struct is known.
- The retargeted legs bend a little more than the pony's (the horse's legs point another way at rest); fine for a
  standing idle, worth a retarget pose when walking is added.

## Addendum (23 Dec, step 5.3): `.glb`
`.glb` was accepted but never came in: Unreal's glTF importer puts its assets into folders of its own, one per piece. Studio now gives that importer (Interchange) a
pipeline that joins the pieces to one mesh, and looks in the folders below. The motion and the pictures inside the file are used. Checked in Unreal 5.9 with a
two-piece model, one without a picture and a rigged, moving one. In 5.9 `combine_static_meshes` is gone: use `combine_static_meshes_behavior`.

## Consequences
- The author can bring better models in without touching the repo; Studio imports them once per version.
- Old versions stay in the Studio project until the author deletes them in the Content Browser.
- Not yet: image-to-3D itself (TRELLIS 2 / TripoSG, to be checked on build day), Character Creator's Auto Setup.
- The form is **Cast › 3D models…** (`src/components/CastModels.jsx`, 22 Dec 2026). It takes one model file and, if
  needed, one animation file. It leaves out what Studio would ignore: parts painted on the skin, and separate texture
  files (Studio does not apply them yet, and an entry that has them loses the part's own colour). Whole bodies and
  creatures can be registered and are imported, but the stage does not place them yet; the form says so.
- Rejected: one fixed folder per asset deleted and re-imported each time (hung the editor, see 4); a skeleton
  shared by every creature (a horse, a snake and a spider share nothing useful); Hunyuan3D (licence excludes the
  EU, UK and South Korea).
