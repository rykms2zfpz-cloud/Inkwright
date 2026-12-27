// Voice lab: build a voice profile from sample text (your own chapters, or books you admire as EPUB/TXT/MD/HTML),
// then score any chapter 0–100 against it. Claude/Ollama can also put the voice into words; the active profile's
// description is handed to the writer.
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const llm = require('../ai/llm.cjs');
const { uuid } = require('./novel.cjs');

/** @typedef {InstanceType<typeof import('./novel.cjs').Novel>} Novel */
/** @typedef {ReturnType<typeof features>} Features */
/** @typedef {{ id: string, name: string, created: string, sources: { name: string, words: number }[], features: Features, sample: string, description: string }} Profile */
/** @typedef {{ active: string | null, profiles: Profile[] }} Profiles */

const FUNCTION_WORDS = 'the a an and but or so of to in on at by for with from as into about over after before then than that this these those it its he she they i you we him her them his their my your our not no never just only even still all some any what which who when where while because if though although back down up out again'.split(' ');

/** @param {unknown} h */
function htmlToText(h) {
  return String(h).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, '’').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&mdash;/g, '—').replace(/&hellip;/g, '…')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*(\n\s*)+/g, '\n\n').trim();
}

/** Reads a sample file into plain text. @param {string} file */
async function readSample(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.epub') {
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    const opfPath = (await zip.file('META-INF/container.xml')?.async('string') || '').match(/full-path="([^"]+)"/)?.[1];
    /** @type {string[]} */
    let order = [];
    if (opfPath) {
      const opf = (await zip.file(opfPath)?.async('string')) || '';
      const dir = path.posix.dirname(opfPath);
      /** @type {Record<string, string | undefined>} */
      const items = Object.fromEntries([...opf.matchAll(/<item\b[^>]*>/g)].map(m => [m[0].match(/id="([^"]+)"/)?.[1] ?? '', m[0].match(/href="([^"]+)"/)?.[1]]));
      order = [...opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)].map(m => items[m[1] ?? '']).filter(/** @returns {h is string} */ h => !!h).map(h => (dir === '.' ? h : `${dir}/${h}`));
    }
    if (!order.length) order = Object.keys(zip.files).filter(f => /\.x?html?$/i.test(f)).sort();
    const parts = [];
    for (const f of order) { const z = zip.file(decodeURIComponent(f)); if (z) parts.push(htmlToText(await z.async('string'))); }
    return parts.join('\n\n');
  }
  if (ext === '.html' || ext === '.htm' || ext === '.xhtml') return htmlToText(fs.readFileSync(file, 'utf8'));
  if (ext === '.pdf') throw new Error('PDFs can’t be read directly. Open the PDF, select all text, and paste it as a sample instead.');
  // like Novel.read: with a byte order mark or Windows line endings the front matter would not be found
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#+ .*$/gm, '');
}

