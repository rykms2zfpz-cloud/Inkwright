import { useEffect, useState } from 'react';
import { call } from '../api.js';
import OwnSection from './OwnSection.jsx';

/**
 * Extra sections of the Story Bible for the genre and the tropes (ADR 171). Inkwright marks what fits the story; only a
 * tick switches something on, and nothing is written into the Story Bible here.
 * @param {{ bp?: any, onChange?: () => void }} props `bp`: the story setup as it stands on the page; without it (in the export) the saved one counts
 */
export default function BibleModules({ bp, onChange }) {
  const [list, setList] = useState(/** @type {any[]} */ ([]));
  const [err, setErr] = useState('');
  const [form, setForm] = useState(/** @type {any} */ (null));   // the author's own section, while they write it
  const load = () => call('bible.modules', bp).then(l => { setList(l); setErr(''); }, e => setErr(e.message));
  useEffect(() => { load(); }, [bp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (/** @type {string} */ id, /** @type {any} */ o) => call('bible.module', id, o).then(load).then(() => onChange?.(), e => setErr(e.message));
  const near = list.filter(m => m.fits || m.on || m.rests || m.goesWith || m.mine), others = list.filter(m => !near.includes(m));
  const row = (/** @type {any} */ m) => <Module key={m.id} m={m} set={set} onEdit={m.mine && (() => setForm({ id: m.id, ...m.mine }))} />;
  const rows = <>
    {err && <p className="warn small" role="alert">{err}</p>}
    {near.map(row)}
    {others.length > 0 && <details><summary>Sections for other kinds of stories ({others.length})</summary>{others.map(row)}</details>}
    {form ? <OwnSection key={form.id || 'new'} start={form} on={!!list.find(m => m.id === form.id)?.on} onDone={changed => { setForm(null); if (changed) load().then(() => onChange?.()); }} />
      : <button type="button" className="link small" onClick={() => setForm({ title: '', lines: [] })}>Make your own section…</button>}
  </>;
  if (!bp) {
    const on = list.filter(m => m.on).map(m => m.title), fits = near.filter(m => !m.on && m.fits).length;
    return (
      <details className="bible-modules">
        <summary><b>Sections for your genre</b>{on.length > 0 && `: ${on.join(', ')}`}{fits > 0 && <span className="tag">{fits} more fit your story</span>}</summary>
        <p className="small">What you tick is added to the list below as questions. Nothing is written before you press Export. If you untick something that is in your Story Bible already, it stays there and rests.</p>
        {rows}
      </details>
    );
  }
  return (
    <fieldset className="bible-modules">
      <legend>Your Story Bible will contain</legend>
      <p className="small">The 16 usual sections, and what you tick here. {near.length ? 'What fits your story is marked.' : 'Nothing extra is needed for your genre.'} When the plan is ready, “Export to Story Bible” adds them. You can change this there too.</p>
      {rows}
    </fieldset>
  );
}

/** One module: its switch, what it adds, and more of it. @param {{ m: any, set: (id: string, o: any) => void, onEdit?: () => void }} props `onEdit`: only for the author's own */
function Module({ m, set, onEdit }) {
  return (
    <div className="bible-module">
      <label className="setup-change">
        <input type="checkbox" checked={m.on} onChange={e => set(m.id, { on: e.target.checked })} />
        <span className="grow"><b>{m.title}</b>{m.fits && <span className="tag">fits your story</span>}{!m.fits && m.goesWith && <span className="tag">goes well with it</span>}<span className="muted">{m.summary}</span>{m.rests && <span className="small">Rests{m.since > 0 && ` since chapter ${m.since}`}. What you wrote is still in your Story Bible, but no AI reads it. Tick it to wake it up.</span>}</span>
      </label>
      {onEdit && <button type="button" className="link small own-edit" aria-label={`Change your section ${m.title}`} onClick={onEdit}>Change…</button>}
      {m.on && <div className="small bible-adds">
        <p>Adds: {m.adds.join('; ')}.{m.follows.length > 0 && ` Followed from chapter to chapter: ${m.follows.join(', ')}.`}</p>
        {m.newer && <p>This version of Inkwright has more questions here. You find them in the list below.</p>}
        {m.clash.length > 0 && <p className="warn">This doesn’t go well with {m.clash.join(' and ')}. You can keep both if your story needs it.</p>}
        {m.more && <label className="row"><input type="checkbox" checked={m.full} onChange={e => set(m.id, { full: e.target.checked })} /> Ask for everything, not only the basics<span className="sr-only"> ({m.title})</span></label>}
      </div>}
    </div>
  );
}

/** Sections the author ticked in the setup, and which are not in the Story Bible yet. @param {{ onExport: () => void }} props */
export function ModulesWaiting({ onExport }) {
  const [names, setNames] = useState(/** @type {string[]} */ ([]));
  useEffect(() => { call('bible.modules').then(l => setNames(l.filter((/** @type {any} */ m) => m.waiting).map((/** @type {any} */ m) => m.title)), () => {}); }, []);
  if (!names.length) return null;
  return <div className="card inset row wrap"><span className="grow">You chose extra sections for your Story Bible: <b>{names.join(', ')}</b>. They are not in it yet.</span><button onClick={onExport}>Add them…</button></div>;
}
