# ADR 118: A turntable video from Studio

- Date: 2026-12-23
- Status: accepted (step 6.3 of `docs/PLAN-OPEN-NOTES.md`, M18 item 28)

## Problem
Readers like to see a character from all sides. Unreal's own movie export needs plugins and settings in the author's project, and Inkwright does not ship ffmpeg.

## Decision
1. **Studio takes 144 pictures** once around (`photos.py`, the same light and wall as ADR 111). The camera turns, with light and wall fixed to it, so the character looks the same as in the
   still pictures. A movement goes slower while the pictures are taken, so it has its normal speed in the video.
2. **The window makes the video** with the browser's own encoder (WebCodecs) and Mediabunny, which writes the MP4 file. Every picture gets its exact time, so a hidden window or a slow PC
   makes no difference. H.264, because it plays everywhere; VP9 or AV1 where that is missing.
3. **The same rules as pictures**: one character, 18 or older, checked by the app and by the bridge; saved by the app (`Art/Clips`), no AI picture for KDP.
4. The pictures wait in the profile until the video is saved. What is left from a crash is cleared before the next job; files we didn't make stay.

## New package
`mediabunny` (MPL-2.0, exact version): the maintained successor of `mp4-muxer`. It is bundled into the window and loaded only when a video is made.

## Checked with the real program
Unreal 5.9, a walking character with wings: 47 seconds for the pictures, 4 seconds for the video (1080 × 1440, six seconds, 3 MB, H.264 High). Found this way: the wall was still Unreal's
grey pattern in the first picture, because its shader was not ready.
