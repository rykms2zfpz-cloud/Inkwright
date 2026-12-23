"""MetaHuman's own hair, brows, lashes and beards on the stage character (step 5.6, ADR 103).

Inkwright works out which style and colour (electron/studio/hair.cjs) and sends
{"slots": {"Hair": "WI_Hair_L_Straight", ...}, "color": {"Melanin": 0.8, ...}, "dye": "#hex" or None}.
The styles come with the MetaHuman plugin on this PC (its optional content); nothing is copied into the project."""
import unreal

SLOTS = {'Hair': 'Hair', 'Eyebrows': 'Eyebrows', 'Eyelashes': 'Eyelashes', 'Beard': 'Beards', 'Mustache': 'Mustaches'}
FOLDER = '/MetaHumanCharacter/Optional/Grooms/Bindings/'


def _colour(inst, spec):
    """Sets the colour on every style worn. The settings exist only once the character is assembled."""
    values = spec.get('color') or {}
    dye = str(spec.get('dye') or '').lstrip('#')
    tint = [((int(dye[i:i + 2], 16) / 255.0) ** 2.2) for i in (0, 2, 4)] if len(dye) == 6 else [1.0, 1.0, 1.0]
    for path in inst.get_instance_parameter_item_paths():
        by_name = {str(p.name): p for p in inst.get_instance_parameters(path)}
        for name, value in values.items():
            if name in by_name:
                by_name[name].set_float(float(value))
        if 'DyeColor' in by_name:
            by_name['DyeColor'].set_color(unreal.LinearColor(*tint, 1.0))


def put_on(sub, character, spec):
    """Dresses the open character in `spec` and assembles it. Slots not in `spec` are emptied (an earlier send may have
    filled them). Returns the styles that are not on this PC."""
    wanted = (spec or {}).get('slots') or {}
    collection = sub.get_preview_collection(character)
    inst = collection.get_default_instance()
    missing = []
    for slot, folder in SLOTS.items():
        key = unreal.MetaHumanPaletteItemKey()
        name = wanted.get(slot)
        if name:
            path = f'{FOLDER}{folder}/{name}'
            item = unreal.load_asset(path) if unreal.EditorAssetLibrary.does_asset_exist(path) else None
            if item is None:
                missing.append(name)
            else:
                known = collection.get_item_keys_for_wardrobe_item(item)
                key = known[0] if known else collection.try_add_item_from_wardrobe_item(slot, item)
        inst.set_single_slot_selection(slot, key)
    sub.on_edit_preview_collection(character)
    sub.assemble_for_preview(character)
    if wanted:
        _colour(inst, spec)
    return missing
