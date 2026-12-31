// Reference books (ADR 063): the author's own books as examples for the local writer. Needs no open novel.
import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import SceneBrowser from '../components/SceneBrowser.jsx';
import BibleShelf from '../components/BibleShelf.jsx';

const SHOWN = 100;

/** One book's rating, as stars out of 5 and the number of people who rated. */
function Rating({ book, onSave }) {
  const r = book.ratings.find(x => x.source === 'author');
  const found = book.ratings.filter(x => x.source !== 'author');
  const [value, setValue] = useState(r ? String(r.value) : '');
  const [count, setCount] = useState(r ? String(r.count) : '');
  const changed = value !== (r ? String(r.value) : '') || count !== (r ? String(r.count) : '');
  return (<>
    <form className="row" onSubmit={e => { e.preventDefault(); onSave(value === '' ? 0 : Number(value), value === '' ? 0 : Number(count)); }}>
      <input type="number" min="0" max="5" step="0.01" aria-label={`Rating of ${book.title}`} placeholder="–" value={value} onChange={e => setValue(e.target.value)} />
      <span className="small muted">of 5, from</span>
      <input type="number" min="0" step="1" className="wide" aria-label={`Number of ratings of ${book.title}`} placeholder="–" value={count} onChange={e => setCount(e.target.value)} />
      {changed && <button className="small">Save</button>}
    </form>
    {found.length > 0 && <div className="small muted">{found.map(f => `${f.source} ${f.value}${f.max === 5 ? '' : ` of ${f.max}`} (${fmt(f.count)})`).join(', ')} <button className="small" aria-label={`Remove the found ratings of ${book.title}`} title="Wrong book? Remove these ratings" onClick={() => onSave(0, 0)}>×</button></div>}
    {!r && !found.length && book.looked && <div className="small muted">none found online</div>}
  </>);
}

/** Without a local writer (the Mac app, ADR 173) only the shelf is left: it needs no AI. */
export default function References({ ctx }) {
  return CLAUDE_ONLY ? <div className="page references"><BibleShelf notify={ctx.notify} alone /></div> : <Books ctx={ctx} />;
}

