// The style checker (from Margin's Style.swift): a built-in baseline of editing checks whose weights learn from
// what the author fixes and what they ignore, per novel. Flags whose learned weight drops below 0.15 go quiet.
const fs = require('fs');
const path = require('path');
const names = require('./names.cjs');
const { ownNames } = require('./ownNames.cjs');

const PRIOR = 4;          // how many "votes" the baseline weight is worth
const ACTIVE = 0.15;
/** @type {any} */
let baseline = null;
function base() {
  if (!baseline) baseline = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'resources', 'style-baseline.json'), 'utf8'));
  return baseline;
}

const esc = (/** @type {any} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STOP = new Set('the a an and or but if then of to in on at by for with from as is was were be been being it its this that these those he she they we i you him her them us me my your his their our not no so do did done have has had what which who whom whose when where why how all any each some there here up down out over under again very just than too can could would should will shall may might must one two into onto off about after before because while said asked'.split(' '));

/** Learned state per novel: {checks: {id: {fixed, ignored}}, custom: [check], off: [id], ignoredText: {key: true}} */
function learned(/** @type {any} */ novel) { return { checks: {}, custom: [], off: [], ignoredText: {}, ...novel.load('style-learning.json', {}) }; }

function checks(/** @type {any} */ novel) {
  const L = learned(novel);
  return [...base().checks, ...(L.custom || [])].map(c => {
    const st = L.checks[c.id] || { fixed: 0, ignored: 0 };
    const weight = (c.weight * PRIOR + st.fixed) / (PRIOR + st.fixed + st.ignored);
    return { ...c, learnedWeight: Math.round(weight * 100) / 100, fixed: st.fixed, ignored: st.ignored, active: weight >= ACTIVE && !(L.off || []).includes(c.id) };
  });
}

/** Text ranges that aren't prose: headings, system boxes, quotes, code, front matter (only at the very start: any other --- is a scene break). */
function skipRanges(/** @type {string} */ text) {
  const out = [];
  const re = /(?<![\s\S])---\r?\n(?![ \t]*\r?\n)[\s\S]*?\n---(?:\r?\n|$)|^#.*$|^\s*[┌│└├╔║╚╠╭╰┃┏┗┣>].*$|```[\s\S]*?```/gm;
  for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length]);
  return out;
}

