"""An animal head in place of the human one (step 5.6, ADR 101): MetaHuman's head is hidden from the neck up, and a head made
by make_heads.py stands on the neck. The character itself is not changed."""
import unreal

import body_cut

MARK = f'Neck_{body_cut.VERSION}'
CODE = 'return P.z < Cut || abs(P.x) > Side ? 1.0 : 0.0;'  # keeps the neck, drops the head
BELOW_HEAD_CM = 9.0  # the cut, under the chin
HUMAN_FACE = {'fangs', 'tusks', 'whiskers', 'mandibles', 'beak', 'compound-eyes', 'extra-eyes', 'leaf-hair', 'flame-hair',
              'slit-pupils', 'glowing-eyes', 'fin-ears'}  # made to fit a human face


def kind_for(parts):
    """Which animal: a bull with bull horns, a reptile with scales or a lizard's tail, else a wolf."""
    if 'bull-horns' in parts:
        return 'bull'
    return 'reptile' if {'full-scales', 'partial-scales', 'lizard-tail', 'dragon-tail', 'dragon-horns'} & set(parts) else 'wolf'


def hide_head(actor, face, scale):
    """Hides the human head. Returns the height of the cut (cm, the body's space)."""
    cut = face.get_socket_transform('head', unreal.RelativeTransformSpace.RTS_COMPONENT).translation.z - BELOW_HEAD_CM * scale
    slots = [str(s) for s in face.get_material_slot_names()]
    mats = face.get_materials()
    nothing = mats[slots.index('saliva_shader_shader')]  # MetaHuman's own invisible material
    for i, (slot, mat) in enumerate(zip(slots, mats)):
        if not slot.startswith('head_'):
            face.set_material(i, nothing)
            continue
        mid = face.create_dynamic_material_instance(i, body_cut._cut_parent(mat, lambda base: body_cut._cut_master(base, CODE, MARK), MARK))
        if isinstance(mat, unreal.MaterialInstance):
            mid.copy_material_instance_parameters(mat, False)
        mid.set_scalar_parameter_value(body_cut.CUT, float(cut))
    for c in actor.get_components_by_class(unreal.GroomComponent):  # eyebrows, lashes, hair and beard
        c.set_visibility(False, True)
    return cut
