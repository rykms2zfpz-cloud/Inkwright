// The page a novel opens with (ADR 155): where the author stopped, what waits for them, and one suggested next step.
// It only reads what other pages keep and never calls a model.
const DAY = 86400000;
const NIGHT = 3 * DAY;   // how long a finished run is still news

/** @typedef {{ open: string } | { page: string, ask?: any }} Go where a line leads: a chapter in Write, or a page (and what it shows) */
/** @typedef {{ label: string, why: string, go: Go }} Step */

/** The chapter the author last wrote on: by hand, here or in another program. @param {any} novel @param {{ path: string, title: string, words: number }[]} chapters */
function carry(novel, chapters) {
  const at = new Map(chapters.map((c, i) => [c.path, i]));
  const v = [...novel.versions()].reverse().find((/** @type {any} */ x) => ['edit', 'external'].includes(x.kind) && at.has(x.path));
  const i = v ? /** @type {number} */ (at.get(v.path)) : chapters.length - 1;
  return i < 0 ? null : { path: chapters[i].path, number: i + 1, title: chapters[i].title, words: chapters[i].words, when: v ? String(v.date) : '' };
}

/** The last overnight run, while it is news. @param {any} novel @param {number} now */
function night(novel, now) {
  const O = require('./overnight.cjs'), r = O.load(novel);
  if (!r) return null;
  const resumable = O.needsResume(novel), at = Date.parse(r.updated || r.started || '');
  if (!resumable && !(now - at < NIGHT)) return null;
  const bad = [...(r.events || [])].reverse().find((/** @type {any} */ e) => e.level === 'error' || e.level === 'warn');
  return { written: (r.done || []).length, asked: Number(r.chapters) || 0, when: String(r.updated || r.started || ''), resumable, trouble: (r.done || []).length < r.chapters && bad ? String(bad.msg) : '' };
}

/** The release plan, once the author uses it. @param {any} novel */
function release(novel) {
  if (!novel.load('schedule.json', null)?.posted && !novel.load('schedule.json', null)?.days) return null;
  const p = require('./publish.cjs').plan(novel);
  return { ready: p.buffer, weeks: p.bufferWeeks, posted: p.posted.length, next: p.nextRelease?.date ? { path: p.nextRelease.path, title: p.nextRelease.name, date: p.nextRelease.date } : null };
}

/**
 * One step, not a list: what is stuck without the author comes first, then what is due, then writing on.
 * @param {any} t the rest of the page @param {{ planned: boolean, outlined: number, local: string }} o local: today's date @returns {Step}
 */
function nextStep(t, { planned, outlined, local }) {
  const left = t.drafts.filter((/** @type {any} */ d) => d.pending), first = left[0] || t.drafts[0];
  if (!t.carry && !first) return planned ? { label: 'Write the first chapter', why: 'Your plan is ready and there is no chapter yet.', go: { page: 'write' } } : { label: 'Plan the story', why: 'There is no chapter yet. A few questions are enough to start.', go: { page: 'plan' } };
  if (first) return { label: `Review “${first.title}”`, why: t.drafts.length > 1 ? `${t.drafts.length} drafts wait for you, and each goes on from the one before it. This is the first.` : 'The draft waits for you before it becomes a chapter.', go: { page: 'write', ask: { draft: first.id } } };
  if (t.release && t.release.posted && !t.release.ready) return { label: 'Write the next chapter', why: 'Every chapter is posted, so nothing is ready for the next release.', go: { page: 'write' } };
  if (t.release?.next?.date === local && t.release.posted) return { label: `Post “${t.release.next.title}”`, why: 'It is planned for today.', go: { page: 'publish' } };
  if (t.checks.numbers) return { label: 'Check what changed in the story', why: `${t.checks.numbers} change${t.checks.numbers === 1 ? '' : 's'} found in your last chapters wait for your yes or no. The writer uses them for the next chapter.`, go: { page: 'write', ask: { tab: 'next' } } };
  if (t.checks.conflicts.length) return { label: 'Look at a contradiction', why: t.checks.conflicts[0].text, go: { page: 'roadmap', ask: { node: t.checks.conflicts[0].node } } };
  if (planned && outlined && outlined <= t.carry.number) return { label: 'Outline the next chapters', why: 'You have written as far as your outline goes.', go: { page: 'outline' } };
  return { label: `Carry on with “${t.carry.title}”`, why: t.carry.when ? 'You wrote here last.' : 'It is your newest chapter.', go: { open: t.carry.path } };
}

/**
 * @param {any} novel
 * @param {{ chapters: { path: string, title: string, words: number }[], issues: { severity: number, text: string, nodes?: string[] }[], planned: boolean, now?: Date }} o issues: the Roadmap's, worst first
 */
function today(novel, { chapters, issues, planned, now = new Date() }) {
  const { localDay } = require('./release.cjs');
  const bad = issues.filter(i => i.severity >= 2), outline = require('./outline.cjs').load(novel);
  const t = {
    carry: carry(novel, chapters),
    drafts: require('./staging.cjs').list(novel).map((/** @type {any} */ d) => ({ id: d.id, title: d.title, words: d.words, pending: d.pending })),
    revisions: require('./chapterRevision.cjs').waiting(novel).map(p => ({ path: p, title: chapters.find(c => c.path === p)?.title || p })),
    checks: { numbers: (require('./continuity.cjs').load(novel).diffs || []).filter((/** @type {any} */ d) => d.status === 'pending').length, conflicts: bad.map(i => ({ text: i.text, node: i.nodes?.[0] || '' })), open: issues.filter(i => i.severity === 1).length },
    release: release(novel),
    night: night(novel, now.getTime()),
  };
  return { ...t, next: nextStep(t, { planned, outlined: Math.max(0, ...(outline?.chapters || []).map((/** @type {any} */ c) => Number(c.number) || 0)), local: localDay(now) }) };
}

module.exports = { today, nextStep };
