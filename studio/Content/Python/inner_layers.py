"""The inside of a character (M15 item 16, ADR 106): mana channels that glow through the skin.

Inkwright sends points on a unit body (x across, y up from the feet, z to the front) and lines between them. Here they
are placed on this character's own bones: a line to a hand runs down the arm, one to a sole down the leg. The light is
drawn over everything in front of it, and the body gets a dark veil so that it shows. The veil lies over the skin and
the base clothing alike: nothing is taken off or made see-through."""
import unreal

FOLDER = '/Game/Inkwright/Parts'
LINE, VEIL = 'M_InnerLine_v2', 'M_InnerVeil_v1'  # bump when the look changes
SIZE = {'core': 3.4, 'reservoir': 3.0, 'gate': 2.2, 'junction': 1.7, 'outlet': 2.0, 'anchor': 1.9}  # radius, cm
WIDEST_CM = 1.3  # radius of a channel of width 1
STEP_CM = 5.0
# D: cm from the start of the channel, T: seconds. Bright pulses run outward along the channel.
PULSE = 'return 0.55 + 2.2 * pow(0.5 + 0.5 * sin(D * 0.16 - T * 2.6), 6.0);'
_eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def _new(name):
    mat = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    mat.set_editor_property('blend_mode', unreal.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    return mat


def _own(mat, name, index, y):
    """A number set on each piece (custom primitive data)."""
    n = unreal.MaterialEditingLibrary.create_material_expression(mat, unreal.MaterialExpressionScalarParameter, -1100, y)
    n.set_editor_property('parameter_name', name)
    n.set_editor_property('use_custom_primitive_data', True)
    n.set_editor_property('primitive_data_index', index)
    return n


def _line_master():
    path = f'{FOLDER}/{LINE}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = _new(LINE)
    mat.set_editor_property('disable_depth_test', True)  # seen through the body
    colour = mel.create_material_expression(mat, unreal.MaterialExpressionVectorParameter, -600, -200)
    colour.set_editor_property('parameter_name', 'Color')
    place = mel.create_material_expression(mat, unreal.MaterialExpressionLocalPosition, -1300, 200)
    up = mel.create_material_expression(mat, unreal.MaterialExpressionComponentMask, -1100, 200)
    for ch, on in zip('rgba', (False, False, True, False)):
        up.set_editor_property(ch, on)
    mel.connect_material_expressions(place, '', up, '')
    node = mel.create_material_expression(mat, unreal.MaterialExpressionCustom, -600, 0)
    node.set_editor_property('code', 'float D = S + (Z / 100.0 + 0.5) * L; ' + PULSE)
    node.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT1)
    inputs = []
    for name in 'SLZT':
        ci = unreal.CustomInput()
        ci.set_editor_property('input_name', name)
        inputs.append(ci)
    node.set_editor_property('inputs', inputs)
    mel.connect_material_expressions(_own(mat, 'Start', 0, 0), '', node, 'S')
    mel.connect_material_expressions(_own(mat, 'Length', 1, 100), '', node, 'L')
    mel.connect_material_expressions(up, '', node, 'Z')
    mel.connect_material_expressions(mel.create_material_expression(mat, unreal.MaterialExpressionTime, -1100, 300), '', node, 'T')
    lit = mel.create_material_expression(mat, unreal.MaterialExpressionMultiply, -300, 0)
    mel.connect_material_expressions(colour, '', lit, 'A')
    mel.connect_material_expressions(node, '', lit, 'B')
    mel.connect_material_property(lit, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    see = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -300, 200)
    see.set_editor_property('r', 0.9)
    mel.connect_material_property(see, '', unreal.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def _line_material(hexcol):
    h = hexcol.lstrip('#').lower()
    path = f'{FOLDER}/MI_{LINE[2:]}_{h}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mi = unreal.AssetToolsHelpers.get_asset_tools().create_asset(path.rsplit('/', 1)[1], FOLDER, unreal.MaterialInstanceConstant,
                                                                  unreal.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(mi, _line_master())
    rgb = [(int(h[i:i + 2], 16) / 255.0) ** 2.2 * 0.8 for i in (0, 2, 4)]
    mel.set_material_instance_vector_parameter_value(mi, 'Color', unreal.LinearColor(*rgb, 1.0))
    mel.update_material_instance(mi)
    unreal.EditorAssetLibrary.save_loaded_asset(mi)
    return mi


def _veil():
    path = f'{FOLDER}/{VEIL}'
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        return unreal.load_asset(path)
    mel = unreal.MaterialEditingLibrary
    mat = _new(VEIL)
    edge = mel.create_material_expression(mat, unreal.MaterialExpressionFresnel, -600, 0)
    edge.set_editor_property('exponent', 3.0)
    edge.set_editor_property('base_reflect_fraction', 0.02)
    dark, rim = (mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -600, y) for y in (150, 300))
    dark.set_editor_property('constant', unreal.LinearColor(0.004, 0.007, 0.016, 1.0))
    rim.set_editor_property('constant', unreal.LinearColor(0.05, 0.12, 0.26, 1.0))
    mix = mel.create_material_expression(mat, unreal.MaterialExpressionLinearInterpolate, -300, 100)
    mel.connect_material_expressions(dark, '', mix, 'A')
    mel.connect_material_expressions(rim, '', mix, 'B')
    mel.connect_material_expressions(edge, '', mix, 'Alpha')
    mel.connect_material_property(mix, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    thick = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -300, 300)
    thick.set_editor_property('r', 0.8)
    mel.connect_material_property(thick, '', unreal.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    unreal.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


class Frame:
    """This character's body in its own space (cm): facing +Y, `tall` from the floor to the crown."""

    def __init__(self, body, tall):
        self.body, self.tall = body, tall
        self.left = 1.0 if self.at('hand_l').x > 0 else -1.0
        self.spine = [(self.at(b).z, self.at(b).y, b) for b in
                      ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'spine_04', 'spine_05', 'neck_01', 'neck_02', 'head')
                      if body.get_bone_index(b) >= 0]

    def at(self, bone):
        return self.body.get_socket_transform(bone, unreal.RelativeTransformSpace.RTS_COMPONENT).translation

    def world(self, p):
        return self.body.get_world_transform().transform_location(p)

    def node(self, n):
        """(place, bone it moves with, the limb it is on or '')."""
        region, side = n['region'], '_l' if n['region'].startswith('left') else '_r'
        if region.endswith('-hand'):
            wrist, finger = self.at('hand' + side), self.at('middle_01' + side)
            return (wrist + (finger - wrist) * 0.6 if n['y'] < 0.51 else wrist), 'hand' + side, 'arm' + side
        if region.endswith('-arm'):
            if n['y'] >= 0.75:
                return self.at('upperarm' + side), 'upperarm' + side, 'arm' + side
            up = n['y'] >= 0.65
            a, b = ('upperarm', 'lowerarm') if up else ('lowerarm', 'hand')
            return (self.at(a + side) + self.at(b + side)) * 0.5, a + side, 'arm' + side
        if region.endswith('-foot'):
            heel, ball = self.at('foot' + side), self.at('ball' + side)
            return unreal.Vector((heel.x + ball.x) / 2, (heel.y + ball.y) / 2, 2.0), 'foot' + side, 'leg' + side
        if region.endswith('-leg'):
            return self.at('calf' + side), 'calf' + side, 'leg' + side
        z = n['y'] * self.tall
        near = min(self.spine, key=lambda s: abs(s[0] - z))
        below = [s for s in self.spine if s[0] <= z] or self.spine[:1]
        return unreal.Vector(-n['x'] * self.tall * self.left, near[1] + n['z'] * self.tall, z), below[-1][2], ''

    def way(self, a, b):
        """The points a channel runs through, each with the bone it moves with."""
        (pa, ba, la), (pb, bb, lb) = a, b
        if la and not lb:
            return self.way(b, a)[::-1]
        mid = []
        if lb and la != lb:
            side = lb[-2:]
            joints = ['upperarm', 'lowerarm', 'hand'] if lb[:3] == 'arm' else ['thigh', 'calf', 'foot']
            last = {'upperarm': 1, 'lowerarm': 2, 'hand': 3, 'calf': 1, 'foot': 3}[bb[:-2]]
            mid = [(self.at(j + side), j + side) for j in joints[:last] if (self.at(j + side) - pb).length() > 1]
        elif lb and bb != ba and lb[:3] == 'arm' and ba.startswith('upperarm') and bb.startswith('hand'):
            mid = [(self.at(j + lb[-2:]), j + lb[-2:]) for j in ('lowerarm', 'hand') if (self.at(j + lb[-2:]) - pb).length() > 1]
        return [(pa, ba), *mid, (pb, bb)]


