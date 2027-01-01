# ADR 181: TypeScript checks everything, and the files stay JavaScript

- Date: 2027-01-01
- Status: accepted (step U8)

## Context
TypeScript checked only the main process. The pages (`src/`) were not checked at all, and a page asked the main process with plain names: `call('novel.load', rel)`. A wrong name or a missing value showed only when someone pressed the button. There are about 450 such calls.

## Decision
1. **The pages are checked** (`tsconfig.src.json`, part of `npm run typecheck`).
2. **The calls have types, and nobody writes them down twice.** `Api` in `main.cjs` is the type of the functions that answer. `call` and `streamCall` read names, arguments and answers from it (`types/api.d.ts`). A new call is known as soon as it exists.
3. **The files stay `.js` and `.cjs`** with types in comments. The same compiler finds the same faults in them. Real `.ts` files would need a build step for the main process, which starts without one today, and would change every file for no further check.
4. **The whole main process is checked strictly**, where only chosen files were before. `scripts/strict.mjs` counts the reports per file. Files that still have some stand in `scripts/strict-open.json`; a number that rises is an error, and one that falls must be noted (`--write`). A new file starts strict. An exclude list could not do this: TypeScript also checks every file that a checked one loads.

## Result
The pages had 73 reports, the calls about 30 more. None was a fault that the author could have met: they were missing or too strict descriptions. From now on a wrong call is an error before the tests start. The check takes about two seconds more.

## Not covered
Values of type `any`: many functions still say only that, so their answers are not looked at further. The bridge itself checks nothing while the app runs; `windowGuard` does that for paths.
