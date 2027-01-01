// Story bibles of the author's own books (ADR 172): to read, search and copy from. No AI sees them.
import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';

const line = e => `${e.subject}: ${e.fact}`;

/** @param {{ e: any, from?: string, onCopy: (t: string) => void }} p */
function Entry({ e, from, onCopy }) {
  return (
    <li>
      <b>{e.subject}</b>: {e.fact} <button className="link small" aria-label={`Copy: ${e.subject}`} onClick={() => onCopy(line(e))}>Copy</button>
      <div className="small muted">{from && `${from} · ${e.section} · `}{e.book > 1 && `book ${e.book}, `}chapter {e.chapter}{e.quote && <>: “{e.quote}”</>}</div>
    </li>
  );
}

/** @param {{ notify: (text: string, kind?: string) => void, alone?: boolean }} props `alone`: it is the whole page */
export default function BibleShelf({ notify, alone = false }) {
  const Title = alone ? 'h1' : 'h2';
  const [shelf, setShelf] = useState(null);
  const [open, setOpen] = useState(null);     // the bible that is shown
  const [ask, setAsk] = useState('');
  const [found, setFound] = useState(null);   // { hits, more }
  const [failed, setFailed] = useState([]);
  const err = e => notify(e.message, 'error');
  const refresh = () => call('bibles.list').then(setShelf).catch(err);
  useEffect(() => { refresh(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const copy = t => call('clipboard.write', t).then(() => notify('Copied.')).catch(err);
  const add = () => call('bibles.import').then(r => {
    if (!r) return;
    setFailed(r.failed); setOpen(null); setFound(null);
    notify(`${fmt(r.added)} added, ${fmt(r.updated)} updated.`);
    return refresh();
  }).catch(err);
  const show = id => id ? call('bibles.read', id).then(b => { setOpen(b); setFound(null); }).catch(err) : setOpen(null);
  const remove = b => confirm(`Remove “${b.title}” from the shelf? Your own file is kept.`) && call('bibles.remove', b.id).then(() => { setOpen(null); return refresh(); }).catch(err);
  if (!shelf) return null;
  const sections = open ? [...new Set(open.entries.map(e => e.section))] : [];

  return (
    <section className="card bible-shelf" aria-label="Story bibles">
      <Title>Story bibles</Title>
      <p className="small muted">Story bibles of books you own, to look things up and find ideas. They stay on this PC: no AI, novel or export gets them. Names and wording belong to their authors, so take the idea and make your own.</p>
      <div className="row wrap">
        <button onClick={add}>Add a folder of story bibles…</button>
        <span className="muted">{shelf.length ? `${fmt(shelf.length)} ${shelf.length === 1 ? 'story bible' : 'story bibles'}, ${fmt(shelf.reduce((n, b) => n + b.entries, 0))} entries` : 'No story bibles yet.'}</span>
      </div>
      {failed.length > 0 && <div role="alert" className="small warn">Not added: <ul>{failed.map(f => <li key={f.name}>{f.name}: {f.error}</li>)}</ul></div>}
      {shelf.length > 0 && <>
        <form className="row scene-search" onSubmit={e => { e.preventDefault(); call('bibles.search', ask).then(r => { setFound(r); setOpen(null); }).catch(err); }}>
          <input type="search" aria-label="Search all story bibles" placeholder="sword spirit" value={ask} onChange={e => setAsk(e.target.value)} />
          <button disabled={!ask.trim()}>Search all</button>
          <select aria-label="Open a story bible" value={open?.id || ''} onChange={e => show(e.target.value)}>
            <option value="">Open a story bible…</option>{shelf.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
          </select>
        </form>
        <div role="status" className="small muted">{found && (!found.hits.length ? 'Nothing found. Try fewer words.' : found.more ? `The first ${found.hits.length} entries. Add a word to narrow it down.` : `${found.hits.length} found`)}</div>
        {found?.hits.length > 0 && <ul aria-label="Entries found">{found.hits.map((e, i) => <Entry key={i} e={e} from={e.title} onCopy={copy} />)}</ul>}
        {open && <article aria-label={`Story bible of ${open.title}`}>
          <div className="row"><b>{open.title}</b><span className="small muted">{open.author}</span><span className="grow" /><button className="small" onClick={() => remove(open)}>Remove</button></div>
          {open.note.map(n => <p key={n} className="small muted">{n}</p>)}
          {sections.map(s => { const of = open.entries.filter(e => e.section === s); return (
            <details key={s}><summary>{s} <span className="small muted">({of.length})</span></summary>
              <ul>{of.map((e, i) => <Entry key={i} e={e} onCopy={copy} />)}</ul></details>); })}
        </article>}
      </>}
    </section>
  );
}