def smooth(points, step=STEP_CM):
    """A soft curve through (place, bone) points: Catmull-Rom, cut into pieces of about `step` cm."""
    out = []
    for i in range(len(points) - 1):
        p1, p2 = points[i][0], points[i + 1][0]
        p0 = points[i - 1][0] if i else p1
        p3 = points[i + 2][0] if i + 2 < len(points) else p2
        n = max(1, round((p2 - p1).length() / step))
        for s in range(n):
            t = s / n
            p = (p1 * 2.0 + (p2 - p0) * t + (p0 * 2.0 - p1 * 5.0 + p2 * 4.0 - p3) * t * t + (p1 * 3.0 - p0 - p2 * 3.0 + p3) * t * t * t) * 0.5
            out.append((p, points[i][1]))
    return out + [points[-1]]


def _piece(shape, mat, label, tag, body, bone, at, rot, scale, data):
    a = _eas.spawn_actor_from_class(unreal.StaticMeshActor, at, rot)
    a.tags = [tag]
    a.set_actor_label(label)
    a.set_folder_path('Inkwright inside')
    comp = a.static_mesh_component
    comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    comp.set_static_mesh(unreal.load_asset(f'/Engine/BasicShapes/{shape}'))
    comp.set_material(0, mat)
    comp.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
    comp.set_cast_shadow(False)
    for i, v in enumerate(data):
        comp.set_custom_primitive_data_float(i, v)
    a.set_actor_scale3d(scale)
    a.root_component.attach_to_component(body, bone, unreal.AttachmentRule.KEEP_WORLD, unreal.AttachmentRule.KEEP_WORLD,
                                         unreal.AttachmentRule.KEEP_WORLD, False)
    return a


