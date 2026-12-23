// The job dock's Windows side (HANDOFF 8.1): taskbar progress and one notification when a job ends.
// Pure functions over job snapshots (core/jobs.cjs), so they are tested without Electron.

const KIND = { write: 'Writing a chapter', loop: 'Auto-write', plan: 'Planning', map: 'Mapping chapters', revise: 'Revising', agent: 'Claude agent', download: 'Download', image: 'Painting a picture', title3d: 'Making the 3D title', comfy: 'Starting ComfyUI', summary: 'Chapter summary', overnight: 'Overnight run', clip: 'Making a clip' };
const DONE = { write: 'Chapter written', loop: 'Auto-write finished', plan: 'Planning step finished', map: 'Chapter map finished', revise: 'Revision finished', agent: 'Claude agent finished', download: 'Download finished', image: 'Picture painted', comfy: 'ComfyUI is running', summary: 'Chapter summary saved', overnight: 'Overnight run finished', clip: 'Clip made' };

/** @typedef {{ kind: string, status: string, progress?: number, chapters?: unknown[], error?: string, result?: any }} Snap */

/** Arguments for win.setProgressBar (Electron: > 1 is indeterminate, < 0 removes the bar). @param {Snap | null} job */
function taskbarFor(job) {
  if (!job) return { progress: -1, mode: 'none' };
  if (job.status === 'running') return job.progress && job.progress > 0 ? { progress: Math.min(1, job.progress), mode: 'normal' } : { progress: 2, mode: 'indeterminate' };
  if (job.status === 'error') return { progress: 1, mode: 'error' };
  return { progress: -1, mode: 'none' };
}

const cut = (/** @type {string} */ s, n = 200) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * The notification to show when a job goes from running to finished, or null. A cancelled job gets none: the author
 * stopped it. No manuscript text goes into it (HANDOFF 0.4 rule 7); a chapter title and a word count are fine.
 * @param {Snap | null} prev @param {Snap} next
 */
function notificationFor(prev, next) {
  if (!prev || prev.status !== 'running' || next.status === 'running') return null;
  const kind = KIND[/** @type {keyof typeof KIND} */ (next.kind)] || 'A task';
  if (next.status === 'error') return { title: `${kind} stopped with an error`, body: cut(String(next.error || 'Something went wrong.')) };
  if (next.status !== 'done') return null;
  const title = DONE[/** @type {keyof typeof DONE} */ (next.kind)] || `${kind} finished`;
  if (next.kind === 'loop') {
    const n = next.chapters?.length || 0;
    return { title, body: `${n} chapter${n === 1 ? '' : 's'} written. Open Inkwright to review ${n === 1 ? 'it' : 'them'}.` };
  }
  const r = next.result;
  if (r?.title) return { title, body: cut(`${r.title}${r.words ? ` · ${Number(r.words).toLocaleString('en')} words` : ''}. Open Inkwright to review it.`) };
  return { title, body: 'Open Inkwright to see the result.' };
}

module.exports = { taskbarFor, notificationFor, KIND };
