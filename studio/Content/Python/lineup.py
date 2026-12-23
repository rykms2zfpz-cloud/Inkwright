"""The cast side by side on the stage (M15 item 16, ADR 109), from left to right at their true sizes. Each character is staged
as always, then moved until it stands clear of the one before, wings, tails and spider legs included."""
import unreal

import parts_stage

GAP_CM = 35.0
_line = {'edge': None, 'left': 0.0, 'top': 0.0}


def _tagged(world):
    return {a.get_path_name(): a for a in unreal.GameplayStatics.get_all_actors_with_tag(world, parts_stage.TAG)}


def _span(actor, others):
    """The left and right edge and the top of a character with everything that belongs to it."""
    spans = []
    body = parts_stage._components(actor).get('Body')
    if body is not None and not parts_stage.LAST.get('stand_in'):
        x = [body.get_socket_location(b).x for b in ('hand_l', 'hand_r', 'foot_l', 'foot_r')]
        spans.append((min(x) - 12, max(x) + 12, body.get_socket_location('head').z + 20))
    for a in others:
        at, half = a.get_actor_bounds(False)
        spans.append((at.x - half.x, at.x + half.x, at.z + half.z))
    return min(s[0] for s in spans), max(s[1] for s in spans), max(s[2] for s in spans)


def add(character, first, name, **how):
    """Stages one more character, right of the others. `first` empties the stage. Returns the stage's report."""
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    if first or _line['edge'] is None:
        parts_stage.clear()
        _line.update(edge=None, left=0.0, top=0.0)
    before = _tagged(world)
    edge = _line['edge']
    report = parts_stage.stage(character, how.pop('parts'), clear_first=False, location=unreal.Vector(0 if edge is None else edge + 90, 0, 0), **how)
    actor = parts_stage.LAST['actor']
    own = [a for path, a in _tagged(world).items() if path not in before]
    left, right, top = _span(actor, [a for a in own if a != actor])
    if edge is not None:
        step = edge + GAP_CM - left
        for a in own:
            if a.get_attach_parent_actor() is None:  # the rest hangs on these
                a.set_actor_location(a.get_actor_location() + unreal.Vector(step, 0, 0), False, True)
        left, right = left + step, right + step
    else:
        _line['left'] = left
    _line.update(edge=right, top=max(_line['top'], top))
    _label(name, actor.get_actor_location().x, top + 6)
    _frame()
    return report


def _label(name, x, z):
    """Above the head, in the same plane as the character, so perspective doesn't push it to a neighbour."""
    a = unreal.get_editor_subsystem(unreal.EditorActorSubsystem).spawn_actor_from_class(unreal.TextRenderActor, unreal.Vector(x, 0, z))
    a.tags = [parts_stage.TAG]
    a.set_actor_label(f'Name {name}')
    a.set_actor_rotation(unreal.Rotator(0, 0, 90), False)  # readable from the front
    text = a.text_render
    text.set_text(name)
    text.set_world_size(13)
    text.set_horizontal_alignment(unreal.HorizTextAligment.EHTA_CENTER)


def _frame():
    """The camera in front of the line, far enough back to see everyone."""
    wide, high = _line['edge'] - _line['left'], _line['top']
    far = max(wide / 2, high * 0.9) * 1.15 + 60
    unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(
        unreal.Vector((_line['edge'] + _line['left']) / 2, far, high * 0.5), unreal.Rotator(0, 0, -90))
