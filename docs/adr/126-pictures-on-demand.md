# ADR 126: Pictures load when they are looked at

- Date: 2026-12-24
- Status: accepted

## Context
The gallery asked the main process for every picture at once and got each as base64 text. With 20 pictures of 2 MB the app grew
by about 170 MB when Images was opened and by about 300 MB later; the main process read each file while everything else waited.

## Decision
- The gallery, the pictures in the book and the name card use `app://media/Art/…` (ADR 067) through `ArtImage`, with
  `loading="lazy"`: the window loads a picture when it comes near the visible part of the page, and can forget it again.
- The date a picture was made is part of its address, so one painted again under the same name shows at once.
- The call `images.data` is gone: nothing else used it.

## Consequences
- Opening Images adds about 30 MB, with 20 pictures as with 80.
- Only pictures inside `Art/` have an address, and only of the open novel, as before.
- A page that needs the bytes of a picture itself (drawing on it) must ask for them in its own call.
