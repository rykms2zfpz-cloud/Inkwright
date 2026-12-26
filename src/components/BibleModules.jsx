import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * Extra sections of the Story Bible for the genre and the tropes (ADR 171). Inkwright marks what fits the story; only a
 * tick switches something on, and nothing is written into the Story Bible here.
 * @param {{ bp?: any, onChange?: () => void }} props `bp`: the story setup as it stands on the page; without it the saved one counts
 */
export default function BibleModules({ bp, onChange }) {
  const [list, setList] = useState(/** @type {any[]} */ ([]));
  const [err, setErr] = useState('');
  const load = () => call('bible.modules', bp).then(l => { setList(l); setErr(''); }, e => setErr(e.message));
  useEffect(() => { load(); }, [bp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (/** @type {string} */ id, /** @type {any} */ o) => call('bible.module', id, o).then(load).then(() => onChange?.(), e => setErr(e.message));
  const near = list.filter(m => m.fits || m.on || m.goesWith), others = list.filter(m => !near.includes(m));
  const row = (/** @type {any} */ m) => <Module key={m.id} m={m} set={set} />;
  return (
    <fieldset className="bible-modules" data-tour="bible-modules">
      <legend>Your Story Bible will contain</legend>
      <p className="small">The 16 usual sections, and what you tick here. {near.length ? 'What fits your story is marked.' : 'Nothing extra is needed for your genre.'} You can change this later under “Export to Story Bible”.</p>
      {err && <p className="warn small" role="alert">{err}</p>}
      {near.map(row)}
      {others.length > 0 && <details><summary>Sections for other kinds of stories ({others.length})</summary>{others.map(row)}</details>}
    </fieldset>
  );
}

/** One module: its switch, what it adds, and more of it. @param {{ m: any, set: (id: string, o: any) => void }} props */
function Module({ m, set }) {
  return (
    <div className="bible-module">
      <label className="setup-change">
        <input type="checkbox" checked={m.on} onChange={e => set(m.id, { on: e.target.checked })} />
        <span className="grow"><b>{m.title}</b>{m.fits && <span className="tag">fits your story</span>}{!m.fits && m.goesWith && <span className="tag">goes well with it</span>}<span className="muted">{m.summary}</span></span>
      </label>
      {m.on && <div className="small bible-adds">
        <p>Adds: {m.adds.join('; ')}.{m.follows.length > 0 && ` Followed from chapter to chapter: ${m.follows.join(', ')}.`}</p>
        {m.clash.length > 0 && <p className="warn">This doesn’t go well with {m.clash.join(' and ')}. You can keep both if your story needs it.</p>}
        {m.more && <label className="row"><input type="checkbox" checked={m.full} onChange={e => set(m.id, { full: e.target.checked })} /> Ask for everything, not only the basics<span className="sr-only"> ({m.title})</span></label>}
      </div>}
    </div>
  );
}
