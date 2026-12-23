"""How wide and deep a character's body is at a height (step 5.6, ADR 099), so lower bodies and goat legs are made to fit
the hips and thighs they grow from, whatever the character's build. Read from the body mesh at rest (cm, the body's space:
+X its left, +Y its front)."""
import unreal

BAND_CM = 1.2  # how much more is looked at when a slice has too few points


SQUARE = 2.8  # the shape of the models' waist ring: 2 is an ellipse, more is squarer (make_parts.HIP_SQUARE)


def points(body):
    """All points of the body mesh at rest."""
    got = unreal.GeometryScript_AssetUtils.copy_mesh_from_skeletal_mesh(
        body.get_skinned_asset(), unreal.DynamicMesh(), unreal.GeometryScriptCopyMeshFromAssetOptions(),
        unreal.GeometryScriptMeshReadLOD(lod_type=unreal.GeometryScriptLODType.RENDER_DATA, lod_index=0))
    mesh = got[0] if isinstance(got, tuple) else got
    listed = mesh.get_all_vertex_positions(True)
    vectors = next(x for x in (listed if isinstance(listed, tuple) else (listed,)) if isinstance(x, unreal.GeometryScriptVectorList))
    return [(p.x, p.y, p.z) for p in unreal.GeometryScript_List.convert_vector_list_to_array(vectors)]


def ring(pts, low, high, x_min, x_max):
    """The body between two heights and two sides: {'x', 'y': its middle, 'w', 'd': half the width and depth
    of the smallest waist ring that goes round it}, or None."""
    for band in (0.0, BAND_CM, BAND_CM * 3):
        at = [p for p in pts if low - band <= p[2] <= high + band and x_min <= p[0] <= x_max]
        if len(at) >= 12:
            xs, ys = [p[0] for p in at], [p[1] for p in at]
            x, y, w, d = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2
            round_it = max((abs((p[0] - x) / w) ** SQUARE + abs((p[1] - y) / d) ** SQUARE) ** (1 / SQUARE) for p in at)
            return {'x': x, 'y': y, 'w': w * round_it, 'd': d * round_it}
    return None
