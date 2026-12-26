import { useState } from 'react';
import { call } from '../api.js';
import { ChapterDoor, Named } from './Door.jsx';

/** @typedef {{ key: string, module: string, title: string, label: string, secret: boolean, value: string, since: number, options?: string[] }} Row */
/** @typedef {{ on: boolean, rows: Row[], pending: { id: string, label: string, options?: string[] }[], problems: { id: string, chapter: number, message: string, quote: string }[] }} View */

/** What the AI found in the chapters that goes against the author's sections. @param {{ problems: View['problems'], run: (p: Promise<any>) => any }} props */
export function SectionProblems({ problems, run }) {
  if (!problems.length) return null;
  return (
    <div role="group" aria-label="Against your genre sections">
      <p className="small">These may go against your genre sections. You decide.</p>
      <ul className="cont-issues">{problems.map(p => (
        <li key={p.id} className="warn"><ChapterDoor number={p.chapter}>ch {p.chapter}</ChapterDoor>: <Named>{p.message}</Named>
          <div className="muted small">“{p.quote}”</div>
          <button className="small" aria-label={`Fine as it is: ${p.message}`} onClick={() => run(call('sections.fine', p.chapter, p.id))}>Fine as it is</button>
        </li>))}</ul>
    </div>
  );
}

/** One line set by hand. @param {{ row: Row, last: number, onSave: (o: { key: string, to: string, chapter: number }) => void, onClose: () => void }} props */
function Change({ row, last, onSave, onClose }) {
  const [to, setTo] = useState(row.value), [chapter, setChapter] = useState(String(last));
  return (
    <form className="row small wrap" onSubmit={e => { e.preventDefault(); onSave({ key: row.key, to, chapter: Number(chapter) }); }}>
      <label>Now{' '}{row.options ? <select autoFocus value={to} onChange={e => setTo(e.target.value)}>{row.options.map(o => <option key={o}>{o}</option>)}</select>
        : <input type="text" autoFocus maxLength={300} value={to} onChange={e => setTo(e.target.value)} />}</label>
      <label>from chapter{' '}<input type="number" min={1} value={chapter} onChange={e => setChapter(e.target.value)} /></label>
      <button className="primary small">Save</button><button type="button" className="small" onClick={onClose}>Cancel</button>
    </form>
  );
}

/**
 * How the lines of the genre sections stand in a chapter, and the author's own word (ADR 171).
 * @param {{ view: View, chapters: number, at: number | null, setAt: (n: number | null) => void, run: (p: Promise<any>) => any }} props `at`: the chapter that is looked at; null: now
 */
export default function SectionState({ view, chapters, at, setAt, run }) {
  const [edit, setEdit] = useState('');
  if (!view.rows.length) return null;
  const groups = [...new Set(view.rows.map(r => r.title))];
  return (
    <details className="small section-state">
      <summary>Your genre sections ({view.rows.length})</summary>
      {chapters > 0 && <label className="row small">How things stand after chapter <input type="number" min={1} max={chapters} value={at ?? chapters}
        onChange={e => { const n = Math.floor(Number(e.target.value)); setAt(n >= 1 && n < chapters ? n : null); }} /></label>}
      {groups.map(g => (
        <table key={g} className="ledger"><caption>{g}</caption><tbody>{view.rows.filter(r => r.title === g).map(r => (
          <tr key={r.key}>
            <th scope="row">{r.label}{r.secret && <span className="tag">secret</span>}</th>
            <td>{edit === r.key ? <Change row={r} last={Math.max(1, at ?? chapters)} onClose={() => setEdit('')} onSave={o => run(call('sections.set', o).then(() => setEdit('')))} />
              : <>{r.value || <span className="muted">not said yet</span>}{r.since > 0 && <span className="muted"> since <ChapterDoor number={r.since}>ch {r.since}</ChapterDoor></span>}</>}</td>
            <td>{edit !== r.key && <button className="link small" aria-label={`Change ${r.label}`} onClick={() => setEdit(r.key)}>Change</button>}</td>
          </tr>))}</tbody></table>))}
      <p className="muted small">After each chapter the AI proposes what changed here. It counts when you approve it, or when you set it yourself.</p>
    </details>
  );
}
