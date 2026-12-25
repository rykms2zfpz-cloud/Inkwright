# Images

Portraits of your cast, painted by **ComfyUI** on this PC. Nothing is sent to the internet.

## Getting ComfyUI ready
- Inkwright looks for ComfyUI by itself (ComfyUI Desktop, a portable folder, or a folder like `D:\AI\ComfyUI`). If it
  doesn't find it, pick the folder in **Settings › Images**.
- If ComfyUI is installed but not running, click **Start ComfyUI**. Inkwright starts it hidden, only for this PC,
  and stops it when you quit.
- A warning appears if your ComfyUI listens on your network: ComfyUI has no password, so start it with
  `--listen 127.0.0.1`.
- **Add-ons:** some models need a ComfyUI add-on (a "custom node"). An add-on is a program that runs on your PC, so Inkwright
  never installs one. The model list says **Needs an add-on**, with a link to it. If you trust it, add it in ComfyUI under
  **Manager**, then restart ComfyUI. The other models work without it.

## Style
Pick **Painterly fantasy**, **Anime / light novel** or **Realistic** for this novel. Inkwright picks the best
installed image model for it and shows its license. If you sell your book, models with a non-commercial license are
not used. "Check before publishing" means: read the model's license page before you put the picture in a book or post.

## Image bake-off
Not sure which model paints your style best? Compare them yourself, like the voice bake-off for writer models.

1. Start ComfyUI, pick the style, then tick 2 to 4 installed models under **Image bake-off**.
2. Pick a picture (a character, a landscape, a busy place, a creature) or describe your own. No names, adults only.
3. Click **Start the image bake-off**. Each model paints the same picture twice with the same seeds. This takes a few
   minutes; the test pictures stay in Inkwright's own folder, not in your novel.
4. You see two pictures at a time, A and B, without the model names. Click the better one (keys A, B, T for a tie).
5. At the end you see each model's wins, its rating over all your bake-offs (Elo), **Seconds per picture** and its
   license. **Use … first for this style** makes the winner the model Inkwright uses for that style; the list shows
   it as **goes first**. A model that isn't installed any more, or doesn't fit the style, is skipped.

## Portraits
Each character in the Story Bible gets a **Paint portrait** button. The picture is built from their **age** and
**look**, never from your chapters and never with their name. Add extra details (a coat, a lantern) in the box next
to the button.

Inkwright only paints:
- **adults**: the age must be a plain number of 18 or more;
- **safe-for-work** pictures: no nude or sexual wording;
- **made-up people**: no "looks like" a real person.

If a character can't be painted, the reason is shown next to their name.

## Story moments
Events from your Roadmap can become pictures. People are described by their age and look, never named, and chapters
marked explicit are left out. You can mark such a moment while you write: **Write › Notes › Story moment**.

**Reference pictures.** In the Gallery, **Use as reference** makes a portrait the face of that character. When a
moment has characters with a reference picture and **FLUX.2 [klein] 4B** is installed (about 8 GB, Apache-2.0, in
**Models for this style**), Inkwright gives it up to three reference pictures, so the people look the same in every
scene. The picture note lists which references were used. Without that model the people are described only.

## Painting a picture from Studio
A picture that Inkwright took in Studio (Cast › **Pictures…**) has a button **Paint it…** in the Gallery. Say what the character wears, or leave it empty, and
Inkwright paints the same person in the same pose in this novel's style: with horns, wings or scales, and dressed. It needs **FLUX.2 [klein] 4B**.
The same rules as for portraits apply, and a painted version counts as an AI picture for Amazon KDP.

Epic allows AI to use MetaHuman pictures since its licence of October 2026. Accept the new terms in the Epic Games Launcher first.

## The graphics card
One big job at a time: before a picture is painted, your local writer model is unloaded from the graphics card, and
ComfyUI is emptied afterwards, so writing and painting never fight over memory.

## Clips
**Clips** makes a few seconds of movement from one of your pictures, on this PC, with Wan 2.2 (image to video).

- Pick a portrait, story moment or cover from the list, describe **what moves** ("she turns toward the sea, the camera slowly pushes in") and choose 3, 5 or 8 seconds.
- **Make the clip now**, or **Add to the queue** and later click **Make queued clips**. With **Then make the queued clips** in Write › Draft overnight, the queue runs after the night's chapters, and pauses while the graphics card is too hot.
- A 5-second clip takes a few minutes on a 12 GB card.
- Only pictures Inkwright painted can move (they passed the safety checks), never a picture from a chapter marked explicit. Names are left out of the prompt, and the same safety rules apply as for pictures: adults only, safe for work, never a real person.
- Clips are saved in `Art/Clips/` as MP4, each with a `.json` note (picture, movement, seed, models, license: Wan 2.2 is Apache 2.0).
- ComfyUI needs the Wan 2.2 image-to-video files: the high-noise and low-noise models, the two lightx2v 4-step LoRAs, the UMT5-XXL text encoder and the Wan 2.1 VAE. If any are missing, the Clips section lists them.

## 3D models
**3D models** makes a thing or a creature from your story as a 3D model with colours, on this PC, with TRELLIS.2.

- Describe one thing ("a curved ram horn, dark brown, with deep ridges") and press **Make a 3D model**. Inkwright paints it first and then builds the model from that picture. This takes one to two minutes on a 12 GB card.
- You can also start from a portrait, or use a painted thing again: pick it under **Or from a picture** and press **Make it 3D**.
- **Look at it** shows the model right there: drag to turn it, scroll to zoom. **Show in folder** opens `Art/3D/`, where it is saved as a `.glb` with a note (picture, seed, license).
- The file opens in Blender and other 3D programs, and is a start for 3D printing. To use it in Studio, add it under **Cast › 3D models…** and choose "Made from a picture by an AI model" as its source. As **a whole body for a race** with **No bones** it works as it is: Studio stands it on the floor, as tall as the character. A single body part (a horn, a tail) needs work in Blender first: the right size, and its zero point where it touches the body. Otherwise it is far too big. A model has no skeleton, so it can't move by itself.
- **Less detail** takes half the time and is better for fur and other bushy things. If a model is too much for your graphics card, Inkwright tries again with less detail by itself.
- If the model is wrong, the picture was: unusual things like six legs often come out as usual ones, and a pair of horns often comes with the whole animal (ask for a single horn). Say it in other words and try again.
- The rules for pictures hold here too: adults only, dressed, never a real person. Only pictures Inkwright painted can become models.
- The first time, press **Download**: TRELLIS.2 is free (MIT license) and needs about 9 GB. ComfyUI must be version 0.34 or newer.
- For your characters, **Cast › 3D file…** is better: that file has a skeleton and matches the sheet.

## Gallery
Every picture is saved in the novel's `Art` folder (`Art/Characters/<name>/`), with a `.json` note beside it: the
prompt, seed, model and license, so it can be made again and you know it is AI-made. **Use as reference** makes a
portrait the character's reference picture (`ref.png`) and links it from their Codex entry.
