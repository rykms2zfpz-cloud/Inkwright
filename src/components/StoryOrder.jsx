import { useState } from 'react';
import { call } from '../api.js';
import { asButton } from '../keyboard.js';

const chapterOf = (/** @type {any} */ n, /** @type {string[]} */ chapters) => { const i = chapters.indexOf(n.chapter); return i < 0 ? '' : `told in chapter ${i + 1}`; };

/**
 * The events in the order in which they happen (ADR 137). Moved ones are marked; what happens at the same time stands side by side.
 * @param {{ st: any, filter: string, selected?: string, onSelect: (id: string) => void }} props
 */
export default function StoryOrder({ st, filter, selected, onSelect }) {
  const byId = new Map(st.map.nodes.map((/** @type {any} */ n) => [n.id, n])), f = filter.toLowerCase();
  const shown = (/** @type {string} */ id) => byId.has(id) && (!f || byId.get(id).title.toLowerCase().includes(f));
  /** @type {any[][]} */ const groups = [];
  for (const p of st.order.placed) if (shown(p.id)) { if (groups.at(-1)?.[0].rank === p.rank) groups.at(-1)?.push(p); else groups.push([p]); }
  const loose = st.order.unplaced.filter(shown);
  const card = (/** @type {string} */ id, /** @type {boolean} */ moved) => {
    const n = byId.get(id);
    return <div key={id} className={`tl-item${n.proposed ? ' proposed' : ''}${moved ? ' moved' : ''}${selected === id ? ' sel' : ''}`} {...asButton} onClick={() => onSelect(id)}>
      <b>{n.title}</b> <span className="muted small">{chapterOf(n, st.chapters) || 'not told in a chapter'}</span>
      {moved && <div className="small moved-note">happens {st.order.notes[id]}</div>}
    </div>;
  };
  return (
    <div className="story-order">
      <p className="muted small">What happens first stands on top. An event stands where it is told until you say otherwise: click it, then choose under <b>Happens</b> on the right.</p>
      {!groups.length && <p className="muted">No events here yet. Add one, or let the AI map your chapters.</p>}
      <ol aria-label="Events in the order in which they happen">{groups.map(g => <li key={g[0].id}>{g.map(p => card(p.id, p.moved))}{g.length > 1 && <span className="muted small">at the same time</span>}</li>)}</ol>
      {loose.length > 0 && <><h4>No place yet ({loose.length})</h4><p className="muted small">These belong to no chapter. Say when they happen, and they join the list.</p><div className="loose">{loose.map((/** @type {string} */ id) => card(id, false))}</div></>}
    </div>
  );
}

/**
 * When one event happens: as told, or before, after or together with another one.
 * @param {{ node: any, st: any, onSaved: (s: any) => void, notify: (m: string, k?: string) => void }} props
 */
export function HappensField({ node, st, onSaved, notify }) {
  const now = st.happens[node.id], start = now ? (now.to === null ? 'start' : now.how) : '';
  const key = `${node.id} ${start}`, [draft, setDraft] = useState({ key: '', how: '' });   // chosen, but the other event is still missing
  const how = draft.key === key ? draft.how : start, setHow = (/** @type {string} */ h) => setDraft({ key, how: h });
  const save = (/** @type {string} */ h, /** @type {string | null} */ to) => call('roadmap.happens', node.id, h === 'start' ? 'before' : h, to).then(onSaved).catch(e => { setHow(start); notify(e.message, 'error'); });
  const pick = (/** @type {string} */ h) => { setHow(h); if (h === '' || h === 'start') save(h, null); else if (now?.to) save(h, now.to); };
  const titles = new Map(st.map.nodes.map((/** @type {any} */ n) => [n.id, n.title]));
  const others = [...st.order.placed.map((/** @type {any} */ p) => p.id), ...st.order.unplaced].filter(id => id !== node.id && titles.has(id));
  return <>
    <label>Happens<select value={how} onChange={e => pick(e.target.value)}>
      <option value="">when it is told</option><option value="before">before…</option><option value="after">after…</option><option value="with">at the same time as…</option><option value="start">before the book begins</option>
    </select></label>
    {['before', 'after', 'with'].includes(how) && <label>This event<select value={how === start ? now?.to ?? '' : ''} onChange={e => { if (e.target.value) save(how, e.target.value); }}>
      <option value="">Choose…</option>{others.map(id => <option key={id} value={id}>{titles.get(id)}</option>)}
    </select></label>}
  </>;
}
