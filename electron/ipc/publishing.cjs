// Publishing: exports, copies for the platforms, the release plan and who wrote what.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
const { dialog, shell, clipboard, ClipboardItem } = require('electron');
const path = require('path');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const { writeClipboard } = require('../core/clip.cjs');
const { safeName } = require('../core/novel.cjs');
const llm = require('../ai/llm.cjs');
const guard = require('../ai/guard.cjs');
const publish = require('../core/publish.cjs');
const release = require('../core/release.cjs');
const book = require('../core/book.cjs');
const windowGuard = require('../core/windowGuard.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { NO_SOLID, coverState, minorHelper, need, ownWrites, photo, picked, printPDF, renderEbookCover, saveDialog } = ctx;

  // The minor gate runs again before any text leaves the app (HANDOFF Part 4 P0 item 2, ADR 005). Only chapters marked
  // explicit are checked; the helper is the local model, loaded alone.
  const exportGate = (/** @type {any} */ n, /** @type {any} */ paths) => require('../ai/minorGate.cjs').exportCheck(n, paths, { helper: minorHelper() });
  /** Publishing v2 (ADR 021): tiers, buffer health, the Stub Planner and the compliance numbers. @param {any} n */
  function releaseState(n) {
    const p = publish.plan(n);
    const tiers = p.schedule.tiers || [];
    const words = Object.fromEntries(p.planned.map((/** @type {any} */ c) => [c.path, c.words]));
    const chapters = n.chapters().map((/** @type {any} */ c) => ({ path: c.path, name: c.name, words: words[c.path] ?? n.facts(c.path).allWords }));
    const stub = { samplePct: 10, from: 1, to: chapters.length, title: n.title(), link: '', enrolled: '', ...(p.schedule.stub || {}) };
    const book = chapters.slice(Math.max(0, stub.from - 1), Math.max(0, stub.to || chapters.length));
    let explicit; try { explicit = guard.load(n).files || {}; } catch { explicit = Object.fromEntries(chapters.map((/** @type {any} */ c) => [c.path, 'sexual'])); }   // damaged flags: assume explicit
    let aiShare = 0; try { aiShare = require('../core/provenance.cjs').summary(n).book.aiShare || 0; } catch { /* no provenance yet */ }
    return {
      tiers: release.tiers(p.planned, tiers), tierSettings: tiers, health: release.health(p, tiers), notices: release.notices({ planned: p.planned, title: n.title() }, tiers),
      stub, stubPlan: release.stubPlan(book, { ...stub, enrolled: stub.enrolled || undefined }),
      compliance: release.compliance({ chapters, explicit, aiShare }), rules: release.rules(),
    };
  }

  return {
    // Three-way merge after a save conflict (ADR 041): what waits, the author's choices, or keep the text as it is now.
    'merge.pending': (/** @type {string} */ rel) => require('../core/merge3.cjs').pending(need(), rel),
    'merge.apply': (/** @type {string} */ rel, /** @type {any} */ choices) => { ownWrites.set(rel, Date.now()); return require('../core/merge3.cjs').apply(need(), rel, choices); },
    'merge.dismiss': (/** @type {string} */ rel) => require('../core/merge3.cjs').dismiss(need(), rel),
    // publishing
    'publish.platforms': () => publish.PLATFORMS,
    'publish.plan': () => publish.plan(need()),
    // Provenance (M4): AI share per chapter and the platform hints; the editor reports accepted AI rewrites.
    'provenance.summary': () => require('../core/provenance.cjs').summary(need(), require('../comfy/art.cjs').gallery(need()).filter((/** @type {any} */ p) => p.model).length),
    // publishing v2 (M10, ADR 021): Patreon tiers + buffer health, Stub Planner, stats import, compliance
    'release.state': () => releaseState(need()),
    'release.tiers': (/** @type {any} */ tiers) => { const n = need(); publish.setSchedule(n, { tiers: (tiers || []).map((/** @type {any} */ t) => ({ name: String(t.name || 'Tier'), ahead: Math.max(0, Math.round(Number(t.ahead) || 0)) })) }); return releaseState(n); },
    'release.stub': (/** @type {any} */ opts) => { const n = need(); publish.setSchedule(n, { stub: { ...(n.schedule().stub || {}), ...opts } }); return releaseState(n); },
    'release.stats': (/** @type {any} */ file) => { const n = need(); const r = release.importStats(fs.readFileSync(file, 'utf8'), publish.plan(n).posted); return { ...r, file: path.basename(file) }; },
    'provenance.expect': (/** @type {string} */ rel, /** @type {string} */ text) => { const s = settings.get(); need().newStep(rel); require('../core/provenance.cjs').expect(rel, text, llm.backend() === 'claude' ? 'claude' : s.ollamaModel); return true; },
    'publish.copy': async (/** @type {string} */ rel, /** @type {any} */ platform, /** @type {any} */ opts = undefined) => {
      await exportGate(need(), [rel]);
      const f = publish.format(need(), rel, platform, opts);
      await writeClipboard(clipboard, ClipboardItem, publish.withNotes(f));
      return { title: f.title, words: f.words, tip: f.tip };
    },
    'publish.posted': (/** @type {string} */ rel, /** @type {boolean} */ on) => publish.markPosted(need(), rel, on),
    'publish.schedule': (/** @type {Record<string, any>} */ patch) => publish.setSchedule(need(), patch),
    'publish.notes': (/** @type {any} */ value = undefined) => { const n = need(); if (value) publish.saveAuthorNotes(n, value); return publish.authorNotes(n); },
    // book export
    'book.settings': (/** @type {Record<string, any> | undefined} */ patch = undefined) => (patch ? book.saveBookSettings(need(), patch) : book.bookSettings(need())),
    'book.trims': () => book.TRIMS,
    'statblock.template': (/** @type {string} */ kind) => require('../core/statblock.cjs').template(kind),
    'book.pickCover': async () => { const r = await dialog.showOpenDialog(ctx.win, { title: 'Cover image', filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }], properties: ['openFile'] }); const file = r.filePaths[0]; if (r.canceled || !file) return book.bookSettings(need()); picked.add(windowGuard.key(file)); return book.saveBookSettings(need(), { cover: file }); },
    'book.epub': async () => { const n = need(); await exportGate(n, book.selected(n).map((/** @type {any} */ c) => c.path)); const studio = book.bookSettings(n).cover === 'studio' && coverState(n); if (studio && studio.spec.titleLook && !studio.title3d.ready) throw new Error(NO_SOLID); const out = await saveDialog('Save e-book', path.join(n.root, `${safeName(book.bookSettings(n).title)}.epub`), [{ name: 'EPUB', extensions: ['epub'] }]); if (!out) return null; const r = await book.epub(n, out, { photo, ...(studio ? { cover: (await renderEbookCover(n, true)).jpeg } : {}) }); shell.showItemInFolder(out); return { ...r, check: await require('../core/epubCheck.cjs').checkFile(out, r.pages) }; },
    'book.pdf': async () => { const n = need(); await exportGate(n, book.selected(n).map((/** @type {any} */ c) => c.path)); const b = book.bookSettings(n); const out = await saveDialog('Save print PDF', path.join(n.root, `${safeName(b.title)} (${b.trim}).pdf`), [{ name: 'PDF', extensions: ['pdf'] }]); if (!out) return null; const p = book.printHTML(n, { photo: abs => photo(abs, 2400) }); await printPDF(p.html, p.width, p.height, out); shell.openPath(out); return { file: out, chapters: p.chapters, words: p.words, pictures: p.pictures }; },
    'book.previewHTML': () => book.printHTML(need(), { photo: abs => photo(abs, 800) }).html,
    'book.page': (/** @type {string} */ rel, /** @type {string} */ kind) => book.page(need(), String(rel), String(kind), { photo: abs => photo(abs, 800) }),
    'book.manuscript': async (/** @type {string} */ fmt) => { const n = need(); await exportGate(n, book.selected(n).map((/** @type {any} */ c) => c.path)); const txt = fmt === 'txt' || fmt === 'narration'; const out = await saveDialog(fmt === 'narration' ? 'Save narration script' : 'Save manuscript', path.join(n.root, `${safeName(n.title())} ${fmt === 'narration' ? 'narration' : 'manuscript'}.${txt ? 'txt' : 'md'}`), [{ name: txt ? 'Text' : 'Markdown', extensions: [txt ? 'txt' : 'md'] }]); if (!out) return null; fs.writeFileSync(out, book.manuscript(n, fmt), 'utf8'); shell.showItemInFolder(out); return { file: out }; },
  };
};
