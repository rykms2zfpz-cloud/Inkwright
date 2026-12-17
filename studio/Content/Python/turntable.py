"""Turntable video and front/side/back stills with Movie Render Queue.
A level sequence rotates a pedestal actor that holds the character 360 degrees; MRQ renders PNG frames that
Inkwright encodes to MP4 (H.264). Stills are single-frame renders from three cameras.
Spike: build the studio level once by hand (/Game/Inkwright/Maps/Turntable with grey backdrop, three-point light,
cameras CamFront, CamSide, CamBack, actor Pedestal) and keep it in the project; these functions only drive it."""
import os

import unreal

MAP = '/Game/Inkwright/Maps/Turntable'
SEQUENCE = '/Game/Inkwright/Sequences/Turntable'


def _queue_job(sequence, output_dir, file_stem, frame_range=None):
    subsystem = unreal.get_editor_subsystem(unreal.MoviePipelineQueueSubsystem)
    queue = subsystem.get_queue()
    queue.delete_all_jobs()
    job = queue.allocate_new_job(unreal.MoviePipelineExecutorJob)
    job.map = unreal.SoftObjectPath(MAP)
    job.sequence = unreal.SoftObjectPath(sequence)
    config = job.get_configuration()
    out = config.find_or_add_setting_by_class(unreal.MoviePipelineOutputSetting)
    out.output_directory = unreal.DirectoryPath(output_dir)
    out.file_name_format = f'{file_stem}.{{frame_number}}'
    out.output_resolution = unreal.IntPoint(2048, 2048)
    config.find_or_add_setting_by_class(unreal.MoviePipelineImageSequenceOutput_PNG)
    config.find_or_add_setting_by_class(unreal.MoviePipelineDeferredPassBase)
    if frame_range:
        out.use_custom_playback_range = True
        out.custom_start_frame, out.custom_end_frame = frame_range
    executor = unreal.MoviePipelinePIEExecutor()
    subsystem.render_queue_with_executor_instance(executor)
    return output_dir


def render(character, req):
    """Renders the turntable frames into <folder>/turntable/. Inkwright encodes them and deletes the frames."""
    folder = os.path.join(req['folder'], 'turntable')
    os.makedirs(folder, exist_ok=True)
    return _queue_job(SEQUENCE, folder, 'frame')


def stills(character, folder, name):
    """Front, side and back views. Camera cuts in the sequence: frame 0 front, 1 side, 2 back (set up in the spike)."""
    files = []
    for i, view in enumerate(['front', 'side', 'back']):
        _queue_job(SEQUENCE + '_Stills', folder, f'{name}-{view}', (i, i + 1))
        files.append(os.path.join(folder, f'{name}-{view}.{i:04d}.png'))
    return files
