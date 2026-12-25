# Book

Make the finished files.

- **E-book (EPUB)** works with Kindle (Send to Kindle), Apple Books, Kobo and Google Play.
- **Print-ready PDF** uses the trim size and margins for KDP or IngramSpark.
- **Manuscript** and **Plain text** for editors and beta readers.
- **Narration script**: plain text for an audiobook narrator; stat blocks become sentences ("Status window. Level: 12 (plus 1). HP: 120 of 140.").

Pick which chapters go in under Chapters.

Maps from the Universe page stand in front of the first chapter; see [Universe](world.md). A map whose file is gone stops the export, so no book goes to the printer without it.

**Pictures in the chapters** puts portraits and story moments from the Images page under a chapter title, in the EPUB and the PDF. Only pictures from models that allow selling can go in.

**How it looks** (under Layout). The same choices hold for the preview, the e-book and the PDF:

- **Scene break:** the sign between two scenes. The signs in the list are in every font you can pick here, and most e-readers have them. With **Your own…** you type any sign or word. Look at it in the preview, and on an e-reader if you can: a rare sign may be missing in its font.
- **Large first letter in each chapter** (a drop cap): the first letter is three lines high. An opening quotation mark stays in front of it, a little smaller. A chapter that begins with a box, a number or a scene break stays as it is. This is off at first.
- **Page ends** (only for the PDF): **Fewer lonely lines** never leaves a single line of a paragraph at the bottom or the top of a page, so some pages end a line early. **Even page ends** fills every page, and single lines may stand alone. Boxes, tables and pictures stay in one piece either way. To see the pages, show the chapter in Write as a printed page.

**Cover image…** takes any picture as the e-book's cover. **Use the Cover studio** takes the cover you made below, as it is on the day you export.

**Check of the e-book.** After every EPUB export, Inkwright opens the saved file and looks for mistakes: missing pictures, links that lead nowhere, chapters without text, damaged pages, and a missing title or language. The result stands under the export buttons: *No mistakes found*, or a list. Click a chapter's name in the list to open it in Write; Alt+← brings you back to the list. The check only reports. It never stops the export and never changes the file.

This is our own basic check. The official one is [EPUBCheck](https://www.w3.org/publishing/epubcheck/), a free program that needs Java. Shops may use it, so run it too if a shop refuses your file. Inkwright does not install it.

## Cover studio

Make the Kindle cover and the paperback cover for KDP.

1. **Picture.** Describe the picture and click **Paint cover art** (ComfyUI on your PC, see [Images](images.md)), or pick a picture from your Art folder. The picture never has text in it: AI models write letters badly, so Inkwright sets the type.
2. **Type.** Series, book number, tagline, colours, where the title sits and how big it is. Under **Lettering** you can have the title in 3D: gold, steel, old bronze, stone, ice or glowing embers. Press **Make the 3D title** (about half a minute). It needs [Blender](https://www.blender.org/download/) 4.2 or newer, which is free, also for books you sell. After you change the book's title, make it again. The title is also saved in `Upload/Covers` as a picture with a transparent background, for banners and ads. The title and author come from Details above. The fonts (Cinzel and EB Garamond) are free for commercial use.
3. **Paperback size.** Pick the trim size and paper and enter the page count from your interior PDF. Inkwright shows the spine width and the full size with bleed, using KDP's own formulas. Spine text only appears on books with more than 79 pages. Always compare with KDP's cover calculator before you upload.
4. **Preview** shows the cover large and at Amazon's search size. Warnings tell you when the title is too small or too faint, or the picture has too few pixels.
5. **Export for KDP** saves two files in `Upload/Covers`: the eBook cover (1600 × 2560 JPEG) and the paperback full wrap (PDF). Both are measured after saving. Leave the white box on the back free: KDP prints the barcode there.

### Wide banner

**Wide banner** makes a picture for the top of your Patreon page or website from your cover picture. Move the slider until the right part of the picture shows, choose whether the title and your name stand on it, and press **Show the banner**. **Save the banner** writes a JPEG of 2500 × 625 pixels into `Upload/Covers`. Phones cut off the sides, so the words stand in the middle. Patreon has changed its sizes more than once: compare with what its page editor asks for.

### Hire a designer instead

Some readers dislike AI covers. **Make the brief** writes a PDF for a human designer into `Upload/Covers`: the book, your idea, the people you tick with their looks, colours and the exact sizes for KDP. Only the genre and the logline come from your plan, so the brief gives nothing else away. Inkwright doesn't send it: that's up to you. Read it once before you do.

### Series look

Make every book of a series look like it belongs to the same series.

- **Save this look as a preset** keeps this cover's series name, lettering, title colour, title position and size, and the art style (Painterly, Anime, Realistic), with a name you choose. It is kept on this PC, and the novel keeps its own copy. **Delete preset** takes it off this PC; your books and covers stay as they are.
- In the next book, pick the preset and click **Use for this book**. The book gets the same look and **its own accent colour** (Book 1 ember, Book 2 storm blue, and so on), and its book number. Tagline, blurb and picture stay as they are.
- If a cover drifts from the series (for example you changed the title colour), Inkwright says what is different. **Match the series** puts it back; **Use this look for the whole series** makes your change the new series look, for every book.
- **Series overview** shows the last exported eBook cover of every book side by side, large and at Amazon's search size, so you can see whether they belong together. Inkwright only reads the other books' folders; it never changes them.
- A novel from another PC brings its look with it: **Add it to this PC** saves it as a preset here.

**Licenses:** a book you sell needs art from a model that allows commercial use. Art from a non-commercial model, or one whose license nobody checked yet, can't be exported. Paint it again with another model.

**Sharp print:** if ComfyUI has an upscale model (for example 4x-UltraSharp in `models/upscale_models`), cover art is enlarged 4× after painting, enough for 300 DPI print. Without one, the cover still works, but the print may look soft and Inkwright tells you.

## A+ content

A+ content is the extra pictures and text further down your book's Amazon page. You add it yourself in KDP's
**A+ Content Manager** (KDP › Marketing), and only once the book is live or on pre-order. Inkwright prepares the files;
it never uploads anything.

1. **Module.** Inkwright offers the modules whose sizes KDP publishes: the wide banner (*Image & text overlay*,
   1940 × 600 px), the *Single left image* (600 × 600 px) and *Three images and text* (three pictures of 600 × 600 px;
   pick the picture number for each).
2. **Picture.** Any picture Inkwright painted (Images or the Cover studio). Story moments make good banners. Avoid
   your cover picture: KDP wants A+ pictures that aren't on the page already, and Inkwright warns you.
3. **Keep the** top, middle or bottom: which part of a tall picture stays in a wide module.
4. **Export for A+** saves the picture at exactly the module's size (Amazon doesn't resize), as a JPEG under 2 MB,
   marked 300 DPI, into `Upload/A+ Content`. A picture with too few pixels gets a "soft" or "blurry" warning.
5. **Check your A+ text.** Paste your headlines and text. Inkwright lists what KDP's A+ guidelines don't allow: prices,
   promotions (free, bonus, buy now, Kindle Unlimited), time words (now, new, latest, on sale), boasts (#1,
   bestselling), links, contact details, customer reviews, words in capitals, and digits for numbers under 10. These
   are hints: KDP's reviewers decide.

**No words in the pictures.** The words go in Amazon's text boxes, where they stay sharp on phones.

See also: [Publish](publish.md), [Images](images.md).