function Books({ ctx }) {
  const { bgJob, job, notify, saveSettings } = ctx;
  const [state, setState] = useState(null);
  const [find, setFind] = useState('');
  const [scene, setScene] = useState('');
  const [got, setGot] = useState(null);
  const [count, setCount] = useState(100);
  const [lookups, setLookups] = useState(20);
  const rating = bgJob?.kind === 'refs-ratings' && bgJob.status === 'running';
  const studying = job?.kind === 'refs-notes' && job.status === 'running';
  const err = e => notify(e.message, 'error');
  const refresh = () => call('refs.state').then(setState).catch(err);
  const running = bgJob?.kind === 'refs' && bgJob.status === 'running';
  const busy = bgJob?.status === 'running';
  useEffect(() => { refresh(); }, [bgJob?.kind?.startsWith('refs') && bgJob.status, job?.kind === 'refs-notes' && job.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  const add = what => call('refs.import', what).catch(err);
  const tryIt = () => call('refs.try', scene).then(setGot).catch(err);
  const save = patch => Promise.resolve(saveSettings(patch)).then(refresh);
  if (!state) return <div className="page"><h1>Reference books</h1></div>;
  const { books } = state;
  const q = find.trim().toLowerCase();
  const list = books.filter(b => !q || `${b.title} ${b.author} ${b.genre} ${b.lead}`.toLowerCase().includes(q));
  const unrated = books.filter(b => !b.ratings.length && !b.looked).length;
  const passages = books.reduce((n, b) => n + b.passages, 0);

  return (
    <div className="page references">
      <h1>Reference books</h1>
      <p className="muted">Your own books as examples. For every scene, the local writer sees one or two short passages of the same kind, so it can learn how a published scene moves. The text of the books stays on this PC and is never sent to Claude, and each draft is checked for copied sentences.</p>
      <div className="row wrap">
        <button className="primary" disabled={busy} onClick={() => add('folder')}>Add a folder of books…</button>
        <button disabled={busy} onClick={() => add('files')}>Add EPUB books…</button>
        <span className="muted" role="status">{running ? bgJob.stage : books.length ? `${fmt(books.length)} ${books.length === 1 ? 'book' : 'books'}, ${fmt(passages)} ${passages === 1 ? 'passage' : 'passages'}` : 'No books yet.'}</span>
      </div>

      <section className="card" aria-label="What the writer sees">
        <h2>What the writer sees</h2>
        <label className="check"><input type="checkbox" checked={state.on} onChange={e => save({ references: e.target.checked })} /> Show the writer passages from these books</label>
        <label className="row">At most<select value={state.tokens} onChange={e => save({ referenceTokens: Number(e.target.value) })}>
          {[...new Set([700, 1500, 2500, state.tokens])].sort((a, b) => a - b).map(t => <option key={t} value={t}>{fmt(t)} tokens per scene (about {fmt(Math.round(t * 0.7 / 50) * 50)} words)</option>)}
        </select></label>
        {!state.local && <p className="warn small">Your writer does not run on this PC, so it gets no passages: book text never leaves this PC.</p>}
        {books.length > 0 && <>
          <label className="block">Try it: describe a scene
            <textarea rows={2} value={scene} onChange={e => setScene(e.target.value)} placeholder="The final round of the tournament. She wins with a hidden technique while the elders watch." /></label>
          <button disabled={!scene.trim()} onClick={tryIt}>Find passages</button>
          {got && !got.length && <p className="muted">Nothing in your books fits this scene well enough.</p>}
          {got?.map(p => (
            <article key={p.id} aria-label={`Passage from ${p.title}`}>
              <div className="row"><b>{p.title}</b><span className="muted small">{p.author} · {p.tokens} tokens · matches: {p.why}</span><span className="grow" />
                <button className="small" onClick={() => call('refs.block', p.id).then(tryIt).catch(err)}>Never use this passage</button></div>
              <div className="ref-prose">{p.text}</div>
            </article>
          ))}
        </>}
      </section>

      {books.length > 0 && <SceneBrowser books={books} onError={err} />}

      <BibleShelf notify={notify} />

      {books.length > 0 && <section className="card" aria-label="Scene notes">
        <h2>Scene notes</h2>
        <p className="small muted">Your local model studies the best passages and notes how each scene works: its moves in order, and the trick worth borrowing. The brainstorm and the chapter plan get the notes that fit. Claude may see these notes, but no names or sentences from a book: a note that contains any is thrown away.</p>
        <div className="row wrap">
          <button disabled={job?.status === 'running'} onClick={() => call('refs.notes', count).catch(err)}>Study more scenes</button>
          <select aria-label="How many scenes" value={count} onChange={e => setCount(Number(e.target.value))}>{[25, 100, 300].map(n => <option key={n} value={n}>{n} scenes</option>)}</select>
          <span className="muted">{studying ? job.stage : `${fmt(state.noteCount)} notes so far`}</span>
        </div>
        {state.notes.length > 0 && <details><summary>The newest notes</summary>
          {state.notes.map(n => <article key={n.id} aria-label={`Note from ${n.title}`}>
            <div className="row"><b>{n.kind.replace(/-/g, ' ')}</b><span className="small muted">{n.title}</span><span className="grow" /><button className="small" onClick={() => call('refs.block', n.id).then(refresh).catch(err)}>Never use this note</button></div>
            <p className="small">{n.setup}</p><ol className="small">{n.moves.map(m => <li key={m}>{m}</li>)}</ol><p className="small"><b>Trick:</b> {n.trick}</p>
          </article>)}
        </details>}
      </section>}

      {books.length > 0 && <section className="card" aria-label="Books">
        <h2>Books</h2>
        <p className="small muted">Best examples first. The prose score counts signs of clean writing (0 to 100). A rating counts more the more people gave it.</p>
        <div className="row wrap">
          <button disabled={busy || !unrated} onClick={() => call('refs.ratings', lookups).catch(err)}>Look up ratings online</button>
          <select aria-label="How many books to look up" value={lookups} onChange={e => setLookups(Number(e.target.value))}>{[20, 60, 200].map(n => <option key={n} value={n}>{n} books</option>)}</select>
          <span className="muted">{rating ? bgJob.stage : unrated ? `${fmt(unrated)} without a rating` : 'All books looked up'}</span>
        </div>
        <p className="small muted">Claude searches the web with the title and author only. This uses part of your Claude plan’s limit, so start with 20. A rating you type in yourself is always kept.</p>
        <input type="search" aria-label="Find a book" placeholder="Find by title, author or genre" value={find} onChange={e => setFind(e.target.value)} />
        <table className="ref-books"><thead><tr><th>Book</th><th>Genre</th><th>Prose</th><th>Rating</th><th>Weight</th><th><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{list.slice(0, SHOWN).map(b => (
            <tr key={b.sha256}>
              <td><b>{b.title}</b><div className="small muted">{b.author || 'author not named'} · {fmt(b.words)} words</div></td>
              <td className="small">{b.genre}{b.lead && <div className="muted">{b.lead} lead</div>}</td>
              <td>{Math.round(b.prose * 100)}</td>
              <td><Rating key={JSON.stringify(b.ratings)} book={b} onSave={(v, n) => call('refs.rate', b.sha256, v, n).then(refresh).catch(err)} /></td>
              <td>{Math.round(b.weight * 100)}</td>
              <td><button className="icon" aria-label={`Remove ${b.title}`} onClick={() => confirm(`Remove “${b.title}” from the reference books? The book file itself is kept.`) && call('refs.remove', b.sha256).then(refresh).catch(err)}>×</button></td>
            </tr>
          ))}</tbody></table>
        {list.length > SHOWN && <p className="small muted">Showing the first {SHOWN} of {fmt(list.length)}. Search to find the others.</p>}
      </section>}
    </div>
  );
}
