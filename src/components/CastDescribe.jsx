import { useEffect, useState } from 'react';
import { call } from '../api.js';
import SheetChanges from './SheetChanges.jsx';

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
  const models = ai?.ollama?.models || [];
  const own = mine && job?.id === mine ? job : null;
  const running = own?.status === 'running';
  const result = own?.status === 'done' ? own.result : null;
  useEffect(() => { if (own?.status === 'error') notify(own.error, 'error'); }, [own?.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ask = () => { call('cast.describe', { sheet, text, by }).then(j => setMine(j.id)).catch(e => notify(e.message, 'error')); };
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
        <SheetChanges key={own?.id} changes={result.changes} onApply={onApply}>
          {result.leftOut.length > 0 && <p className="small muted">Left out, because Inkwright doesn&apos;t know it: {result.leftOut.join(', ')}.</p>}
        </SheetChanges>
      </div>}
    </section>
  );
}
