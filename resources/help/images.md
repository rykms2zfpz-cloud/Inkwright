# Images

Portraits of your cast, painted by **ComfyUI** on this PC. Nothing is sent to the internet.

## Getting ComfyUI ready
- Inkwright looks for ComfyUI by itself (ComfyUI Desktop, a portable folder, or a folder like `D:\AI\ComfyUI`). If it
  doesn't find it, pick the folder in **Settings › Images**.
- If ComfyUI is installed but not running, click **Start ComfyUI**. Inkwright starts it hidden, only for this PC,
  and stops it when you quit.
- A warning appears if your ComfyUI listens on your network: ComfyUI has no password, so start it with
  `--listen 127.0.0.1`.

## Style
Pick **Painterly fantasy**, **Anime / light novel** or **Realistic** for this novel. Inkwright picks the best
installed image model for it and shows its license. If you sell your book, models with a non-commercial license are
not used. "Check before publishing" means: read the model's license page before you put the picture in a book or post.

## Portraits
Each character in the Story Bible gets a **Paint portrait** button. The picture is built from their **age** and
**look**, never from your chapters and never with their name. Add extra details (a coat, a lantern) in the box next
to the button.

Inkwright only paints:
- **adults**: the age must be a plain number of 18 or more;
- **safe-for-work** pictures: no nude or sexual wording;
- **made-up people**: no "looks like" a real person.

If a character can't be painted, the reason is shown next to their name.

## The graphics card
One big job at a time: before a picture is painted, your local writer model is unloaded from the graphics card, and
ComfyUI is emptied afterwards, so writing and painting never fight over memory.

## Gallery
Every picture is saved in the novel's `Art` folder (`Art/Characters/<name>/`), with a `.json` note beside it: the
prompt, seed, model and license, so it can be made again and you know it is AI-made. **Use as reference** makes a
portrait the character's reference picture (`ref.png`) and links it from their Codex entry.
