// The 1M-word test novel for the performance budgets (HANDOFF Part 8.3, Part 11 "1M-word fixture"). Generated, never
// committed: 200 chapters, about 1 million words. Chapter 1 has 15 000 words (the typing budget's long chapter).
// Usage: node scripts/bigNovel.mjs <folder>   (or import { bigNovel } from it)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORDS = ('the lantern swung over quiet harbour while Mara counted boats and gulls cried above grey water '
  + 'her brother waited by ledger stall with cold tea salt rope tar smell drifted from docks '
  + 'she climbed stair toward tower where old mage kept maps of every tide since founding city '
  + 'level rose skill points glowed blue window opened in front of her eyes reading quest accepted').split(' ');

/** A deterministic pseudo-random word stream (same novel every run). */
function words(n, seed) {
  let x = seed >>> 0 || 1;
  const out = [];
  for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; out.push(WORDS[(x >>> 0) % WORDS.length]); }
  return out;
}

/** Markdown of one chapter: paragraphs of 60–120 words, each a sentence or three. */
export function chapterText(title, n, seed) {
  const w = words(n, seed);
  const paras = [];
  for (let i = 0; i < w.length;) {
    const len = 60 + ((i * 7 + seed) % 61);
    const p = w.slice(i, i + len);
    const sentences = [];
    for (let j = 0; j < p.length; j += 12 + (j % 9)) {
      const s = p.slice(j, j + 12 + (j % 9)).join(' ');
      sentences.push(s[0].toUpperCase() + s.slice(1) + '.');
    }
    paras.push(sentences.join(' '));
    i += len;
  }
  return `# ${title}\n\n${paras.join('\n\n')}\n`;
}

/** Writes the novel into `dir` (created if needed) and returns its total word count. */
export function bigNovel(dir, { chapters = 200, words: total = 1_000_000, first = 15_000 } = {}) {
  const ch = path.join(dir, 'Chapters');
  fs.mkdirSync(ch, { recursive: true });
  const rest = Math.round((total - first) / (chapters - 1));
  let sum = 0;
  for (let i = 1; i <= chapters; i++) {
    const n = i === 1 ? first : rest;
    fs.writeFileSync(path.join(ch, `${String(i).padStart(3, '0')} Chapter ${i}.md`), chapterText(`Chapter ${i}`, n, i * 7919));
    sum += n;
  }
  return sum;
}

/** What years of work leave behind next to the chapters: a log, a cast, a roadmap, numbers, who wrote what. @param {string} dir */
export function lifeOf(dir, { people = 60 } = {}) {
  const files = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort(), at = (/** @type {number} */ i) => `Chapters/${files[i]}`;
  const put = (/** @type {string} */ name, /** @type {any} */ v) => { const p = path.join(dir, '.margin', name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };
  const say = (/** @type {number} */ n, /** @type {number} */ seed) => { const t = words(n, seed).join(' '); return `${t[0].toUpperCase()}${t.slice(1)}.`; };
  const name = (/** @type {number} */ i) => `${['Mara', 'Kael', 'Teo', 'Ilse', 'Orla', 'Bran', 'Sena', 'Joss', 'Wren', 'Doma'][i % 10]} ${['Voss', 'Hale', 'Venn', 'Finch', 'Moor', 'Tarn'][Math.floor(i / 10) % 6]}`;
  const id = (/** @type {number} */ i) => name(i).toLowerCase().replace(' ', '-');
  put('chapter-log.json', files.map((_, i) => ({ number: i + 1, path: at(i), title: `Chapter ${i + 1}`, summary: say(60, i + 5), ending: 'hook', threads: [say(6, i + 9)] })));
  for (let i = 0; i < people; i++) put(`inkwright/cast/${id(i)}.json`, { schemaVersion: 1, id: id(i), name: name(i), aliases: [], role: say(3, i + 1), sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: say(40, i + 3) });
  put('inkwright/codex.json', Array.from({ length: people }, (_, i) => ({ id: id(i), sheetId: id(i), name: name(i), kind: 'character', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: say(50, i + 7), progressions: [{ fromChapter: 5 + i, text: say(12, i) }] })));
  const nodes = [...Array.from({ length: people }, (_, i) => ({ id: `c${i}`, kind: 'character', title: name(i), summary: say(20, i), chapter: at(i) })),
    ...files.flatMap((_, i) => [0, 1].map(k => ({ id: `e${i}-${k}`, kind: k && i % 9 === 0 ? 'thread' : 'event', title: say(4, i * 2 + k), summary: say(25, i + k), chapter: at(i) })))];
  put('roadmap.json', { version: 1, nodes, links: files.slice(1).flatMap((_, i) => [{ id: `l${i}`, from: `e${i}-0`, to: `e${i + 1}-0`, kind: 'causes' }, { id: `m${i}`, from: `e${i}-1`, to: `c${i % people}`, kind: 'involves' }]), mapped: Object.fromEntries(files.map((_, i) => [at(i), 'x'])), chapters: {}, cards: [], plan: {}, ignored: [] });
  put('ledger.json', { current: Object.fromEntries(Array.from({ length: people }, (_, i) => [name(i), { Level: 5 + i, Gold: 10 * i }])), items: files.filter((_, i) => i % 5 === 0).map((_, i) => ({ who: name(i % people), item: say(2, i), chapter: `Ch ${i * 5 + 1}` })),
    perChapter: files.map((_, i) => ({ chapter: `Ch ${i + 1}`, changes: `${name(i % people)} · Level: +1; ${name((i + 1) % people)} · Gold: +10`, note: '' })) });
  put('inkwright/provenance.json', { version: 1, chapters: {} });
  fs.writeFileSync(path.join(dir, 'Story Bible.md'), `# Story Bible\n\n${Array.from({ length: people }, (_, i) => `## ${name(i)}\n${say(60, i)}\n`).join('\n')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: node scripts/bigNovel.mjs <folder>'); process.exit(1); }
  const n = bigNovel(dir); lifeOf(dir);
  console.log(`${n.toLocaleString('en')} words in ${dir}`);
}
