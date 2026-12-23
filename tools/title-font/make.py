"""Makes resources/fonts/Cinzel-Title.ttf from Cinzel.ttf for the 3D titles (ADR 113).

pip install fonttools skia-pathops
python tools/title-font/make.py

One weight (800), no overlapping outlines, and every narrow notch filled with a small curve: a rounded edge in 3D would
shoot out of a sharp one (the waist of the B). The SIL Open Font License 1.1 of Cinzel applies to the result.
"""
from pathlib import Path

import pathops
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTS = Path(__file__).resolve().parents[2] / "resources" / "fonts"
RADIUS = 11   # of 1000 units

font = instancer.instantiateVariableFont(TTFont(FONTS / "Cinzel.ttf"), {"wght": 800})


def grown(path, by):
    line = pathops.Path(path)
    line.stroke(2 * by, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    line.convertConicsToQuads()
    return line


def points(contour):
    """The contour as a plain polygon."""
    out = []
    for verb, pts in contour.segments:
        if verb in ("moveTo", "lineTo"):
            out.append(pts[0])
        elif verb == "qCurveTo":
            if pts[-1] is None:                                   # a closed curve without a corner
                pts = (*pts[:-1], tuple((pts[0][k] + pts[-2][k]) / 2 for k in (0, 1)))
            whole = [out[-1] if out else pts[-1], *pts]
            out = out or [whole[0]]
            for i in range(1, len(whole) - 1):
                p0 = out[-1]
                c = whole[i]
                p2 = whole[i + 1] if i == len(whole) - 2 else ((c[0] + whole[i + 1][0]) / 2, (c[1] + whole[i + 1][1]) / 2)
                out += [tuple((1 - t) ** 2 * p0[k] + 2 * t * (1 - t) * c[k] + t * t * p2[k] for k in (0, 1)) for t in (0.25, 0.5, 0.75, 1)]
    return out


def surface(path):
    """How much ink a letter has: its shapes minus its holes."""
    total = 0
    for c in path.contours:
        poly = points(c)
        a = abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]))) / 2
        total += a if c.clockwise else -a
    return total


def inside(p, poly):
    hit = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def directed(path):
    """Letters run clockwise and their holes the other way: the library loses that in some letters, and the hole is filled."""
    path.convertConicsToQuads()
    shapes = [(c, points(c)) for c in path.contours]
    out = pathops.Path(fillType=pathops.FillType.WINDING)
    for c, poly in shapes:
        hole = sum(1 for _, other in shapes if other is not poly and inside(poly[0], other)) % 2 == 1
        if c.clockwise == hole:
            c.reverse()
        c.draw(out.getPen())
    return out


def op(a, b, how):
    return directed(pathops.op(a, b, how, fix_winding=False))


def closed(path, r):
    """The letter with every gap narrower than 2 r filled; never less than the letter was."""
    out = op(path, grown(path, r), pathops.PathOp.UNION)
    return op(path, op(out, grown(out, r), pathops.PathOp.DIFFERENCE), pathops.PathOp.UNION)


left = []
glyphs, table = font.getGlyphSet(), font["glyf"]
done = {}
for name in font.getGlyphOrder():
    path = pathops.Path()
    glyphs[name].draw(path.getPen(glyphSet=glyphs))
    path.simplify(fix_winding=False)
    path = directed(path)
    holes = sum(not c.clockwise and abs(c.area) > 1500 for c in path.contours)   # tiny ones are where strokes cross
    if len(list(path.segments)):
        for r in (RADIUS, 10.6, 11.7, 9.3, 12.9, 8.1, 7.3, 6.1, 5.2):                 # the path library gives up on a few letters at some radii
            try:
                new = closed(path, r)
                # filling notches adds a little ink; less ink or much more means that the library lost a part or closed a hole
                if not 0.999 < surface(new) / surface(path) < 1.12 or sum(not c.clockwise for c in new.contours) < holes:
                    continue
                path = new
                break
            except pathops.PathOpsError:
                continue
        else:
            left.append(name)
    pen = TTGlyphPen(None)
    path.draw(pen)
    done[name] = pen.glyph()
for name, g in done.items():
    table[name] = g
for r in font["name"].names:
    if r.nameID in (1, 4, 16):
        r.string = "Cinzel Title"
    elif r.nameID == 6:
        r.string = "Cinzel-Title"
font.save(FONTS / "Cinzel-Title.ttf")
print("ok", len(done), "unchanged:", left)
