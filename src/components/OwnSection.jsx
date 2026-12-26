import { useState } from 'react';
import { call } from '../api.js';

const EMPTY = { label: '', ask: '', about: 'section', secret: false, tracked: false };

/**
 * A Story Bible section of the author's own (ADR 171): a name and the lines it asks for.
 * @param {{ start: { id?: string, title: string, lines: any[] }, on: boolean, onDone: (changed: boolean) => void }} props `on`: it is switched on now
 */
export default function OwnSection({ start, on, onDone }) {
  const [title, setTitle] = useState(start.title);
  const [lines, setLines] = useState(/** @type {any[]} */ (start.lines.length ? start.lines : [EMPTY]));
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const put = (/** @type {number} */ i, /** @type {any} */ x) => setLines(lines.map((l, k) => (k === i ? { ...l, ...x } : l)));
  const run = (/** @type {Promise<any>} */ p) => p.then(() => onDone(true), e => setErr(e.message));
  return (
    <div className="own-section" role="group" aria-label="Your own section">
      <label>Name of the section<input type="text" autoFocus maxLength={60} value={title} placeholder="The city’s moods" onChange={e => setTitle(e.target.value)} /></label>
      {lines.map((l, i) => (
        <div key={i} className="own-line" role="group" aria-label={`Line ${i + 1}`}>
          <div className="grid2">
            <label>What is it called?<input type="text" maxLength={60} value={l.label} placeholder="Mood" onChange={e => put(i, { label: e.target.value })} /></label>
            <label>What should it say?<input type="text" maxLength={155} value={l.ask} placeholder="how does the city feel this year?" onChange={e => put(i, { ask: e.target.value })} /></label>
          </div>
          <div className="row wrap">
            <label>It is about <select value={l.about} onChange={e => put(i, { about: e.target.value })}><option value="section">the story</option><option value="hero">your hero</option><option value="others">everyone but your hero</option><option value="all">every character</option></select></label>
            <label className="row"><input type="checkbox" checked={!!l.secret} onChange={e => put(i, { secret: e.target.checked })} /> Secret: never told to the writer</label>
            <label className="row"><input type="checkbox" checked={!!l.tracked} onChange={e => put(i, { tracked: e.target.checked })} /> Changes during the story</label>
            {lines.length > 1 && <button type="button" className="link small" aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.filter((_, k) => k !== i))}>Remove</button>}
          </div>
        </div>
      ))}
      <button type="button" className="link small" onClick={() => setLines([...lines, EMPTY])}>Add a line</button>
      {err && <p className="warn small" role="alert">{err}</p>}
      <div className="row wrap">
        <button type="button" className="primary small" onClick={() => run(call('bible.ownSection', { id: start.id, title, lines }))}>Save the section</button>
        <button type="button" className="small" onClick={() => onDone(false)}>Cancel</button>
        {start.id && !on && (sure ? <button type="button" className="small danger" onClick={() => run(call('bible.removeSection', start.id))}>Really delete it</button> : <button type="button" className="small" onClick={() => setSure(true)}>Delete…</button>)}
      </div>
      {start.id && <p className="small muted">{on ? 'To delete it, untick it first.' : 'Deleting takes away the section here. What you wrote stays in your Story Bible.'}</p>}
    </div>
  );
}
