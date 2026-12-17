"""Spike day 6: simple stand-in part meshes made in Blender (background): a curved horn and a pointed elf-ear tip.
Units: metres, +Z up, origin at the attachment point. Run:
blender -b --factory-startup --python make_parts.py -- <out_dir>"""
import math
import os
import sys

import bpy

out = sys.argv[sys.argv.index('--') + 1]
os.makedirs(out, exist_ok=True)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def export(name):
    bpy.ops.export_scene.fbx(filepath=os.path.join(out, name + '.fbx'), use_selection=False,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                             mesh_smooth_type='FACE')


# horn: a cone bent backwards, 14 cm long, 3 cm base radius
clear()
bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.03, radius2=0.002, depth=0.14, location=(0, 0, 0.07))
horn = bpy.context.active_object
horn.name = 'SM_Part_Horn'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.subdivide(number_cuts=6)
bpy.ops.object.mode_set(mode='OBJECT')
for v in horn.data.vertices:  # bend back (-X) with height
    t = v.co.z / 0.14
    v.co.x -= 0.05 * t * t
bpy.ops.object.shade_smooth()
export('SM_Part_Horn')

# elf ear tip: a flattened, pointed leaf shape, 6 cm tall, pointing up and back
clear()
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.02, location=(0, 0, 0))
ear = bpy.context.active_object
ear.name = 'SM_Part_ElfEarTip'
for v in ear.data.vertices:
    v.co.y *= 0.25           # flat
    if v.co.z > 0:           # stretch the top into a point
        v.co.z *= 3.0
        v.co.x -= 0.6 * v.co.z * v.co.z / 0.06
bpy.ops.object.shade_smooth()
export('SM_Part_ElfEarTip')
print('parts written to', out)
