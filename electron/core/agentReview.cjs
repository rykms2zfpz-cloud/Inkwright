// Claude agent runs go through review (ADR 033; AGENTS.md rule 1: AI output is never saved without a diff the
// author can reject). The agent works in a temporary copy of the novel's Markdown files, never in the novel folder.
// Afterwards every file it changed, added or removed becomes one change in a review; only accepted changes reach the
// folder, through Novel.write (history step + provenance) or Novel.removeChapter (moves to Deleted, never deletes).
//
// The copy leaves out every file the content firewall would block (flagged explicit chapters, and any file carrying
// their text), so those can't reach Claude even if the deny rules failed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { appError } = require('../storage/atomic.cjs');

const STORE = 'inkwright/agent-review.json';
const PREFIX = 'inkwright-agent-';
const MD = /\.(md|markdown)$/i;
const DAY = 86400000;

/** @typedef {{ id: string, path: string, status: 'changed' | 'added' | 'removed', before: string | null, after: string | null, decision: 'pending' | 'accepted' | 'rejected' }} Change */
/** @typedef {{ id: string, date: string, prompt: string, summary: string, changes: Change[] }} Review */

/** @param {any} novel @returns {Review | null} */
function load(novel) {
  const r = novel.load(STORE, null);
  return r && typeof r === 'object' && Array.isArray(r.changes) ? r : null;
}

/** The open review, if any change in it still waits for a decision. @param {any} novel */
function open(novel) {
  const r = load(novel);
  return r && r.changes.some(c => c.decision === 'pending') ? r : null;
}

/** Every Markdown file under a folder, relative with forward slashes (skips dot folders, like Novel.allMarkdown). @param {string} root */
function listMarkdown(root) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') walk(path.join(d, e.name)); }
      else if (MD.test(e.name)) out.push(path.relative(root, path.join(d, e.name)).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out;
}

/** Copies left behind by a crash are removed after a day. @param {string} base */
function sweep(base) {
  let names;
  try { names = fs.readdirSync(base).filter(n => n.startsWith(PREFIX)); } catch { return; }   // no temp folder: nothing to sweep
  for (const n of names) {
    const p = path.join(base, n);
    try { if (Date.now() - fs.statSync(p).mtimeMs > DAY) fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use or gone: the next sweep tries again */ }
  }
}

/**
 * Makes the working copy. Throws if a review is still open (its "before" texts would no longer match).
 * @param {any} novel @param {{ paths: Set<string>, match: (t: string) => string | null } | null} fw the content firewall
 * @param {string} [base] where copies go (tests)
 * @returns {{ dir: string, files: Record<string, string>, left: string[] }}
 */
function prepare(novel, fw, base = os.tmpdir()) {
  if (open(novel)) throw appError('AGENT_REVIEW_OPEN', 'Review the last Claude agent run first (Accept or Reject its changes), then start a new one.');
  sweep(base);
  const dir = fs.mkdtempSync(path.join(base, PREFIX));
  /** @type {Record<string, string>} */
  const files = {};
  /** @type {string[]} */
  const left = [];
  for (const rel of novel.allMarkdown()) {
    const text = novel.read(rel);
    if (fw && (fw.paths.has(rel) || fw.match(text) != null)) { left.push(rel); continue; }
    const dest = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text, 'utf8');   // a throwaway copy outside the novel, not a novel file
    files[rel] = text;
  }
  return { dir, files, left };
}

/**
 * Compares the copy with what was copied in, stores the review and removes the copy.
 * @param {any} novel @param {{ dir: string, files: Record<string, string>, left?: string[] }} work
 * @param {{ prompt: string, summary: string, chaptersStay?: boolean }} info `chaptersStay`: changes to chapters that exist are left out (ADR 163)
 * @returns {Review & { kept: number }} `kept`: how many chapters were left as they are
 */
