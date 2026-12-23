"""Life for the character on the stage (M15 item 16, ADR 108): breathing and blinking, walking, or a mood, played on body
and face. The loops are MetaHuman's own, installed with the plugin; nothing is copied. They start after the parts are in
place, so horns, tails, bones and channels move along with the bones they hang on."""
import unreal

PLUGIN = '/MetaHumanCharacter'
TAG = 'InkwrightMood_'
ROOT = f'{PLUGIN}/Optional/Animation'
LOOPS = f'{ROOT}/TemplateAnimations/Expression_Loops'
STILL = (f'{ROOT}/TemplateAnimations/Technical_Loops/Idle/mhc_mh001_fmn_b_idle', f'{ROOT}/TemplateAnimations/Technical_Loops/Idle/mhc_mh001_fmn_f_idle')


def _mood(folder, body, face):
    return f'{LOOPS}/{folder}/{body}', f'{LOOPS}/{folder}/{face}'


# id -> (body, face) loops, for women and for men
MOODS = {
    'breathing': (STILL, STILL),
    'walking': ((f'{ROOT}/UEFNAnimPreset/Locomotion/AS_MH_Neutral_Walk_Loop_F', STILL[1]),) * 2,
    'happy': (_mood('HappyA', 'mhc_mh002_fmn_b_facialloop_happy_f_s001', 'mhc_mh002_fmn_f_facialloop_happy_f_s001'),
              _mood('HappyB', 'mhc_mh002_fmn_b_facialloop_happy_m_s001', 'ue_mh002_fmn_f_facialloop_happy_m_s001')),
    'angry': (_mood('AngerA', 'mhc_mh002_fmn_b_facialloop_angry_f_s001', 'mhc_mh002_fmn_f_facialloop_angry_f_s001'),
              _mood('AngerB', 'mhc_mh002_fmn_b_facialloop_angry_m_s001', 'mhc_mh002_fmn_f_facialloop_angry_m_s001')),
    'sad': (_mood('SadA', 'mhc_mh002_fmn_b_facialloop_sad_f_s001', 'mhc_mh002_fmn_f_facialloop_sad_f_s001'),
            _mood('SadB', 'mhc_mh002_fmn_b_facialloop_sad_m_s001', 'mhc_mh002_fmn_f_facialloop_sad_m_s001')),
    'afraid': (_mood('FearA', 'mhc_mh002_fmn_b_facialloop_fear_f_s001', 'mhc_mh002_fmn_f_facialloop_fear_f_s001'),
               _mood('FearB', 'mhc_mh002_fmn_b_facialloop_fear_m_s001', 'mhc_mh002_fmn_f_facialloop_fear_m_s001')),
    'surprised': (_mood('SurpriseB', 'mhc_mh002_fmn_b_facialloop_surprise_m_s002', 'mhc_mh002_fmn_f_facialloop_surprise_m_s001'),) * 2,
}


def stop(world, tag=TAG):
    """Takes away the hidden players: all, or the one of a character (its own tag)."""
    # by tag: the editor's list of level actors leaves out temporary ones
    for a in unreal.GameplayStatics.get_all_actors_with_tag(world, tag):
        a.destroy_actor()


def play(actor, comps, mood, sex=None):
    """Plays a mood on the character. Returns its id, or None for the still pose. Raises when the loops are missing.

    As MetaHuman's own editor does it: a hidden template body plays the loop, and the retargeter fits the pose to this
    character's size. Played directly, the loops tear head and body apart, as they carry the template's bone lengths."""
    own = f'{TAG}{actor.get_name()}'
    stop(actor.get_world(), own)
    if not mood or mood not in MOODS:
        return None
    paths = MOODS[mood][1 if sex == 'male' else 0]
    loops = [unreal.load_asset(p) if unreal.EditorAssetLibrary.does_asset_exist(p) else None for p in paths]
    retarget = actor.get_component_by_class(unreal.RetargetComponent)
    if None in loops:
        raise RuntimeError("MetaHuman's animations are not installed (the optional content of the MetaHuman Creator plugin)")
    if retarget is None or comps.get('Body') is None:
        raise RuntimeError('this body cannot be moved')
    player = unreal.get_editor_subsystem(unreal.EditorActorSubsystem).spawn_actor_from_class(
        unreal.SkeletalMeshActor, actor.get_actor_location(), actor.get_actor_rotation(), transient=True)
    player.tags = [TAG, own]
    src = player.skeletal_mesh_component
    src.set_skeletal_mesh_asset(unreal.load_asset(f'{PLUGIN}/Body/IdentityTemplate/SKM_Body'))
    src.set_visibility(False)
    for comp in (src, comps['Body'], comps.get('Face')):
        if comp is not None:
            comp.set_update_animation_in_editor(True)
            comp.set_editor_property('visibility_based_anim_tick_option', unreal.VisibilityBasedAnimTickOption.ALWAYS_TICK_POSE_AND_REFRESH_BONES)
    src.set_animation_mode(unreal.AnimationMode.ANIMATION_BLUEPRINT)
    src.set_anim_class(unreal.load_class(None, f'{PLUGIN}/Animation/ABP_AnimationPreview.ABP_AnimationPreview_C'))
    inst = src.get_anim_instance()
    inst.set_editor_property('primary_animation', loops[0])
    inst.set_editor_property('secondary_animation', loops[1])
    inst.set_editor_property('is_animation_playing', True)
    inst.set_editor_property('is_paused', False)
    retarget.set_source_performer_mesh(src)
    retarget.set_force_meshes_follow_leader(False)
    retarget.set_retarget_asset(unreal.load_asset(f'{PLUGIN}/Animation/Retargeting/RTG_MH_IKRig'))
    retarget.set_controlled_mesh(comps['Body'])
    # MetaHuman wires head to body only for a character with a face rig (made by Epic's service, needs a sign-in).
    # Without one the head follows all the same; only the features stay still.
    face = comps.get('Face')
    if face is not None:
        face.set_animation_mode(unreal.AnimationMode.ANIMATION_BLUEPRINT)
        face.set_anim_class(unreal.load_class(None, f'{PLUGIN}/Face/ABP_Face.ABP_Face_C'))
    return mood
