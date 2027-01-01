// One question of the setup with its ideas (ADR 122): what the wizard suggested stands there at once, and every idea can be
// kept, swapped for another, rewritten or taken out. "Add" opens the whole library, best fitting first, with a search, a
// line for an idea of one's own, and "Ask the AI" for more.
import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { call } from '../api.js';
import { useJobDone } from '../useJobDone.js';
import { choose, idea, ranked } from '../suggest.js';
import { cardsComing, cardsMade } from '../storyCards.js';
import { reason } from '../storySoFar.js';

const SHOWN = 24;
const same = (/** @type {any} */ a, /** @type {any} */ b) => a.title === b.title;
const plain = (/** @type {any} */ c) => { const { auto: _a, ...rest } = c; return rest; };

/**
 * @param {{ ctx: any, bp: any, id: string, label: string, items: any[], pool: any[], tags: string[], onChange: (items: any[]) => void,
 *   one?: boolean, ordered?: boolean, hint?: string, own?: string, deck?: string, about?: string, onAgain?: () => void }} props
 * `about`: what the question is about, for the AI (an arc, a person). `one`: a question with one answer. `ordered`: the order matters. `deck`: the question's id when it is one of the story cards.
 */
export default function IdeaSlot({ ctx, bp, id, label, items, pool, tags, onChange, one = false, ordered = false, hint = '', own = '', deck = '', about = '', onAgain }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(-1);
  const put = (/** @type {number} */ i, /** @type {any} */ c) => onChange(items.map((x, j) => (j === i ? c : x)));
  const swap = (/** @type {number} */ i) => {
    const old = items[i], from = old.phase ? pool.filter(c => c.phase === old.phase) : pool, not = items.map(x => x.title);
    const [c] = choose(from.length > 1 ? from : pool, { tags, n: 1, rnd: Math.random, not });
    if (c) put(i, { ...idea(c, true), ...(c.phase ? { phase: c.phase } : {}) });
  };
  const move = (/** @type {number} */ i, /** @type {number} */ to) => { const next = [...items]; const [x] = next.splice(i, 1); next.splice(to, 0, plain(x)); onChange(next); };
  const add = (/** @type {any} */ c) => { const it = { ...idea(c), ...(c.phase ? { phase: c.phase } : {}) }; if (one) { onChange([it]); setOpen(false); } else onChange(items.some(x => same(x, c)) ? items.filter(x => !same(x, c)) : [...items, it]); };

  return (
    <section className="idea-slot" aria-label={label} data-slot={id}>
      <header>
        <h4>{label}</h4>
        {onAgain && <button className="link small" onClick={onAgain}>Suggest again</button>}
        <button className="small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : items.length && one ? 'Choose' : '+ Add'}</button>
      </header>
      {hint && !items.length && <p className="muted small">{hint}</p>}
      {items.length > 0 && <ul className={ordered ? 'ideas ordered' : 'ideas'}>
        {items.map((c, i) => { const why = reason(c, pool, ctx.because); return (editing === i
          ? <li key={`${c.title}-edit`} className="idea editing"><IdeaForm start={c} label={label} onDone={v => { setEditing(-1); if (v) put(i, { ...plain(c), ...v }); }} /></li>
          : <li key={c.title} className={`idea${c.auto ? ' auto' : ''}`} title={why ? `Suggested ${why.text}` : undefined}>
            {ordered && <span className="pos" aria-hidden="true">{i + 1}</span>}
            <span className="idea-text"><b>{c.title}</b>{c.text ? <span> {c.text}</span> : null}{why && !why.genre && <span className="why"> Suggested {why.text}.</span>}</span>
            <span className="idea-tools">
              {c.auto && <button className="icon" aria-label={`Keep “${c.title}”`} title="Keep this one: “Suggest again” leaves it alone" onClick={() => put(i, plain(c))}><Icon name="check" /></button>}
              {ordered && <><button className="icon" disabled={i === 0} aria-label={`Move “${c.title}” up`} title="Earlier" onClick={() => move(i, i - 1)}>↑</button>
                <button className="icon" disabled={i === items.length - 1} aria-label={`Move “${c.title}” down`} title="Later" onClick={() => move(i, i + 1)}>↓</button></>}
              <button className="icon" aria-label={`Another idea instead of “${c.title}”`} title="Another idea" onClick={() => swap(i)}><Icon name="update" /></button>
              <button className="icon" aria-label={`Change “${c.title}”`} title="Change the text" onClick={() => setEditing(i)}><Icon name="edit" /></button>
              <button className="icon" aria-label={`Take out “${c.title}”`} title="Take it out" onClick={() => onChange(items.filter((_x, j) => j !== i))}><Icon name="close" /></button>
            </span>
          </li>); })}
      </ul>}
      {open && <Picker ctx={ctx} bp={bp} id={id} label={label} items={items} pool={pool} tags={tags} own={own} deck={deck} about={about} onAdd={add} />}
    </section>
  );
}

