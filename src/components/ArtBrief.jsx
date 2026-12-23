import { useEffect, useState } from 'react';
import { call } from '../api.js';

/** A brief for a human cover designer, as a PDF (ADR 091). @param {{ s: any, set: (p: any) => void, busy: string, run: (what: string, fn: () => Promise<any>) => void, notify: any }} props */
export default function ArtBrief({ s, set, busy, run, notify }) {
  const [cast, setCast] = useState(/** @type {any[]} */ ([]));
  useEffect(() => { call('images.cast').then(setCast).catch(() => {}); }, []);
  const on = s.briefPeople || [];
  return (
    <details data-tour="cover-brief">
      <summary><b>Hire a designer instead</b></summary>
      <p className="small muted">Makes a PDF for a human cover designer: the book, the idea and picture from the left, your colours and the exact sizes. It uses the genre and logline from your plan, nothing else of the story. You send it yourself.</p>
      {cast.length > 0 && <fieldset><legend>Who may be on the cover</legend>{cast.map(c => <label key={c.name} className="check"><input type="checkbox" checked={on.includes(c.name)} onChange={e => set({ briefPeople: e.target.checked ? [...on, c.name] : on.filter((/** @type {string} */ x) => x !== c.name) })} /> {c.name}</label>)}</fieldset>}
      <label>Notes for the designer<textarea rows={3} value={s.briefNotes || ''} onChange={e => set({ briefNotes: e.target.value })} placeholder="Covers you like, what you don't want, deadline, budget" /></label>
      <button disabled={!!busy} onClick={() => run('brief', async () => notify(`Saved ${await call('cover.brief')}.`))}>{busy === 'brief' ? 'Making…' : 'Make the brief'}</button>
    </details>
  );
}
