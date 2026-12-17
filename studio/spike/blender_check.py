"""Spike day 4: open each export in Blender (background) and report armature, bones, meshes, vertex groups, shape
keys. Run: blender -b --factory-startup --python blender_check.py -- <out.json> <files...>"""
import json
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1:]
out, files = argv[0], argv[1:]
report = []
for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    r = {'file': f}
    try:
        if f.lower().endswith('.fbx'):
            bpy.ops.import_scene.fbx(filepath=f)
        else:
            bpy.ops.import_scene.gltf(filepath=f)
        arms = [o for o in bpy.data.objects if o.type == 'ARMATURE']
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
        r['armatures'] = [{'name': a.name, 'bones': len(a.data.bones)} for a in arms]
        r['meshes'] = [{'name': m.name, 'verts': len(m.data.vertices), 'vertexGroups': len(m.vertex_groups),
                        'shapeKeys': len(m.data.shape_keys.key_blocks) if m.data.shape_keys else 0,
                        'parent': m.parent.name if m.parent else None,
                        'heightM': round(max(v.co.z for v in m.data.vertices) * m.matrix_world.to_scale().z, 3)
                        if m.data.vertices else 0}
                       for m in meshes]
        r['ok'] = bool(arms) and bool(meshes)
    except Exception as e:  # report and go on with the next file
        r['error'] = str(e)
        r['ok'] = False
    report.append(r)
with open(out, 'w', encoding='utf-8') as fh:
    json.dump(report, fh, indent=1)