def _grown(tag, word):
    """The middle of the character's own tail or wing model on the stage (world), or None."""
    for a in _eas.get_all_level_actors():
        if tag in [str(t) for t in a.tags] and word in a.get_actor_label() and not a.get_actor_label().startswith('inside '):
            return a.get_actor_bounds(False)[0]
    return None


def draw_channels(comps, what, tall, tag, legs=True):
    """Draws the channels `what` (inside.cjs) into the character. `legs` False: its legs are another creature's, so
    lines to the feet are left out. Returns how many channels it drew."""
    body = comps['Body']
    frame = Frame(body, tall)
    mat = _line_material(what['colour'])
    nodes = {n['id']: frame.node(n) for n in what['nodes'] if legs or not n['region'].endswith(('-foot', '-leg'))}
    for n in what['nodes']:
        if n['region'] in ('tail', 'wings') and n['id'] in nodes:  # on the real tail, wherever it points
            there = _grown(tag, n['region'].rstrip('s'))
            if there is not None:
                there = body.get_world_transform().inverse_transform_location(there)
                nodes[n['id']] = (there, *nodes[n['id']][1:])
        if n['id'] in nodes:
            p, bone, _ = nodes[n['id']]
            k = SIZE.get(n['role'], 1.8) * tall / 172.0 / 50.0  # the engine's ball is 100 cm wide
            _piece('Sphere', mat, f"inside {n['id']}", tag, body, bone, frame.world(p), unreal.Rotator(), unreal.Vector(k, k, k), (0.0, 0.0))
    drawn = 0
    for c in what['channels']:
        if c['from'] not in nodes or c['to'] not in nodes:
            continue
        pts = smooth(frame.way(nodes[c['from']], nodes[c['to']]))
        r = max(0.25, c['width'] * WIDEST_CM) * tall / 172.0 / 50.0
        start = 0.0
        for (p, bone), (q, _) in zip(pts, pts[1:]):
            a, b = frame.world(p), frame.world(q)
            length = (b - a).length()
            if length < 0.05:
                continue
            _piece('Cylinder', mat, f"inside {c['from']} {c['to']}", tag, body, bone, (a + b) * 0.5,
                   unreal.MathLibrary.make_rot_from_z(b - a), unreal.Vector(r, r, length * 1.04 / 100.0), (start, length))
            start += length
        drawn += 1
    return drawn


def veil(comps):
    """The dark veil over skin and base clothing (in place of scales or an aura while the inside is shown)."""
    for name in ('Body', 'Face'):
        if comps.get(name) is not None:
            comps[name].set_overlay_material(_veil())
