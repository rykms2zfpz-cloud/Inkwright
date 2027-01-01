// Learned slop (ADR 044): the phrases one writer model keeps repeating. Every finished draft is cut into four-word
// phrases; one that turns up in two or more drafts of the same model, and that the author never wrote, is banned the
// next time KoboldCpp writes with that model. Kept in .margin/slop-learned.json, per model.
const STORE = 'slop-learned.json';
const N = 4;
const KEEP_SINGLES = 6;   // a phrase seen in one draft only is forgotten after this many newer drafts
const MAX = 200;
const GLUE = new Set(('a an the and or but of in on at to for from with by as is was were be been it its he she they ' +
  'his her their him them i me my we our you your that this then than so not no if into onto up out over had has have did do').split(' '));

/** Lower-case words, with the words that are capitalised wherever they appear (names) marked. @param {string} text */
function words(text) {
  const raw = String(text).replace(/[’]/g, "'").match(/[\p{L}][\p{L}'-]*|\d+|[.!?;:"“”—]/gu) || [];
  const lower = new Set(raw.filter(w => /^\p{Ll}/u.test(w)).map(w => w.toLowerCase()));
  return raw.map(w => ({ w: w.toLowerCase(), name: /^\p{Lu}/u.test(w) && !lower.has(w.toLowerCase()), stop: !/^\p{L}/u.test(w) || /^\d/.test(w) }));
}

/** The four-word phrases of a text: no punctuation inside, no names, not starting or ending on a glue word, two real words. @param {string} text */
function grams(text) {
  const ws = words(text);
  const out = new Set();
  for (let i = 0; i + N <= ws.length; i++) {
    const g = ws.slice(i, i + N);
    if (g.some(x => x.stop || x.name)) continue;
    if (GLUE.has(g[0]?.w || '') || GLUE.has(g[N - 1]?.w || '')) continue;
    if (g.filter(x => !GLUE.has(x.w)).length < 2) continue;
    out.add(g.map(x => x.w).join(' '));
  }
  return out;
}

/** @param {any} novel */
const load = novel => novel.load(STORE, null) || { version: 1, models: {} };

/** Notes one finished draft of `model`. @param {any} novel @param {string} model @param {string} text */
function record(novel, model, text) {
  if (!model || !String(text).trim()) return;
  const st = load(novel);
  const m = st.models[model] ||= { drafts: 0, grams: {} };
  m.drafts++;
  for (const g of grams(text)) { const e = m.grams[g] ||= [0, 0]; e[0]++; e[1] = m.drafts; }
  for (const [g, [n, last]] of Object.entries(m.grams)) if (n < 2 && last < m.drafts - KEEP_SINGLES) delete m.grams[g];
  novel.store(STORE, st);
}

/** What the author wrote: the chapters without their unedited AI parts, and the active voice sample. @param {any} novel */
function authorText(novel) {
  const prov = require('../core/provenance.cjs');
  const parts = [String(require('../core/voice.cjs').active(novel)?.sample || '')];
  for (const c of novel.chapters()) {
    let t = novel.read(c.path);
    try { for (const sp of prov.spans(novel, c.path)) if (sp.kind === 'ai-generated') t = t.slice(0, sp.from) + ' '.repeat(sp.to - sp.from) + t.slice(sp.to); } catch { /* no record: all the author's */ }
    parts.push(t);
  }
  return parts.join('\n\n');
}

/** The learned bans for `model`, most repeated first. @param {any} novel @param {string} model */
function bans(novel, model) {
  const m = load(novel).models[model];
  if (!m) return [];
  const mine = grams(authorText(novel));
  return Object.entries(m.grams).filter(([g, [n]]) => n >= 2 && !mine.has(g)).sort((a, b) => b[1][0] - a[1][0]).slice(0, MAX).map(([g]) => g);
}

/** Forgets what was learned for `model`. @param {any} novel @param {string} model */
function forget(novel, model) {
  const st = load(novel);
  delete st.models[model];
  novel.store(STORE, st);
}

module.exports = { STORE, record, bans, forget, grams };
