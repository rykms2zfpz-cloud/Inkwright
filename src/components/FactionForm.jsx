import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { onFlush } from '../flush.js';
import { Door } from './Door.jsx';

/** @param {{ label: string, value: number | undefined, onChange: (n: number | undefined) => void }} props */
function Chapter({ label, value, onChange }) {
  return <label className="small muted">{/until/.test(label) ? 'until ch.' : 'from ch.'}<input type="number" min={1} aria-label={label} value={value ?? ''} onChange={e => onChange(Math.max(1, Math.round(Number(e.target.value))) || undefined)} /></label>;
}

/**
 * One faction (ADR 083): what it is, who belongs to it and how it stands with others. Saved while the author types.
 * @param {{ faction: any, people: any, notify: any, onSaved: () => void, onRemoved: () => void }} props
 */
export default function FactionForm({ faction, people, notify, onSaved, onRemoved }) {
  const [f, setF] = useState(faction);
  const pending = useRef(/** @type {any} */ (null)), timer = useRef(/** @type {any} */ (null));
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const n = pending.current;
    if (!n) return;
    pending.current = null;
    try { await call('factions.save', n); onSaved(); } catch (e) { pending.current ||= n; notify(/** @type {Error} */ (e).message, 'error'); }
  }, [notify, onSaved]);
  const last = useRef(flush);
  useEffect(() => { last.current = flush; }, [flush]);
  useEffect(() => { const go = () => last.current(), off = onFlush(go); return () => { off(); go(); }; }, []);
  const edit = (/** @type {any} */ patch) => { const n = { ...f, ...patch }; setF(n); pending.current = n; clearTimeout(timer.current); timer.current = setTimeout(() => last.current(), 500); };
  const at = (/** @type {string} */ k, /** @type {number} */ i, /** @type {any} */ patch) => edit({ [k]: f[k].map((/** @type {any} */ x, /** @type {number} */ j) => (j === i ? { ...x, ...patch } : x)) });
  const drop = (/** @type {string} */ k, /** @type {number} */ i) => edit({ [k]: f[k].filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i) });
  const others = people.factions.filter((/** @type {any} */ x) => x.id !== f.id), kind = people.kinds.find((/** @type {any} */ k) => k.id === f.kind);
  const free = people.cast.filter((/** @type {any} */ c) => !f.members.some((/** @type {any} */ m) => m.who === c.id));
  return (
    <div className="faction-form cast-form">
      <label>Name<input value={f.name} onChange={e => edit({ name: e.target.value })} /></label>
      <label>Kind<select value={f.kind} onChange={e => edit({ kind: e.target.value })}><option value="">Not set</option>{people.kinds.map((/** @type {any} */ k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
        {kind && <span className="muted small">{kind.description}</span>}</label>
      {people.places.length > 0 && <label>Where<select value={f.place || ''} onChange={e => edit({ place: e.target.value || undefined })}><option value="">Not set</option>{people.places.map((/** @type {any} */ p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>Notes<textarea rows={3} value={f.notes} onChange={e => edit({ notes: e.target.value })} /></label>
      <fieldset><legend>Members</legend>
        {f.members.map((/** @type {any} */ m, /** @type {number} */ i) => { const name = people.cast.find((/** @type {any} */ c) => c.id === m.who)?.name || `${m.who} (no longer in the cast)`; return (
          <div key={m.who} className="faction-row"><b className="small"><Door name={name} /></b><button className="icon small" aria-label={`Take out ${name}`} onClick={() => drop('members', i)}>×</button>
            <input aria-label={`${name}: role`} placeholder="role" value={m.role} onChange={e => at('members', i, { role: e.target.value })} />
            <Chapter label={`${name}: from chapter`} value={m.fromChapter} onChange={n => at('members', i, { fromChapter: n })} />
            <Chapter label={`${name}: until chapter`} value={m.untilChapter} onChange={n => at('members', i, { untilChapter: n })} /></div>); })}
        {free.length > 0 ? <select aria-label="Add a member" value="" onChange={e => { if (e.target.value) edit({ members: [...f.members, { who: e.target.value, role: '' }] }); }}><option value="">Add a member…</option>{free.map((/** @type {any} */ c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          : !people.cast.length && <p className="muted small">Members come from the Cast page.</p>}
      </fieldset>
      <fieldset><legend>To other factions, it is</legend>
        {f.relations.map((/** @type {any} */ r, /** @type {number} */ i) => { const name = others.find((/** @type {any} */ x) => x.id === r.to)?.name || r.to; return (
          <div key={i} className="faction-row"><b className="small"><Door name={name} /></b><button className="icon small" aria-label={`Remove the relation to ${name}`} onClick={() => drop('relations', i)}>×</button>
            <select aria-label={`Relation to ${name}`} value={r.type} onChange={e => at('relations', i, { type: e.target.value })}>{people.relations.map((/** @type {any} */ k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
            <Chapter label={`${name}: from chapter`} value={r.fromChapter} onChange={n => at('relations', i, { fromChapter: n })} /></div>); })}
        {others.length > 0 ? <select aria-label="Add a relation" value="" onChange={e => { if (e.target.value) edit({ relations: [...f.relations, { to: e.target.value, type: 'neutral', strength: 0 }] }); }}><option value="">Add a relation…</option>{others.map((/** @type {any} */ x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          : <p className="muted small">Add another faction first.</p>}
        {f.relations.length > 0 && <p className="muted small">Add a second relation with a later chapter to show a change: the latest one counts.</p>}
      </fieldset>
      <button className="link small" onClick={() => { clearTimeout(timer.current); pending.current = null; call('factions.remove', f.id).then(onRemoved).catch(e => notify(e.message, 'error')); }}>Remove this faction</button>
    </div>
  );
}
