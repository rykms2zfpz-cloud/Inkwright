// Series branding presets (HANDOFF Part 6.2; ADR 026). One look for every book of a series: series name, title
// colour, position and size, the art style, and one accent colour per book. Presets are kept on this PC
// (<profile>/series-presets.json, with the list of book folders that use each one); every novel that uses a preset
// keeps its own copy in .margin/inkwright/covers/series.json (never the other books' folders), so the look travels
// with the folder. Other books' folders are only ever read (their exported eBook cover and title), never written.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { storeJSON, readJSON, appError } = require('../storage/atomic.cjs');
const ce = require('./coverExport.cjs');

const LINK = 'inkwright/covers/series.json';
const STYLES = ['painterly', 'anime', 'realistic'];
// Book 1 ember, Book 2 storm blue, then moss, violet, gold, crimson, teal, steel; repeats after 8.
const PALETTE = ['#c8692a', '#3a6ea5', '#5b8c4a', '#8a4fa3', '#b8902f', '#a33b3b', '#2f8f8a', '#6b6f78'];
const HEX = /^#[0-9a-f]{6}$/i;
const LOOKS = require('./title3d.cjs').MATERIALS.map(m => m.id);

const file = (/** @type {string} */ profile) => path.join(profile, 'series-presets.json');
const same = (/** @type {string} */ a, /** @type {string} */ b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const str = (/** @type {unknown} */ v, /** @type {number} */ max) => String(v ?? '').trim().slice(0, max);

/** A preset as it may be used: anything damaged or hand-edited falls back to a safe value. @param {any} p */
function clean(p) {
  const px = Number(p?.titlePx);
  return {
    id: str(p?.id, 40),
    name: str(p?.name, 80),
    series: str(p?.series, 120),
    titleColor: HEX.test(p?.titleColor) ? String(p.titleColor).toLowerCase() : ce.DEFAULTS.titleColor,
    titlePosition: p?.titlePosition === 'bottom' ? 'bottom' : 'top',
    titleLook: LOOKS.includes(p?.titleLook) ? String(p.titleLook) : '',
    titlePx: Number.isFinite(px) && px > 0 ? Math.max(100, Math.min(320, Math.round(px))) : ce.DEFAULTS.titlePx,
    imageStyle: STYLES.includes(p?.imageStyle) ? p.imageStyle : '',
    palette: (Array.isArray(p?.palette) ? p.palette : []).slice(0, 50).map((/** @type {unknown} */ c) => (HEX.test(String(c)) ? String(c).toLowerCase() : null)),
    books: (Array.isArray(p?.books) ? p.books : []).filter((/** @type {any} */ b) => b && typeof b.folder === 'string' && b.folder)
      .map((/** @type {any} */ b) => ({ folder: b.folder, number: Math.max(1, Math.round(Number(b.number)) || 1), title: str(b.title, 200) })),
  };
}

/** @param {string} profile */
function list(profile) {
  const d = readJSON(file(profile), { presets: [] }, { backupDir: path.join(profile, 'backup') });
  return (Array.isArray(d?.presets) ? d.presets : []).map(clean).filter(p => p.id && p.name);
}
/** @param {string} profile @param {ReturnType<typeof clean>[]} presets */
function write(profile, presets) {
  fs.mkdirSync(profile, { recursive: true });
  storeJSON(file(profile), { presets }, path.join(profile, 'backup'));
}
/** @param {string} profile @param {string} id */
function get(profile, id) {
  const p = list(profile).find(x => x.id === id);
  if (!p) throw appError('SERIES_PRESET', 'That series preset is gone. Pick another one, or save this cover’s look as a new preset.');
  return p;
}

/** The accent colour of Book n: the preset's own, else the default ladder. @param {{ palette: (string | null)[] }} p @param {number} n */
function accentFor(p, n) {
  const i = Math.max(1, Math.round(n) || 1) - 1;
  return p.palette[i] || PALETTE[i % PALETTE.length];
}

/** This novel's book number: its cover's, else the one it has in the preset, else the next free one. @param {any} novel @param {any} [preset] */
function numberOf(novel, preset) {
  const own = Math.round(Number(ce.spec(novel).number));
  if (own >= 1) return own;
  const known = preset?.books.find((/** @type {any} */ b) => same(b.folder, novel.root));
  if (known) return known.number;
  return Math.max(0, ...(preset?.books || []).map((/** @type {any} */ b) => b.number)) + 1;
}

/** @param {any} novel @param {ReturnType<typeof clean>} p @param {number} number */
function link(novel, p, number) {
  const { books, ...copy } = p;   // other books' folders stay on this PC
  void books;
  novel.store(LINK, { presetId: p.id, number, preset: copy, linked: new Date() });
}
/** Adds or updates this novel in the preset's book list. @param {ReturnType<typeof clean>} p @param {any} novel @param {number} number */
function register(p, novel, number) {
  const title = ce.spec(novel).title;
  p.books = [...p.books.filter((/** @type {any} */ b) => !same(b.folder, novel.root)), { folder: novel.root, number, title }].sort((a, b) => a.number - b.number);
}
/** @param {string} profile @param {ReturnType<typeof clean>} p */
function put(profile, p) { write(profile, [...list(profile).filter(x => x.id !== p.id), p]); return p; }

/** Takes this cover's look into the preset (palette entry for this book's number). @param {any} p @param {any} novel @param {number} n */
function takeLook(p, novel, n) {
  const s = ce.spec(novel);
  const palette = [...p.palette];
  for (let i = 0; i < n; i++) if (!palette[i]) palette[i] = PALETTE[i % PALETTE.length];
  palette[n - 1] = s.accent;
  return clean({ ...p, series: s.series, titleColor: s.titleColor, titlePosition: s.titlePosition, titlePx: s.titlePx, titleLook: s.titleLook,
    imageStyle: novel.settings.imageStyle || p.imageStyle || '', palette });
}

/** Saves this cover's look as a new preset and links the novel to it. @param {string} profile @param {any} novel @param {string} name */
function saveFromCover(profile, novel, name) {
  if (!str(name, 80)) throw appError('SERIES_NAME', 'Give the series preset a name.');
  const n = numberOf(novel);
  const p = takeLook(clean({ id: crypto.randomUUID().slice(0, 8), name }), novel, n);
  register(p, novel, n);
  link(novel, p, n);
  if (!Math.round(Number(ce.spec(novel).number))) ce.saveSpec(novel, { number: String(n) });
  return put(profile, p);
}

/** Changes the linked preset to this cover's look (the whole series follows). @param {string} profile @param {any} novel */
function updateFromCover(profile, novel) {
  const l = novel.load(LINK, null);
  if (!l?.presetId) throw appError('SERIES_PRESET', 'This book doesn’t use a series preset yet.');
  const old = get(profile, l.presetId);
  const n = numberOf(novel, old);
  const p = takeLook(old, novel, n);
  register(p, novel, n);
  link(novel, p, n);
  return put(profile, p);
}

/** Gives this book the series look: shared type, its own accent, the art style. @param {string} profile @param {any} novel @param {string} id */
function apply(profile, novel, id) {
  const p = get(profile, id);
  const n = numberOf(novel, p);
  ce.saveSpec(novel, { series: p.series, number: String(n), titleColor: p.titleColor, titlePosition: p.titlePosition, titlePx: p.titlePx, titleLook: p.titleLook, accent: accentFor(p, n) });
  if (p.imageStyle) novel.saveSettings({ imageStyle: p.imageStyle });
  register(p, novel, n);
  link(novel, p, n);
  return put(profile, p);
}

/** The preset this novel uses: this PC's, else the novel's own copy (`missing`). @param {string} profile @param {any} novel */
function linked(profile, novel) {
  const l = novel.load(LINK, null);
  if (!l?.presetId) return null;
  const mine = list(profile).find(x => x.id === l.presetId);
  return { presetId: l.presetId, preset: mine || clean({ ...l.preset, id: l.presetId, books: [] }), missing: !mine };
}

/** Adds the novel's own copy of its preset to this PC's presets. @param {string} profile @param {any} novel */
function adopt(profile, novel) {
  const l = linked(profile, novel);
  if (!l) throw appError('SERIES_PRESET', 'This book doesn’t use a series preset.');
  if (!l.missing) return l.preset;
  const p = clean({ ...l.preset, name: l.preset.name || l.preset.series || 'Series' });
  register(p, novel, numberOf(novel, p));
  return put(profile, p);
}

/** What this book changed against its series look, in plain words. @param {string} profile @param {any} novel */
function drift(profile, novel) {
  const l = linked(profile, novel);
  if (!l) return [];
  const p = l.preset, s = ce.spec(novel), n = numberOf(novel, p);
  const out = [];
  if (s.series !== p.series) out.push('series name');
  if (String(s.titleColor).toLowerCase() !== p.titleColor) out.push('title colour');
  if (s.titlePosition !== p.titlePosition) out.push('title position');
  if (Number(s.titlePx) !== p.titlePx) out.push('title size');
  if ((s.titleLook || '') !== p.titleLook) out.push('title lettering');
  if (String(s.accent).toLowerCase() !== accentFor(p, n)) out.push(`accent colour for Book ${n}`);
  if (p.imageStyle && (novel.settings.imageStyle || '') !== p.imageStyle) out.push('art style');
  return out;
}

/** The newest exported eBook cover in a book folder, or ''. Read only. @param {string} folder */
function newestEbook(folder) {
  const dir = path.join(folder, 'Upload', 'Covers');
  let best = '', t = -1;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/ - eBook cover\.jpe?g$/i.test(f)) continue;
      const m = fs.statSync(path.join(dir, f)).mtimeMs;
      if (m > t) { t = m; best = path.join(dir, f); }
    }
  } catch { /* no covers exported yet */ }
  return best;
}

/** Every book of the series with its newest exported eBook cover (a file path) or none. @param {string} profile @param {string} id */
function overview(profile, id) {
  return get(profile, id).books.map((/** @type {any} */ b) => {
    if (!fs.existsSync(b.folder)) return { ...b, file: '', gone: true };
    let title = b.title;
    try { title = JSON.parse(fs.readFileSync(path.join(b.folder, '.margin', 'book.json'), 'utf8')).title || title; } catch { /* keep the remembered title */ }
    return { ...b, title, file: newestEbook(b.folder), gone: false };
  });
}

/** Takes a book off the preset's list; its folder is not touched. @param {string} profile @param {string} id @param {string} folder */
function forget(profile, id, folder) {
  const p = get(profile, id);
  p.books = p.books.filter((/** @type {any} */ b) => !same(b.folder, folder));
  return put(profile, p);
}

/** Deletes a preset from this PC (the novels keep their copy). @param {string} profile @param {string} id */
function remove(profile, id) { write(profile, list(profile).filter(x => x.id !== id)); }

module.exports = { list, get, accentFor, saveFromCover, updateFromCover, apply, linked, adopt, drift, overview, forget, remove, PALETTE, LINK };