function collect(novel, work, { prompt, summary, chaptersStay = false }) {
  /** @type {Change[]} */
  const changes = [];
  const id = () => crypto.randomUUID();
  const skipped = new Set(work.left || []);
  try {
    const after = new Set(listMarkdown(work.dir));
    for (const rel of after) {
      if (skipped.has(rel)) continue;   // never overwrite a file the agent wasn't shown
      const text = fs.readFileSync(path.join(work.dir, ...rel.split('/')), 'utf8');
      if (!(rel in work.files)) changes.push({ id: id(), path: rel, status: 'added', before: null, after: text, decision: 'pending' });
      else if (text !== work.files[rel]) changes.push({ id: id(), path: rel, status: 'changed', before: work.files[rel] ?? null, after: text, decision: 'pending' });
    }
    for (const rel of Object.keys(work.files)) {
      if (!after.has(rel)) changes.push({ id: id(), path: rel, status: 'removed', before: work.files[rel] ?? null, after: null, decision: 'pending' });
    }
  } finally { discard(work); }
  const mine = new Set(chaptersStay ? novel.chapterPaths() : []), kept = changes.filter(c => mine.has(c.path)).length;   // ADR 163
  // A chapter it renamed stays too, so the same text under the new name is not offered as one more chapter.
  const body = (/** @type {string | null} */ t) => String(t || '').replace(/^#.*$/m, '').trim(), renamed = new Set(changes.filter(c => mine.has(c.path) && c.status === 'removed').map(c => body(c.before)));
  if (kept) changes.splice(0, changes.length, ...changes.filter(c => !mine.has(c.path) && !(c.status === 'added' && renamed.has(body(c.after)))));
  changes.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  /** @type {Review} */
  const review = { id: id(), date: new Date().toISOString(), prompt: String(prompt || '').slice(0, 2000), summary: String(summary || '').slice(0, 4000), changes };
  if (changes.length) novel.store(STORE, review);
  return { ...review, kept };
}

/** @param {{ dir: string }} work */
function discard(work) {
  try { fs.rmSync(work.dir, { recursive: true, force: true }); } catch { /* a locked temp copy is swept on a later run */ }
}

/**
 * Accepts or rejects one change. An accepted change is written only if the file is still as the agent saw it,
 * so an edit the author made while the agent worked is never overwritten. The text first passes the age check (ADR 005);
 * a blocked change stays pending. That check can take seconds, so everything is read again after it.
 * @param {any} novel @param {string} changeId @param {'accept' | 'reject'} decision
 * @param {{ text?: string, helper?: (text: string) => Promise<{ minorRisk?: unknown }>, chaptersStay?: boolean }} [o] the local helper model of the age check; `chaptersStay`: “Only point out” is on (ADR 163)
 */
async function decide(novel, changeId, decision, o = {}) {
  // a changed file can be taken in part (ADR 149): then this is the text with only the changes the author took
  const part = (/** @type {Change} */ c) => (c.status === 'changed' && typeof o.text === 'string' ? o.text : c.after);
  if (decision === 'accept') {
    const c = load(novel)?.changes.find(x => x.id === changeId);
    if (o.chaptersStay && c?.decision === 'pending' && c.before != null && novel.chapterPaths().includes(c.path)) throw appError('POINT_OUT', `“Only point out, never rewrite” is on (Settings › Editor), so “${path.posix.basename(c.path)}” stays as it is. Reject this change, or turn the switch off.`);
    const text = c && part(c);
    if (c?.decision === 'pending' && text != null) await require('../ai/minorGate.cjs').textCheck(novel, c.path, text, o);
  }
  const r = load(novel);
  const c = r?.changes.find(x => x.id === changeId);
  if (!r || !c) throw new Error('This change is no longer in the review.');
  if (c.decision !== 'pending') return r;
  if (decision === 'accept') {
    const now = novel.exists(c.path) ? novel.read(c.path) : null;
    if ((now ?? null) !== (c.before ?? null) && !(c.status === 'added' && now === c.after)) {
      throw appError('AGENT_REVIEW_STALE', `“${path.posix.basename(c.path)}” was changed after the Claude agent started, so its change can't be applied safely. Reject it, or copy what you need from the review by hand.`);
    }
    if (c.status === 'removed') novel.removeChapter(c.path);
    else if (c.after != null) novel.write(c.path, part(c), 'claude', 'Changed by the Claude agent, accepted in review', { provenance: { model: 'claude' } });
  }
  c.decision = decision === 'accept' ? 'accepted' : 'rejected';
  novel.store(STORE, r);
  return r;
}

/** Decides every pending change; stops at the first that can't be applied and says which. @param {any} novel @param {'accept' | 'reject'} decision @param {{ helper?: (text: string) => Promise<{ minorRisk?: unknown }>, chaptersStay?: boolean }} [o] */
async function decideAll(novel, decision, o = {}) {
  let r = load(novel);
  for (const c of r?.changes || []) if (c.decision === 'pending') r = await decide(novel, c.id, decision, o);
  return r;
}

/** What the renderer needs. Texts are sent whole: the diff is drawn in the window. @param {any} novel */
function state(novel) {
  const r = load(novel);
  if (!r) return null;
  return { ...r, pending: r.changes.filter(c => c.decision === 'pending').length };
}

module.exports = { STORE, PREFIX, prepare, collect, decide, decideAll, state, open, discard, listMarkdown };
