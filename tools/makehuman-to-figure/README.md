# The figure of the Cast view

`convert.mjs` makes `src/figure/body.bin` from MakeHuman's base mesh and targets (ADR 110). You only need it to change clothes, hair or shapes.

1. Get `makehuman/data` from https://github.com/makehumancommunity/makehuman (used: commit `a8bc2d5`).
2. `node tools/makehuman-to-figure/convert.mjs <path to makehuman/data>`
3. `npx vitest run test/figure.test.mjs`

MakeHuman's mesh and targets are CC0 1.0 (its `LICENSE.ASSETS.md`). Nothing of its program code is used here.
