"""Skin in colours no human has: green, blue, grey, crimson … (step 5.6, ADR 105).

MetaHuman paints human tones only, but its skin material has a saturation and a colour multiplier for the whole skin.
Studio takes most of the human colour out and multiplies the rest to the wanted one, so pores, lips and shading stay.
The base clothing is painted in after that step and keeps its own grey (checked by render)."""
import unreal

SATURATION, MULTIPLY = 'Basecolor Global Saturation', 'Basecolor Global Multiply'
# The skin's own colour (linear) in the pale tone Inkwright sends along, with the saturation at 0: MetaHuman keeps a warm
# share. Measured from the base colour of a grey and a green skin, which gave the same three numbers.
REFERENCE = (0.46, 0.235, 0.2)
UNDER_LAYERS = 0.25  # least colour (of the brightest channel) under a pattern: skin_layers takes less than 0.16 for clothing


def _linear(hexcol):
    h = hexcol.lstrip('#')
    out = []
    for i in (0, 2, 4):
        s = int(h[i:i + 2], 16) / 255.0
        out.append(s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4)
    return out


def _warmer(rgb):
    """A grey with a touch of warmth. The skin layers draw nothing on grey (it is how they know the clothing), so skin
    under a pattern must not be quite grey."""
    top = max(rgb)
    return [rgb[0], rgb[1] * 0.92, min(rgb[2], top * (1 - UNDER_LAYERS))] if top - min(rgb) < top * UNDER_LAYERS else rgb


def apply(comps, hexcol, layered=False):
    """Tints the live skin materials of the body and the face (`layered`: a pattern is drawn on top). Returns how many
    were tinted."""
    if not hexcol:
        return 0
    rgb = _warmer(_linear(hexcol)) if layered else _linear(hexcol)
    colour = unreal.LinearColor(*[c / r for c, r in zip(rgb, REFERENCE)], 1.0)
    done = 0
    for name in ('Face', 'Body'):
        for mat in comps[name].get_materials():
            if isinstance(mat, unreal.MaterialInstanceDynamic) and MULTIPLY in [str(n) for n in unreal.MaterialEditingLibrary.get_vector_parameter_names(mat)]:
                mat.set_scalar_parameter_value(SATURATION, 0.0)
                mat.set_vector_parameter_value(MULTIPLY, colour)
                done += 1
    return done
