// The cast (ADR 122): people who fit the story stand here when the page opens, each with a role, a name and a handful of
// things that make them somebody. Every line can be swapped, changed or taken out; more people come from the library of roles.
import { useState } from 'react';
import Icon from './Icon.jsx';
import IdeaSlot from './IdeaSlot.jsx';
import SetupChange from './SetupChange.jsx';
import { PERSON_PARTS, castSize, idea, newName, newPerson, ranked, takenNames } from '../suggest.js';

const SIDES = /** @type {[string, string][]} */ ([['ally', 'On the hero’s side'], ['other', 'In between'], ['foe', 'Against the hero']]);
const SHORT = ['way', 'want', 'secret', 'tie'];

/** @param {{ ctx: any, bp: any, cast: any, byId: Map<string, any>, character: any, tags: string[], onChange: (bp: any) => void }} props  `cast`, `character`: the libraries */
export default function SetupCast({ ctx, bp, cast, byId, character, tags, onChange }) {
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState(false);
  const people = bp.company || [], set = bp.names || '', o = { tags, rnd: Math.random, set };
  const put = (/** @type {string} */ uid, /** @type {any} */ patch) => onChange({ ...bp, company: people.map((/** @type {any} */ m) => { if (m.uid !== uid) return m; const { auto: _a, ...rest } = m; return { ...rest, ...patch }; }) });
  // how somebody changes goes with them
  const without = (/** @type {any} */ m) => { const { [m.uid]: _c, ...changes } = bp.changes || {}; return { ...bp, ...(bp.changes ? { changes } : {}), company: people.filter((/** @type {any} */ x) => x.uid !== m.uid) }; };
  /** A person whose change the author wrote is the author's own. */
  const changed = (/** @type {string} */ uid, /** @type {any} */ next) => onChange({ ...next, company: next.company.map((/** @type {any} */ m) => { if (m.uid !== uid) return m; const { auto: _a, ...rest } = m; return rest; }) });
  /** The same place in the story, another person. */
  const recast = (/** @type {any} */ m) => { const role = cast.parts.roles.find((/** @type {any} */ r) => r.title === m.role) || { id: 'own', title: m.role, text: '', side: m.side, important: m.important, tags: [] }; const p = newPerson(without(m), cast, role, { ...o, auto: true }); onChange({ ...without(m), company: people.map((/** @type {any} */ x) => (x.uid === m.uid ? { ...p, uid: m.uid } : x)) }); };
  const sets = ranked(cast.names.map((/** @type {any} */ n) => ({ ...n, title: n.label })), tags);
  return (
    <div className="setup-cast">
      <div className="row wrap">
        <label>Names sound
          <select value={set} onChange={e => onChange({ ...bp, names: e.target.value })}>
            <option value="">Like the genre: {sets[0].title}</option>
            {sets.map((/** @type {any} */ n) => <option key={n.id} value={n.id}>{n.title} ({n.first.slice(0, 2).join(', ')}…)</option>)}
          </select></label>
        {people.length > 0 && <button className="small" onClick={() => { let next = { ...bp, company: [] }; for (const m of people) next = { ...next, company: [...next.company, { ...m, name: newName(cast, [...takenNames(next), ...people.map((/** @type {any} */ x) => x.name)], tags, Math.random, set) }] }; onChange(next); }}>New names for everybody</button>}
        <span className="grow muted small">A story of this length carries about {castSize(bp.length.words)} people at first. No two should start with the same letter.</span>
      </div>
      {SIDES.map(([side, title]) => { const group = people.filter((/** @type {any} */ m) => m.side === side); return group.length > 0 && (
        <section key={side} aria-label={title}>
          <h3>{title}</h3>
          <ul className="setup-people">
            {group.map((/** @type {any} */ m) => (
              <li key={m.uid} className={`setup-person${m.auto ? ' auto' : ''}${open === m.uid ? ' open' : ''}`} data-role={m.role}>
                <header>
                  <Name name={m.name} role={m.role} onSave={name => put(m.uid, { name })} />
                  <span className="muted">{m.role}{m.parts.age?.[0] ? `, ${m.parts.age[0].title}` : ''}</span>
                </header>
                {open !== m.uid && <p className="small">{m.parts.role?.[0]?.text} {SHORT.flatMap(k => (m.parts[k] || []).map((/** @type {any} */ c) => <span key={`${k}${c.title}`}><b>{PERSON_PARTS.find(p => p.key === k)?.label}:</b> {c.title}{/[.?!”"]$/.test(c.title) ? '' : '.'} </span>))}</p>}
                {open === m.uid && <div className="cast-more">
                  <div className="row wrap">
                    <label>Side<select value={m.side} onChange={e => put(m.uid, { side: e.target.value })}>{SIDES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
                    <label className="check" title="Important people get a full sheet in the Story Bible, the others a short one"><input type="checkbox" checked={!!m.important} onChange={e => put(m.uid, { important: e.target.checked })} /> Important</label>
                    <button className="small" onClick={() => put(m.uid, { name: newName(cast, takenNames(bp), tags, Math.random, set) })}>Another name</button>
                  </div>
                  <IdeaSlot ctx={ctx} bp={bp} id={`${m.uid}.role`} label="Role in the story" items={m.parts.role || []} pool={cast.parts.roles} tags={tags} one onChange={items => put(m.uid, { role: items[0]?.title || m.role, parts: { ...m.parts, role: items } })} />
                  {PERSON_PARTS.map(p => <IdeaSlot key={p.key} ctx={ctx} bp={bp} id={`${m.uid}.${p.key}`} label={p.label} about={`A person in the story: ${m.name}, ${m.role}`} items={m.parts[p.key] || []} pool={cast.parts[p.from]} tags={tags} one={p.key === 'age'} onChange={items => put(m.uid, { parts: { ...m.parts, [p.key]: items } })} />)}
                  {m.important && <SetupChange ctx={ctx} bp={bp} who={m.uid} byId={byId} parts={character} tags={tags} onChange={next => changed(m.uid, next)} />}
                </div>}
                <span className="idea-tools">
                  {m.auto && <button className="icon" aria-label={`Keep ${m.name}`} title="Keep this person: “Suggest again” leaves them alone" onClick={() => put(m.uid, {})}><Icon name="check" /></button>}
                  <button className="icon" aria-label={`Somebody else instead of ${m.name}`} title="Same role, another person" onClick={() => recast(m)}><Icon name="update" /></button>
                  <button className="small" aria-expanded={open === m.uid} aria-label={`${open === m.uid ? 'Close' : 'Details of'} ${m.name}`} onClick={() => setOpen(open === m.uid ? '' : m.uid)}>{open === m.uid ? 'Close' : 'Details'}</button>
                  <button className="icon" aria-label={`Take out ${m.name}`} title="Take them out" onClick={() => onChange(without(m))}><Icon name="close" /></button>
                </span>
              </li>))}
          </ul>
        </section>); })}
      {!people.length && <p className="muted">Nobody yet. Press “Suggest”, or add people yourself.</p>}
      <button aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Done' : '+ Add a person'}</button>
      {adding && <RolePicker roles={ranked(cast.parts.roles, tags)} onAdd={role => { const p = newPerson(bp, cast, role, o); onChange({ ...bp, company: [...people, p] }); }} />}
    </div>
  );
}

/** @param {{ roles: any[], onAdd: (role: any) => void }} props */
function RolePicker({ roles, onAdd }) {
  const [q, setQ] = useState('');
  const word = q.trim().toLowerCase(), shown = roles.filter(r => !word || `${r.title} ${r.text} ${r.tags.join(' ')}`.toLowerCase().includes(word));
  return (
    <div className="idea-picker">
      <div className="row"><input className="grow" type="search" aria-label="Search roles" placeholder={`Search ${roles.length} roles, or type your own`} value={q} onChange={e => setQ(e.target.value)} />
        <button className="small" disabled={!q.trim()} onClick={() => { onAdd({ ...idea({ title: q.trim() }), id: 'own', side: 'ally', important: false, tags: [] }); setQ(''); }}>Add “{q.trim() || '…'}”</button></div>
      <div className="idea-grid">{shown.map(r => <button key={r.id} type="button" className="idea-card" onClick={() => onAdd(r)}><b>{r.title}</b><span>{r.text}</span></button>)}</div>
    </div>
  );
}

/** @param {{ name: string, role: string, onSave: (name: string) => void }} props */
function Name({ name, role, onSave }) {
  const [v, setV] = useState(name);
  const [was, setWas] = useState(name);
  if (was !== name) { setWas(name); setV(name); }   // changed from outside (undo, another name)
  return <input aria-label={`Name of ${role}`} value={v} maxLength={120} onChange={e => setV(e.target.value)} onBlur={() => { const t = v.trim(); if (!t) setV(name); else if (t !== name) onSave(t); }} onKeyDown={e => { if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur(); }} />;
}