function sentences(/** @type {string} */ text) {
  const out = [];
  const re = /[^.!?…\n]+(?:[.!?…]+["”’)]*|\n|$)/g;
  for (const m of text.matchAll(re)) { if (m[0].trim()) out.push({ s: m[0], i: m.index }); }
  return out;
}

/** Runs all active checks over the text. Returns [{id, check, category, message, index, length, excerpt, replace?, weight}] */
function run(/** @type {any} */ novel, /** @type {string} */ text, /** @type {{ only?: string[], templates?: (() => any) | undefined, own?: string[] }} `own`: the novel's names, when they are known already */ { only, templates, own } = {}) {
  const L = learned(novel);
  const skip = skipRanges(text);
  const inSkip = (/** @type {number} */ i) => skip.some(([a = 0, b = 0]) => i >= a && i < b);
  const isName = names.within(names.ranges(text, own || ownNames(novel, templates)));   // the novel's own names are no mistakes (ADR 134)
  const mine = new Set((L.custom || []).map((/** @type {any} */ c) => c.id));   // the author's own rules look at names too
  /** @type {any[]} */
  const out = [];
  /** @type {(c: any, index: number, length: number, replace?: string) => void} */
  const push = (c, index, length, replace) => {
    if (inSkip(index) || (c.kind !== 'starts' && !mine.has(c.id) && isName(index, length))) return;
    const excerpt = text.slice(index, index + length);
    if (L.ignoredText?.[`${c.id}|${excerpt.toLowerCase()}`]) return;
    out.push({ id: `${c.id}@${index}`, check: c.id, category: c.category, message: c.message, index, length, excerpt, replace, weight: c.learnedWeight });
  };
  for (const c of checks(novel)) {
    if (!c.active || (only && !only.includes(c.id))) continue;
    try {
      switch (c.kind) {
        case 'words': case 'phrases': {
          const list = (c.words || c.phrases || []).filter(Boolean).sort((/** @type {any} */ a, /** @type {any} */ b) => b.length - a.length);
          if (!list.length) break;
          const re = new RegExp(`(?<![\\p{L}'’])(?:${list.map(esc).join('|')})(?![\\p{L}'’])`, 'giu');
          for (const m of text.matchAll(re)) push(c, m.index, m[0].length);
          break;
        }
        case 'pairs': {
          const keys = Object.keys(c.pairs || {});
          if (!keys.length) break;
          const re = new RegExp(`(?<![\\p{L}])(?:${keys.map(esc).join('|')})(?![\\p{L}])`, 'giu');
          for (const m of text.matchAll(re)) push(c, m.index, m[0].length, c.pairs[m[0].toLowerCase()] ?? c.pairs[m[0]]);
          break;
        }
        case 'regex': {
          const re = new RegExp(c.pattern, 'gu' + (c.caseInsensitive ? 'i' : ''));
          for (const m of text.matchAll(re)) {
            if (!m[0]) continue;
            push(c, m.index, m[0].length, c.replace != null ? m[0].replace(new RegExp(c.pattern, 'u' + (c.caseInsensitive ? 'i' : '')), c.replace) : undefined);
          }
          break;
        }
        case 'echo': {
          const span = c.param || 25;
          const all = [...text.matchAll(/\p{L}[\p{L}'’]{4,}/gu)].filter(m => !inSkip(m.index) && !isName(m.index, m[0].length)).map(m => ({ w: m[0].toLowerCase(), i: m.index }));
          // no prototype: “constructor” is a word like any other
          /** @type {Record<string, number>} */
          const freq = Object.create(null);
          for (const x of all) freq[x.w] = (freq[x.w] || 0) + 1;
          /** @type {Record<string, number>} */
          const last = Object.create(null);
          all.forEach((x, k) => {
            const before = last[x.w];
            if (STOP.has(x.w) || (freq[x.w] || 0) > 6) return;
            if (before != null && k - before <= span) push(c, x.i, x.w.length);
            last[x.w] = k;
          });
          break;
        }
        case 'starts': {
          const n = c.param || 4;
          const ss = sentences(text).map(x => ({ ...x, w: (x.s.trim().match(/^["“‘']?(\p{L}+)/u) || [])[1]?.toLowerCase() }));
          for (let i = 0; i + n <= ss.length; i++) {
            const w = ss[i]?.w, st = ss[i + n - 1];
            if (w && st && ss.slice(i, i + n).every(x => x.w === w)) { push(c, st.i + st.s.indexOf(st.s.trim()), Math.min(st.s.trim().length, 40)); i += n - 1; }
          }
          break;
        }
        case 'long-sentence': {
          for (const x of sentences(text)) { const wc = (x.s.match(/\S+/g) || []).length; if (wc > (c.param || 40)) push(c, x.i + x.s.indexOf(x.s.trim()), x.s.trim().length); }
          break;
        }
        case 'long-paragraph': {
          for (const m of text.matchAll(/[^\n]+/g)) { if ((m[0].match(/\S+/g) || []).length > (c.param || 110)) push(c, m.index, m[0].length); }
          break;
        }
      }
    } catch { /* a broken custom pattern shouldn't stop the rest */ }
  }
  // Overlaps: keep the heavier flag.
  out.sort((a, b) => a.index - b.index || b.weight - a.weight);
  /** @type {any[]} */
  const kept = [];
  for (const f of out) { const p = kept[kept.length - 1]; if (p && f.index < p.index + p.length && f.check === p.check) continue; kept.push(f); }
  return kept;
}

/** The author fixed or ignored a flag: the check's weight learns. `forever` also mutes this exact text. */
function feedback(/** @type {any} */ novel, /** @type {string} */ checkId, /** @type {any} */ action, /** @type {string} */ excerpt, forever = false) {
  const L = learned(novel);
  const st = (L.checks[checkId] = L.checks[checkId] || { fixed: 0, ignored: 0 });
  if (action === 'fixed') st.fixed++; else st.ignored++;
  if (forever && excerpt) (L.ignoredText = L.ignoredText || {})[`${checkId}|${excerpt.toLowerCase()}`] = true;
  novel.store('style-learning.json', L);
}

/** Everything set to "never flag again", the newest first. @returns {{ check: string, text: string, message: string }[]} */
function muted(/** @type {any} */ novel) {
  const L = learned(novel), says = new Map([...base().checks, ...(L.custom || [])].map(c => [c.id, c.message]));
  return Object.keys(L.ignoredText || {}).reverse().map(k => { const i = k.indexOf('|'), check = k.slice(0, i); return { check, text: k.slice(i + 1), message: says.get(check) || '' }; });
}

/** Flags this text again, and takes back what the check learned from it. */
function unmute(/** @type {any} */ novel, /** @type {string} */ checkId, /** @type {string} */ text) {
  const L = learned(novel), key = `${checkId}|${text}`;
  if (L.ignoredText?.[key]) {
    delete L.ignoredText[key];
    const st = L.checks[checkId];
    if (st?.ignored) st.ignored--;
    novel.store('style-learning.json', L);
  }
  return muted(novel);
}

function toggle(/** @type {any} */ novel, /** @type {string} */ checkId, /** @type {boolean} */ on) {
  const L = learned(novel);
  L.off = (L.off || []).filter((/** @type {any} */ x) => x !== checkId);
  if (!on) L.off.push(checkId);
  novel.store('style-learning.json', L);
}

function resetLearning(/** @type {any} */ novel, /** @type {string=} */ checkId) {
  const L = learned(novel);
  if (checkId) delete L.checks[checkId]; else { L.checks = {}; L.ignoredText = {}; }
  novel.store('style-learning.json', L);
}

/** A custom rule: {id?, category, message, kind: words|phrases|regex, words?, pattern?, replace?, weight} */
function saveCustom(/** @type {any} */ novel, /** @type {any} */ rule) {
  const L = learned(novel);
  if (rule.kind === 'regex') new RegExp(rule.pattern, 'u'); // throws on a bad pattern
  const r = { category: 'My rules', weight: 0.6, ...rule, id: rule.id || 'custom-' + Date.now().toString(36) };
  L.custom = (L.custom || []).filter((/** @type {any} */ c) => c.id !== r.id).concat(r);
  novel.store('style-learning.json', L);
  return r;
}
function removeCustom(/** @type {any} */ novel, /** @type {string} */ id) { const L = learned(novel); L.custom = (L.custom || []).filter((/** @type {any} */ c) => c.id !== id); novel.store('style-learning.json', L); }

/** Rhythm stats for the Style lab and the e-book view. */
function stats(/** @type {string} */ text, /** @type {any} */ ns = {}) {
  const prose = require('./md.cjs').unboxed(text).replace(/^#.*$/gm, '');
  const ss = sentences(prose).map(x => (x.s.match(/\S+/g) || []).length).filter(n => n > 0);
  const paras = prose.split(/\n\s*\n/).filter(p => !/^\s*(\*\s*\*\s*\*|-{3,}|_{3,}|⁂)\s*$/.test(p)).map(p => (p.match(/\S+/g) || []).length).filter(n => n > 0);
  const words = (prose.match(/\S+/g) || []).length;
  const avg = (/** @type {any} */ a) => (a.length ? a.reduce((/** @type {any} */ x, /** @type {any} */ y) => x + y, 0) / a.length : 0);
  const sd = (/** @type {any} */ a) => { const m = avg(a); return a.length ? Math.sqrt(avg(a.map((/** @type {any} */ x) => (x - m) ** 2))) : 0; };
  const dialogue = (prose.match(/["“][^"”]+["”]/g) || []).join(' ').split(/\s+/).length;
  const hist = [0, 0, 0, 0, 0, 0];
  for (const n of ss) { const k = Math.min(5, Math.floor(n / 8)); hist[k] = (hist[k] || 0) + 1; }
  const oneLiners = paras.filter(n => n <= 12).length;
  return {
    words, sentences: ss.length, paragraphs: paras.length,
    avgSentence: +avg(ss).toFixed(1), sdSentence: +sd(ss).toFixed(1), avgParagraph: +avg(paras).toFixed(1),
    dialogueShare: words ? Math.round((dialogue / words) * 100) : 0,
    oneLinerShare: paras.length ? Math.round((oneLiners / paras.length) * 100) : 0,
    histogram: hist, readingMinutes: Math.max(1, Math.round(words / 230)),
    targets: { sentenceMin: ns.sentenceMin, sentenceMax: ns.sentenceMax, oneLinerMin: ns.oneLinerMin, oneLinerMax: ns.oneLinerMax },
  };
}

module.exports = { checks, run, feedback, muted, unmute, toggle, resetLearning, saveCustom, removeCustom, stats, learned, base, ACTIVE, STOP };
