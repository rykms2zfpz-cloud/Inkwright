# Book

Make the finished files.

- **E-book (EPUB)** works with Kindle (Send to Kindle), Apple Books, Kobo and Google Play.
- **Print-ready PDF** uses the trim size and margins for KDP or IngramSpark.
- **Manuscript** and **Plain text** for editors and beta readers.

Pick which chapters go in under Chapters.

## Cover studio

Make the Kindle cover and the paperback cover for KDP.

1. **Picture.** Describe the picture and click **Paint cover art** (ComfyUI on your PC, see [Images](images.md)), or pick a picture from your Art folder. The picture never has text in it: AI models write letters badly, so Inkwright sets the type.
2. **Type.** Series, book number, tagline, colours, where the title sits and how big it is. The title and author come from Details above. The fonts (Cinzel and EB Garamond) are free for commercial use.
3. **Paperback size.** Pick the trim size and paper and enter the page count from your interior PDF. Inkwright shows the spine width and the full size with bleed, using KDP's own formulas. Spine text only appears on books with more than 79 pages. Always compare with KDP's cover calculator before you upload.
4. **Preview** shows the cover large and at Amazon's search size. Warnings tell you when the title is too small or too faint, or the picture has too few pixels.
5. **Export for KDP** saves two files in `Upload/Covers`: the eBook cover (1600 × 2560 JPEG) and the paperback full wrap (PDF). Both are measured after saving. Leave the white box on the back free: KDP prints the barcode there.

**Licenses:** a book you sell needs art from a model that allows commercial use. Art from a non-commercial model, or one whose license nobody checked yet, can't be exported. Paint it again with another model.

**Sharp print:** if ComfyUI has an upscale model (for example 4x-UltraSharp in `models/upscale_models`), cover art is enlarged 4× after painting, enough for 300 DPI print. Without one, the cover still works, but the print may look soft and Inkwright tells you.

See also: [Publish](publish.md), [Images](images.md).
