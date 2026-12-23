import { useState } from 'react';
import { call } from '../api.js';

/**
 * Series look (HANDOFF Part 6.2; ADR 026): save this cover's look as a preset, give it to another book of the series
 * (shared type + that book's own accent colour + the art style), see what a cover changed, and all covers side by side.
 */
export default function SeriesLook({ st, setSt, notify }) {
  const { presets, linked, drift } = st.series;
  const [pick, setPick] = useState(linked?.id || presets[0]?.id || '');
  const [name, setName] = useState(st.spec.series || '');
  const [books, setBooks] = useState(null);
  const [busy, setBusy] = useState(false);
  const chosen = presets.some(p => p.id === pick) ? pick : linked?.id || presets[0]?.id || '';
  const run = async (fn, done) => {
    setBusy(true);
    try { const r = await fn(); if (r && r.series) { setSt(r); setBooks(null); } if (done) notify(done); } catch (e) { notify(e.message, 'error'); }
    setBusy(false);
  };
  const showOverview = id => run(async () => setBooks({ id, list: await call('series.overview', id) }));
  const number = Number(st.spec.number) || 0;

  return (
    <div data-tour="cover-series" className="series-look">
      {linked
        ? <p className="small">This book uses the series look <b>{linked.name}</b>{number ? ` as Book ${number}` : ''}.</p>
        : <p className="muted small">Save this cover’s look (series name, title colour, position and size, art style) and give it to the other books of the series. Each book keeps its own accent colour.</p>}
      {linked?.missing && (
        <p className="warn small">This PC doesn’t have the preset yet; the book carries its own copy.{' '}
          <button disabled={busy} onClick={() => run(() => call('series.adopt'), 'Added the series look to this PC.')}>Add it to this PC</button></p>
      )}
      {linked && drift.length > 0 && (
        <div className="warn small" role="status">
          <p>This cover differs from the series look: {drift.join(', ')}.</p>
          <button disabled={busy || linked.missing} onClick={() => run(() => call('series.apply', linked.id))}>Match the series</button>{' '}
          <button disabled={busy || linked.missing} onClick={() => run(() => call('series.update'), 'The whole series now uses this cover’s look.')}>Use this look for the whole series</button>
        </div>
      )}
      {presets.length > 0 && (
        <div className="series-row">
          <label>Series preset<select value={chosen} onChange={e => setPick(e.target.value)}>
            {presets.map(p => <option key={p.id} value={p.id}>{p.name}{p.books ? ` (${p.books} book${p.books === 1 ? '' : 's'})` : ''}</option>)}
          </select></label>
          <button disabled={busy || !chosen} onClick={() => run(() => call('series.apply', chosen), 'This book now has the series look.')}>Use for this book</button>
          <button disabled={busy || !chosen} onClick={() => showOverview(chosen)}>Series overview</button>
          <button disabled={busy || !chosen} onClick={() => { if (window.confirm('Delete this series preset from this PC? Your books and their covers stay as they are.')) run(() => call('series.remove', chosen), 'Deleted the series preset.'); }}>Delete preset</button>
        </div>
      )}
      <div className="series-row">
        <label>New preset name<input value={name} onChange={e => setName(e.target.value)} aria-label="Series preset name" placeholder="The Ember Road" /></label>
        <button disabled={busy || !name.trim()} onClick={() => run(() => call('series.save', name), `Saved the series look “${name.trim()}”.`)}>Save this look as a preset</button>
      </div>
      {books && (
        <div className="series-overview" aria-label="Series overview">
          <p className="muted small">Each book’s last exported eBook cover, large and at Amazon’s search size. Export a book again to update it here.</p>
          <div className="series-books">
            {books.list.map(b => (
              <figure key={b.folder} className={b.current ? 'current' : ''}>
                {b.image ? <img src={b.image} alt={`Book ${b.number}: ${b.title}`} className="series-full" /> : <div className="series-empty">{b.gone ? 'Folder not found' : 'Not exported yet'}</div>}
                <figcaption className="small">Book {b.number} · {b.title}{b.current ? ' (this book)' : ''}</figcaption>
                {b.gone && <button onClick={() => run(async () => { await call('series.forget', books.id, b.folder); setBooks({ id: books.id, list: await call('series.overview', books.id) }); })}>Take off the list</button>}
              </figure>
            ))}
          </div>
          <div className="series-thumbs" aria-label="Covers at thumbnail size">
            {books.list.filter(b => b.image).map(b => <img key={b.folder} src={b.image} alt={`Book ${b.number} at thumbnail size`} />)}
          </div>
        </div>
      )}
    </div>
  );
}
