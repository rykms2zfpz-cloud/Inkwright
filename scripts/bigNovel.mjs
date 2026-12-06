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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: node scripts/bigNovel.mjs <folder>'); process.exit(1); }
  console.log(`${bigNovel(dir).toLocaleString('en')} words in ${dir}`);
}