/** Measurable fingerprint of a text. @param {unknown} text */
function features(text) {
  const t = require('./md.cjs').unboxed(String(text));
  const words = t.match(/\p{L}[\p{L}'’-]*/gu) || [];
  const n = Math.max(1, words.length);
  const sents = t.split(/(?<=[.!?…])["”’)]*\s+/).map(s => (s.match(/\S+/g) || []).length).filter(x => x > 0);
  const paras = t.split(/\n\s*\n/).map(p => (p.match(/\S+/g) || []).length).filter(x => x > 0);
  /** @param {number[]} a */
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  /** @param {number[]} a */
  const sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); };
  /** @param {RegExp} re */
  const per1k = re => ((t.match(re) || []).length / n) * 1000;
  const dialogue = (t.match(/["“][^"”\n]*["”]/g) || []).join(' ').match(/\S+/g)?.length || 0;
  const lower = words.map(w => w.toLowerCase());
  /** @type {Record<string, number>} */
  const fw = {};
  for (const w of FUNCTION_WORDS) fw[w] = 0;
  for (const w of lower) if (w in fw) fw[w] = (fw[w] ?? 0) + 1;
  for (const w of FUNCTION_WORDS) fw[w] = ((fw[w] ?? 0) / n) * 1000;
  return {
    words: words.length,
    sentenceAvg: avg(sents), sentenceSd: sd(sents), paragraphAvg: avg(paras),
    oneLiners: paras.length ? (paras.filter(x => x <= 12).length / paras.length) * 100 : 0,
    dialogue: (dialogue / n) * 100,
    adverbs: per1k(/\b\p{L}{3,}ly\b/giu), commas: sents.length ? (t.match(/,/g) || []).length / sents.length : 0,
    dashes: per1k(/—/g), semicolons: per1k(/;/g), questions: per1k(/\?/g), exclaims: per1k(/!/g),
    wordLength: lower.length ? lower.reduce((a, w) => a + w.length, 0) / lower.length : 0,
    vocabulary: lower.length ? (new Set(lower.slice(0, 5000)).size / Math.min(5000, lower.length)) * 100 : 0,
    fw,
  };
}

// How far apart two values may be before the score drops to 0 for that trait.
/** @type {[Exclude<keyof Features, 'fw'>, string, number, string][]} [key, label, tolerance, unit] */
const TRAITS = [
  ['sentenceAvg', 'Sentence length', 8, 'words per sentence'], ['sentenceSd', 'Sentence variety', 6, 'spread'], ['paragraphAvg', 'Paragraph length', 30, 'words'],
  ['oneLiners', 'One-line paragraphs', 25, '%'], ['dialogue', 'Dialogue share', 25, '%'], ['adverbs', '-ly adverbs', 12, 'per 1000 words'],
  ['commas', 'Commas per sentence', 1.2, ''], ['dashes', 'Em dashes', 6, 'per 1000'], ['semicolons', 'Semicolons', 3, 'per 1000'],
  ['questions', 'Questions', 8, 'per 1000'], ['exclaims', 'Exclamations', 6, 'per 1000'], ['wordLength', 'Word length', 0.6, 'letters'], ['vocabulary', 'Vocabulary range', 15, '%'],
];

/** @param {Record<string, number>} a @param {Record<string, number>} b */
function cosine(a, b) {
  let d = 0, x = 0, y = 0;
  for (const [k, v] of Object.entries(a)) { d += v * (b[k] || 0); x += v ** 2; y += (b[k] || 0) ** 2; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}

/** 0–100 match plus the traits furthest off, with which way to move. @param {{ features: Features }} profile @param {string} text */
function compare(profile, text) {
  const f = features(text);
  const p = profile.features;
  const traits = TRAITS.map(([k, label, tol, unit]) => {
    const diff = f[k] - p[k];
    return { key: k, label, unit, you: +f[k].toFixed(1), target: +p[k].toFixed(1), score: Math.max(0, 1 - Math.abs(diff) / tol), direction: diff > 0 ? 'less' : 'more' };
  });
  const fwScore = Math.max(0, (cosine(f.fw, p.fw) - 0.75) / 0.25);
  const score = Math.round(((traits.reduce((a, t) => a + t.score, 0) + fwScore * 3) / (traits.length + 3)) * 100);
  return { score, words: f.words, functionWords: Math.round(fwScore * 100), traits: traits.sort((a, b) => a.score - b.score) };
}

// Margin on the Mac keeps its own profiles, a plain list with other measures, under the same name. Such a file is never written
// here: Inkwright's profiles of that novel stand in a file of their own (ADR 172).
const SHARED = 'voice-profiles.json', OWN = 'inkwright/voice-profiles.json';
/** @param {Novel} novel @returns {{ name: string, value: Profiles }} */
function place(novel) {
  const own = novel.load(OWN, null);
  if (own) return { name: OWN, value: own };
  const shared = novel.load(SHARED, null);
  const ours = !shared || (!Array.isArray(shared) && Array.isArray(shared.profiles));
  return { name: ours ? SHARED : OWN, value: (ours && shared) || { active: null, profiles: [] } };
}
/** @param {Novel} novel @returns {Profiles} */
function profiles(novel) { return place(novel).value; }
/** @param {Novel} novel @param {Profiles} v */
function saveProfiles(novel, v) { novel.store(place(novel).name, v); }

/** sources: [{name, text}] @param {Novel} novel @param {string} name @param {{ name: string, text: string }[]} sources */
function create(novel, name, sources) {
  const all = sources.map(s => s.text).join('\n\n');
  if ((all.match(/\S+/g) || []).length < 1500) throw new Error('Give the voice at least 1,500 words of sample text (more is better: 10,000+).');
  const v = profiles(novel);
  const p = { id: uuid(), name: name || 'Voice', created: new Date().toISOString(), sources: sources.map(s => ({ name: s.name, words: (s.text.match(/\S+/g) || []).length })),
    features: features(all), sample: all.slice(0, 60000), description: '' };
  /** @type {Profile} */
  const created = p;
  v.profiles.push(created);
  if (!v.active) v.active = p.id;
  saveProfiles(novel, v);
  return p;
}

/** @param {Novel} novel @param {string} id */
async function describe(novel, id, /** @type {{ signal?: AbortSignal, onToken?: (t: string) => void, onProgress?: (p: any) => void }} */ { signal, onToken } = {}) {
  const v = profiles(novel);
  const p = v.profiles.find(x => x.id === id);
  if (!p) throw new Error('No such voice profile.');
  const sample = p.sample.slice(0, 40000);
  const r = await llm.complete({ guard: { purpose: 'voice.describe' }, kind: 'chat', ...(signal ? { signal } : {}), ...(onToken ? { onToken } : {}),
    system: 'You are a prose stylist. You describe an author\'s voice so another writer can reproduce it. Be concrete: sentence rhythm, paragraphing, diction, how dialogue is tagged, how interiority is rendered, humour, imagery habits, what the voice avoids. No praise, no generic adjectives. Under 350 words, as a bulleted list of instructions in the imperative.',
    prompt: `Describe the voice of this sample as instructions for a writer.\n\n"""\n${sample}\n"""` });
  p.description = String(r.value).trim();
  saveProfiles(novel, v);
  return p;
}

/** @param {Novel} novel @param {string} id */
function setActive(novel, id) { const v = profiles(novel); v.active = id; saveProfiles(novel, v); }
/** @param {Novel} novel @param {string} id */
function remove(novel, id) { const v = profiles(novel); v.profiles = v.profiles.filter(p => p.id !== id); if (v.active === id) v.active = v.profiles[0]?.id || null; saveProfiles(novel, v); }
/** @param {Novel} novel */
function active(novel) { const v = profiles(novel); return v.profiles.find(p => p.id === v.active) || null; }
/** @param {Novel} novel */
function summary(novel) { const v = profiles(novel); return { active: v.active, profiles: v.profiles.map(({ sample, ...p }) => p) }; }

module.exports = { profiles, readSample, features, compare, create, describe, setActive, remove, active, summary, htmlToText };
