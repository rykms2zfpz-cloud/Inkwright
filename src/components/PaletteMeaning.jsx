import { useEffect, useRef, useState } from 'react';

/**
 * Has the job just ended well? A short one can be over before this line has seen it run: then it is news because it is ours.
 * @param {string} before "id status" as last seen @param {any} job @param {string | null} mine the id of the job started here
 */
export const isNews = (before, job, mine) => job?.status === 'done' && before !== `${job.id} done` && (before === `${job.id} running` || job.id === mine);

/**
 * The line under the search by meaning (ADR 146): what was found, or what is missing first and the button for it. The
 * model and the first reading of the novel come only when the author asks for them; afterwards the search goes on by itself.
 * @param {{ r: any, jobs: any[], again: () => void, onLearn?: () => Promise<any>, onModel?: (model: string) => Promise<any> }} props
 */
export default function PaletteMeaning({ r, jobs, again, onLearn, onModel }) {
  const [mine, setMine] = useState(/** @type {string | null} */ (null)), [error, setError] = useState('');
  const kind = r.state === 'model' ? 'download' : 'meaning';
  const job = jobs.find(j => j && (mine ? j.id === mine : r.state === 'reading' && j.kind === kind && j.status === 'running'));
  const last = useRef('');
  useEffect(() => {   // done: search again; stopped or failed: the button comes back
    const key = job ? `${job.id} ${job.status}` : '', before = last.current; last.current = key;
    if (isNews(before, job, mine)) again();
  }, [job?.id, job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const start = async (/** @type {(() => Promise<any>) | undefined} */ run) => { setError(''); try { setMine((await run?.())?.id || null); } catch (e) { setError(/** @type {any} */ (e)?.message || 'That did not work.'); } };
  const n = (r.unread || 0).toLocaleString('en-US'), some = `${n} ${r.unread === 1 ? 'passage' : 'passages'}`;
  if (job?.status === 'running') return <p className="palette-note" role="status">{job.stage}{job.progress > 0 && !/%|\d of /.test(job.stage) ? ` ${Math.round(job.progress * 100)}%` : ''} You can close this and go on writing.</p>;
  const say = {
    asking: 'Looking for passages that mean this…', reading: 'The novel is being read for this search…', empty: 'There is no text to search yet.',
    off: 'Search by meaning needs Ollama, and it is not running. Start it, or set it up under Settings.',
    remote: 'Search by meaning reads the whole novel, so it only works with an Ollama on this PC. Yours runs on another one.',
    failed: `The search by meaning did not work. ${r.why || ''}`,
    model: `For this, a small model reads your novel on this PC. It is a download of ${r.mb} MB, once.`,
    new: `The model has to read your novel once (${some}). Nothing leaves this PC.`,
    found: `The nearest passages, best first. They need not fit.${r.unread ? ` ${some} ${r.unread === 1 ? 'is' : 'are'} new and not read yet. That happens by itself in a quiet moment, or now:` : ''}`,
  }[/** @type {string} */ (r.state)];
  return (
    <div className="palette-note" role="status">
      <span>{error || say}</span>
      {r.state === 'model' && <button onClick={() => start(() => /** @type {any} */ (onModel)(r.model))}>Download the model</button>}
      {(r.state === 'new' || (r.state === 'found' && r.unread > 0)) && <button onClick={() => start(onLearn)}>{r.state === 'new' ? 'Read my novel' : 'Read them'}</button>}
      {(r.state === 'failed' || r.state === 'off') && <button onClick={again}>Try again</button>}
    </div>
  );
}