/** Title and text of one idea. @param {{ start?: any, label: string, onDone: (v: { title: string, text: string } | null) => void }} props */
function IdeaForm({ start, label, onDone }) {
  const [title, setTitle] = useState(start?.title || '');
  const [text, setText] = useState(start?.text || '');
  const done = () => onDone(title.trim() ? { title: title.trim(), text: text.trim() } : null);
  return <div className="idea-form" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(null); } }}>
    <input autoFocus aria-label={`${label}: idea`} value={title} maxLength={300} onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} />
    <textarea aria-label={`${label}: more about it`} rows={2} placeholder="More about it (optional)" value={text} maxLength={2000} onChange={e => setText(e.target.value)} />
    <span className="row"><button className="small primary" disabled={!title.trim()} onClick={done}>Save</button><button className="small" onClick={() => onDone(null)}>Cancel</button></span>
  </div>;
}

/** @param {{ ctx: any, bp: any, id: string, label: string, items: any[], pool: any[], tags: string[], own: string, deck: string, about: string, onAdd: (c: any) => void }} props */
function Picker({ ctx, bp, id, label, items, pool, tags, own, deck, about, onAdd }) {
  const { job, notify } = ctx;
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [mine, setMine] = useState('');
  const [more, setMore] = useState(() => cardsMade(job, deck || id, ctx.novel?.root));   // from the AI, also when it finished while this was closed
  const list = useMemo(() => ranked(pool, tags), [pool, tags]);
  const word = q.trim().toLowerCase();
  const hits = [...more, ...list].filter(c => !word || `${c.title} ${c.text} ${(c.tags || []).join(' ')}`.toLowerCase().includes(word));
  const shown = all || word ? hits : hits.slice(0, SHOWN);
  const coming = cardsComing(job, deck || id, ctx.novel?.root);
  const busy = job?.status === 'running', thinking = busy && job.kind === 'cards';
  useJobDone(job, 'cards', done => {
    const made = cardsMade(done, deck || id, ctx.novel?.root);
    if (made.length) setMore(m => [...made.filter(c => !m.some(x => x.title === c.title)), ...m]);
  }, { where: ctx.novel?.root });
  const ask = () => call('cards.ideas', bp, deck || { id, question: about ? `${about}. ${label}` : label, examples: list.slice(0, 3).map(c => ({ title: c.title, text: c.text })) }, { direction: q.trim(), seen: [...items, ...more, ...list].map(c => c.title) }).catch(e => notify(e.message, 'error'));
  const keep = () => { if (mine.trim()) { onAdd({ title: mine.trim(), text: '' }); setMine(''); } };
  const card = (/** @type {any} */ c) => { const on = items.some(x => same(x, c)); return (
    <button key={c.id || c.title} type="button" className={`idea-card${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onAdd(c)}>
      <b>{on ? '✓ ' : ''}{c.title}</b>{c.text ? <span>{c.text}</span> : null}{(more.includes(c) || coming.includes(c)) && <span className="badge">New</span>}
    </button>); };
  return (
    <div className="idea-picker" onKeyDown={e => { if (e.key === 'Escape' && (q || mine)) { e.preventDefault(); e.stopPropagation(); setQ(''); setMine(''); } }}>
      <div className="row wrap">
        <input className="grow" type="search" aria-label={`Search ideas: ${label}`} placeholder={`Search ${pool.length} ideas`} value={q} onChange={e => setQ(e.target.value)} />
        <input className="grow" aria-label={`Your own: ${label}`} placeholder={own || 'Or write your own, then Enter'} value={mine} maxLength={300} onChange={e => setMine(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); keep(); } }} />
        <button className="small" disabled={!mine.trim()} onClick={keep}>Add mine</button>
        <button className="small" disabled={busy} title="Your AI thinks of more that fit; what you typed in the search is taken as a direction" onClick={ask}>Ask the AI</button>
      </div>
      {coming.length > 0 && <div className="idea-grid coming" role="group" aria-label="New ideas, more are coming">{coming.map(card)}</div>}
      {thinking && <p className="small"><span className="spinner" /> {job.stage}{coming.length ? ` (${coming.length} so far)` : ''}… <button className="small" onClick={() => call('job.cancel')}>Stop</button></p>}
      <div className="idea-grid">
        {shown.map(card)}
      </div>
      {!shown.length && <p className="muted small">Nothing found. Write your own, or ask the AI.</p>}
      {!all && !word && hits.length > SHOWN && <button className="link small" onClick={() => setAll(true)}>Show all {hits.length}</button>}
    </div>
  );
}
