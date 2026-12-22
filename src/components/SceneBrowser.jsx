// Find scenes (ADR 063): the author searches the passages of their own books. Nothing here leaves this PC.
import { useState } from 'react';
import { call, fmt } from '../api.js';

const PAGE = 20;
const TOLD = { first: 'first person', third: 'third person' };
const START = { text: '', genre: '', lead: '', person: '', sort: 'match', blocked: false };
const options = (books, key) => [...new Set(books.map(b => b[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

function Scene({ hit, hidden, onHide, onError }) {
  const [whole, setWhole] = useState(null);
  const facts = [hit.author, hit.genre, TOLD[hit.person], hit.rated ? `readers ${hit.stars.toFixed(1)} of 5` : 'not rated', `prose ${Math.round(hit.prose * 100)}`, `${fmt(hit.words)} words`];
  return (
    <article aria-label={`Scene from ${hit.title}`}>
      <div className="row"><b>{hit.title}</b><span className="muted small">{facts.filter(Boolean).join(' · ')}</span><span className="grow" />
        <button className="small" aria-expanded={whole !== null} onClick={() => whole !== null ? setWhole(null) : call('refs.passage', hit.id).then(setWhole).catch(onError)}>{whole !== null ? 'Show less' : 'Read the whole passage'}</button>
        <button className="small" onClick={onHide}>{hidden ? 'Use it again' : 'Never use this passage'}</button></div>
      <div className="ref-prose" tabIndex={0} role="group" aria-label="Text of the passage">{whole ?? hit.text}</div>
    </article>
  );
}

export default function SceneBrowser({ books, onError }) {
  const [ask, setAsk] = useState(START);
  const [got, setGot] = useState(null);   // { ask, limit, hits, more, loose, partial }
  const [busy, setBusy] = useState(false);
  const set = patch => setAsk({ ...ask, ...patch });
  const search = (what, limit = PAGE) => {
    setBusy(true);
    return call('refs.browse', { ...what, limit }).then(r => setGot({ ...r, ask: what, limit })).catch(onError).finally(() => setBusy(false));
  };
  const genres = options(books, 'genre'), leads = options(books, 'lead');

  return (
    <section className="card" aria-label="Find scenes">
      <h2>Find scenes</h2>
      <p className="small muted">Look through the passages of your books yourself. At most three per book. Leave the words empty to browse the best ones.</p>
      <form className="row scene-search" onSubmit={e => { e.preventDefault(); search(ask); }}>
        <input type="search" aria-label="What happens in the scene" placeholder="duel arena" value={ask.text} onChange={e => set({ text: e.target.value })} />
        {genres.length > 0 && <select aria-label="Genre" value={ask.genre} onChange={e => set({ genre: e.target.value })}><option value="">Any genre</option>{genres.map(g => <option key={g}>{g}</option>)}</select>}
        {leads.length > 0 && <select aria-label="Lead" value={ask.lead} onChange={e => set({ lead: e.target.value })}><option value="">Any lead</option>{leads.map(l => <option key={l} value={l}>{l} lead</option>)}</select>}
        <select aria-label="Who tells it" value={ask.person} onChange={e => set({ person: e.target.value })}><option value="">First or third person</option><option value="first">First person</option><option value="third">Third person</option></select>
        <select aria-label="Sort by" value={ask.sort} onChange={e => set({ sort: e.target.value })}><option value="match">Best match</option><option value="rated">Best rated by readers</option><option value="prose">Cleanest prose</option></select>
        <label className="check"><input type="checkbox" checked={ask.blocked} onChange={e => set({ blocked: e.target.checked })} /> Only the ones I hid</label>
        <button disabled={busy}>Find scenes</button>
      </form>
      <div role="status" className="small muted">
        {got && !got.hits.length && (got.ask.blocked ? 'No hidden passage fits.' : 'No passage fits. Try fewer words or another filter.')}
        {got?.loose && 'No passage has all of these words, so these have some of them. '}
        {got?.partial && 'Your library is large, so only the best 800 passages were checked. Add a word or a genre to look further.'}
      </div>
      {got?.hits.map(h => <Scene key={h.id} hit={h} hidden={got.ask.blocked} onError={onError}
        onHide={() => call('refs.block', h.id, !got.ask.blocked).then(() => search(got.ask, got.limit)).catch(onError)} />)}
      {got?.more && <button disabled={busy} onClick={() => search(got.ask, got.limit + PAGE)}>Show more</button>}
    </section>
  );
}
