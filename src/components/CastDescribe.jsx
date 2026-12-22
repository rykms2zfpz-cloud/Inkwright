import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * "Fill from a description" (ADR 072): the author's own words go to the AI they pick, and come back as changes to this
 * sheet, one line each with a tick. "Take these" puts them into the sheet being edited; Save still writes it.
 * @param {{ sheet: any, ctx: any, onApply: (changes: any[]) => void, onClose: () => void }} props
 */
export default function CastDescribe({ sheet, ctx, onApply, onClose }) {
  const { ai, settings, job, notify } = ctx;
  const [text, setText] = useState('');
  const [by, setBy] = useState(ai?.claude?.loggedIn ? 'claude' : (settings.ollamaModel || ''));
  const [mine, setMine] = useState(/** @type {string | null} */ (null));   // the job asked for here
  const [off, setOff] = useState(/** @type {Record<string, boolean>} */ ({}));
  const models = ai?.ollama?.models || [];
  const own = mine && job?.id === mine ? job : null;
  const running = own?.status === 'running';
  const result = own?.status === 'done' ? own.result : null;
  useEffect(() => { if (own?.status === 'error') notify(own.error, 'error'); }, [own?.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ask = () => { setOff({}); call('cast.describe', { sheet, text, by }).then(j => setMine(j.id)).catch(e => notify(e.message, 'error')); };
  const taken = (result?.changes || []).filter((/** @type {any} */ c) => !off[c.id]);
  return (
    <section className="panel cast-describe" aria-label="Fill from a description">
      <header className="row"><b className="grow">Fill from a description</b><button className="icon small" aria-label="Close" onClick={onClose}>×</button></header>
      <label>Describe {sheet.name} in your own words
        <textarea rows={5} maxLength={6000} value={text} onChange={e => setText(e.target.value)} placeholder="Age, race, body, look, strengths and weaknesses. For example: a half-elf of 38, tall and lean, with copper hair and long ears." />
      </label>
      <div className="row wrap">
        <label>Who reads it
          <select value={by} onChange={e => setBy(e.target.value)} aria-label="Who reads the description">
            <option value="claude" disabled={!ai?.claude?.loggedIn}>Claude{ai?.claude?.loggedIn ? '' : ' (sign in first)'}</option>
            {models.map((/** @type {string} */ m) => <option key={m} value={m}>{m} (on this PC)</option>)}
          </select>
        </label>
        {running ? <button onClick={() => call('job.cancel')}>Stop</button>
          : <button className={result ? '' : 'primary'} disabled={!text.trim() || !by || job?.status === 'running'} onClick={ask}>{result ? 'Read it again' : 'Fill the sheet'}</button>}
        {running && <span className="muted small" role="status"><span className="spinner" /> {own.stage}</span>}
        {!running && job?.status === 'running' && <span className="small warn" role="status">Waiting for another task to finish.</span>}
      </div>
      {result && <div className="cast-changes" role="group" aria-label="Proposed changes">
        {result.changes.length ? <p className="small">Untick what you don&apos;t want. Your sheet changes when you press the button below, and is written when you save.</p>
          : <p className="small">The sheet already says all of this.</p>}
        {result.changes.map((/** @type {any} */ c) => (
          <label key={c.id} className="setup-change">
            <input type="checkbox" checked={!off[c.id]} onChange={e => setOff({ ...off, [c.id]: !e.target.checked })} />
            <span><b>{c.title}</b>{c.now && <span><span className="muted">Now:</span> {c.now}</span>}<span><span className="muted">{c.now ? 'New:' : 'Add:'}</span> {c.next}</span></span>
          </label>
        ))}
        {result.leftOut.length > 0 && <p className="small muted">Left out, because Inkwright doesn&apos;t know it: {result.leftOut.join(', ')}.</p>}
        {result.changes.length > 0 && <button className="primary" disabled={!taken.length} onClick={() => onApply(taken)}>Take {taken.length === result.changes.length ? 'all' : 'these'} ({taken.length})</button>}
      </div>}
    </section>
  );
}
