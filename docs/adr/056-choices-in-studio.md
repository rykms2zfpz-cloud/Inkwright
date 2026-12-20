# ADR 056: Character choices are made in Inkwright Studio; the sheet stays the data underneath

- Date: 2026-12-15
- Status: Accepted (author, 2026-12-15: "I would rather make these choices in Unreal Engine where I can see the
  changes immediately and it looks good. But if this part is needed you can keep it in the background as data.")

## Context
The Builders plan (HANDOFF-BUILDERS §0) builds data first and 3D second. M13 items 4 and 5 (#89, #90) put the
character choices (race, presets, overlays, hybrid shares, chimera body regions, soul race, integration) into the
Cast view, a form inside Inkwright. Inkwright Studio (Unreal + MetaHuman, M15) was planned to read the sheet and
send back only the sliders the author moved there.

After seeing the Cast view, the author wants to make these choices where the result shows at once and looks right:
in Studio.

## Decision
- **Studio is where the author shapes a character**: race and male/female preset, overlays, parts (ears, horns,
  tails, wings …), which race each body part comes from (chimeras, painted on the 3D body), the soul's race,
  integration, and the body and face sliders. Every change shows on the model at once.
- **The character sheet stays the single source of truth** (ADR 047, 055). Studio sends each change over the bridge;
  Inkwright checks it (`CharacterSheet`, the same rules as `cast.save`), saves it, and sends the stats back
  (`cast.preview`) so Studio can show them. Studio still never writes novel files itself.
- **The Cast view stays** as the data layer's own editor: for the stats over chapters, traits, relations and notes,
  for machines without Unreal, and as the fallback next to the three.js viewer. It is not grown further for now.
- New M15 item **14b, Choices in Studio**, after the spike (PR 12) and the bridge (PR 13). The spike gets one more
  check: a Studio panel change reaches Inkwright and comes back as a saved sheet.
- M13 items 6 (create from description) and 7 (import the cast from the Story Bible) stay in the plan: they make
  sheet data, which Studio then shows. They wait until the Studio choices work.
- The per-novel stat-rule setting (M13 item 5) is dropped for now: it would add a file to the novel folder, and
  the author has not asked for it.

## Consequences
- Nothing in Studio is built before the author installs Unreal Engine 5.8+ and MetaHuman. That needs the author's
  Epic account and licence, so it is on the author's to-do list.
- If the spike fails (a) or (b) (ADR 050), the choices stay in the Cast view and the three.js viewer shows them.
- The chimera rules in `src/castRegions.js` and `stats.cjs` are shared: Studio sends regions; Inkwright resolves.

## Built (M15 14b, 2026-12-20)
- **Show in Studio** (Cast view) shapes the character, opens it in MetaHuman Creator and opens its **Choices panel**,
  and links the character. The panel is a data asset (`/Game/Inkwright/Choices/<id>`, Python class
  `InkwrightChoices`, `studio/Content/Python/choices_panel.py`) shown in Unreal's details editor: sex, races and
  shares, the race of each body part (chimeras), the soul's race, integration, overlays and parts, and the stats
  Inkwright sends back. Its dropdowns come from `Saved/inkwright-library.json`, which Inkwright writes before it
  starts Studio.
- **Inkwright asks, Studio answers**: while a character is linked, Inkwright polls the panel once a second
  (`poll_choices`, the newest snapshot only), applies it to the sheet (`electron/studio/choices.cjs`), saves it with
  `sheets.save` (the Cast view's rules), and answers with `show_stats`, or reshapes the body with `apply_sheet` when
  sex, races, body parts or parts changed (`electron/studio/link.cjs`). A refused change is not saved: the panel
  shows why and gets the saved choices back. Studio opens no port and writes no novel file; both new functions are
  on Studio's Remote Control allow-list. The Cast view reloads a sheet Studio changed (or warns about unsaved edits).
- **Checked live** (UE 5.9): the chimera example of `test/e2e/chimera.e2e.mjs`, picked on the panel, saved the same
  sheet as the Cast view test, and the panel showed the same stats at integration 0 and 1.
- **Not yet**: painting body parts by clicking the 3D body (the panel has one race dropdown per body part); the
  body and face sliders of MetaHuman Creator flowing back into the sheet (`poll_changes`).
