# ADR 004: claudeGuard, the content firewall in front of Claude

- Date: 2026-12-05
- Status: accepted

## Context
The author writes some explicit sexual scenes. Those are written by a local model (Ollama). Claude only plans and
reviews. Anthropic's Usage Policy forbids sexually explicit content and has no fiction exception, and the calls run
on the author's own Claude subscription. So text from explicit scenes must never reach Claude: not in a prompt, not
in a Claude Code session, and not through Claude's file tools (Read/Grep/Glob) in the novel folder. The same text must
also never go to a cloud model through Ollama.

## Decision
One module, `electron/ai/guard.cjs`, decides. Every AI call goes through `llm.complete` or `claude.agent` and must
declare `guard: { purpose, sceneIds? }`. A call without a purpose is refused (a test scans the sources for this).

- **Marks.** The author marks a chapter as explicit (the lock button in the chapter list). Marks are stored in
  `.margin/inkwright/mature.json` as `{ version: 1, files: { path: 'sexual' | 'violence' }, explicit: [fingerprints] }`.
  They follow renames (`Novel.movePathEverywhere`), and the text when a file moved outside Inkwright (ADR 167).
- **Fingerprints.** The current text of every marked file, every History version of it, and every text that autosave
  coalescing replaced are cut into overlapping 8-word fingerprints (normalised words, sha256, first 20 hex
  characters). Explicit output of the local writer can be registered the same way. Only hashes are stored.
- **Check.** A Claude payload is stopped (`CLAUDE_BLOCKED`) if it names a marked file in `sceneIds` or shares any
  fingerprint. This also catches a copied passage or a paste into Notes.
- **File tools.** If any file is marked: `once` calls get no file tools. Agent runs get deny rules for the marked
  files and for every folder with copies of chapter text (`.margin/history`, `drafts`, `autosave`, `conflicts`,
  `inkwright`), and they get no Grep (deny rules apply to Grep only "best-effort", per the Claude Code docs). A
  watchdog stops the run if a tool call touches a marked file or a tool result contains marked text.
- **Context builders** (Notes, Muse) leave marked chapters out when Claude is the backend.
- **Ollama.** A payload with marked text only goes to Ollama on loopback with a model that is downloaded to this PC
  (not a cloud model): `MATURE_REMOTE` otherwise. Ollama is started with `OLLAMA_NO_CLOUD=1`.
- **Fail closed.** If the marks file is damaged or the guard can't be built, every Claude call is stopped.

## Consequences
- The author must mark explicit chapters. An unmarked explicit chapter is not protected; the M5 mature-scene flow
  (Part 4) will mark the chapters it writes automatically and register its outputs.
- Building the firewall reads every History version of the marked files on each call. That is fine for a few marked
  chapters; cache it by History key if it gets slow.
- An 8-word overlap can block an innocent sentence that repeats a marked passage word for word. The message tells
  the author why and what to do (use the local model, or unmark).
