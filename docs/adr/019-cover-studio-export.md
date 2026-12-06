# ADR 019: Cover studio, text-free art and measured exports

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 6.1–6.3 and 6.6 (M9). Image models write text badly, so the art must have none; the type must be
legible at Amazon's thumbnail size; the exported files must have exactly KDP's sizes (ADR 018). Checked live on this
PC with ComfyUI 0.44.0, Z-Image Turbo (GGUF) and 4x-UltraSharp.

## Decision
- **Art:** `art.renderCover` paints a tall picture (about 1 : 1.6, the model's pixel count, steps of 64) into
  `Art/Covers/<book>/` with a sidecar. The prompt asks for no text, letters or logo and a calm third where the title
  goes; the negative prompt adds letters, words, typography. Story Bible people named in the idea are described
  (age, look), never named; only numeric adults; the image safety words refuse as for portraits.
- **Upscale:** if ComfyUI has an ESRGAN-type upscale model (`UpscaleModelLoader`), the painted picture is saved first
  and then upscaled 4× in a **second** ComfyUI job, after `/free` emptied the card. Putting the upscale into the same
  workflow froze ComfyUI in 2 of 4 live runs (log stops at "Requested to load RRDBNet"); as a separate job, 3 of 3
  finished. The upscale has a 3-minute limit; a timeout calls `/interrupt` and keeps the painted picture, with
  `upscaleError` in the sidecar. 3072 × 4864 px is about 500 DPI on a 6 × 9 front.
- **Type:** Inkwright sets title, series, book number, tagline, author and blurb in HTML with the shipped SIL OFL fonts
  (Cinzel, EB Garamond). All text is escaped; colours must be `#rrggbb`; art may only be a data: image or a file URL.
  Spine text runs top to bottom with `text-orientation: sideways` (otherwise ’ stands upright).
- **Rendering:** a hidden offscreen window. Windows clamps even hidden windows to the screen height, so the page size
  is set with Chromium's device emulation (`Emulation.setDeviceMetricsOverride`) and the eBook is captured with
  `Page.captureScreenshot` (`captureBeyondViewport`). `capturePage` returned 1600 × 1392 here: the author line was cut
  off and the stretch hid it. A wrong size now throws instead of being resized.
- **Exports** go to `Upload/Covers/`: `<title> - eBook cover.jpg` (1600 × 2560) and `<title> - paperback cover <trim>
  <pages>p <paper>.pdf` (printToPDF in inches). Both are measured again after writing (JPEG SOF marker, PDF
  MediaBox); a mismatch is an error. The license block (ADR 018) uses the image catalog, not the sidecar, to decide.
- **Checks shown before export:** title size and contrast at thumbnail size (MEASURE reads the art under the title),
  eBook pixels and print DPI.
- **ComfyUI log:** ComfyUI started by Inkwright writes to `<profile>/logs/comfyui.log` (restarted above 5 MB); a crash
  while starting shows its last lines; Images › Show ComfyUI log. A job fails when ComfyUI stops answering for 60 s.

## Consequences
- The page count is entered by the author (estimated from words until then); the Book view says to compare with
  KDP's cover calculator.
- If ComfyUI freezes on the upscale anyway, the next job may wait for it; the author can restart ComfyUI.
