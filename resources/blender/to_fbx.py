"""A character's .glb as .fbx with its pictures inside (ADR 123). blender -b -P to_fbx.py -- <in.glb> <out.fbx>"""
import sys

import bpy

source, target = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source, disable_bone_shape=True)
# one skeleton inside another is more than an .fbx can hold: each stands for itself, in the same place
bpy.context.view_layer.update()
for o in [o for o in bpy.data.objects if o.type == 'ARMATURE' and o.parent]:
    at = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = at
bpy.ops.file.pack_all()
bpy.ops.export_scene.fbx(filepath=target, path_mode='COPY', embed_textures=True, add_leaf_bones=False, bake_anim=False, object_types={'ARMATURE', 'MESH', 'EMPTY'})
