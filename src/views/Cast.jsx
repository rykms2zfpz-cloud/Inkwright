import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';

/**
 * The Cast (Builders M13 item 4, ADR 055): every character as a sheet. A list on the left, the sheet in tabs on the
 * right. The stats follow the ancestry and the author's adjustments, and the numbers the story set (the ledger) at
 * the chapter picked; each stat shows where its value comes from. Nothing is written until Save.
 * @param {{ ctx: any }} props
 */
export default function Cast({ ctx }) {
  const { notify, novel } = ctx;
  const [lib, setLib] = useState(null);
  const [list, setList] = useState([]);
  const [draft, setDraft] = useState(null);     // the sheet being edited
  const [saved, setSaved] = useState(true);
  const [tab, setTab] = useState('identity');
  const [naming, setNaming] = useState(null);   // the name typed for a new character
  const [chapter, setChapter] = useState('');   // '' = now
  const [res, setRes] = useState(null);         // resolved stats of the draft
  const [problem, setProblem] = useState('');
  const chapters = novel?.chapters?.length || 0;

  const loadList = () => call('cast.list').then(setList).catch(e => notify(e.message, 'error'));
  useEffect(() => { call('cast.library').then(setLib).catch(e => notify(e.message, 'error')); loadList(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!draft) return undefined;
    const t = setTimeout(() => call('cast.preview', draft, chapter === '' ? null : Number(chapter)).then(r => { setRes(r); setProblem(''); }).catch(e => setProblem(e.message)), 120);
    return () => clearTimeout(t);
  }, [draft, chapter]);

  const edit = patch => { setDraft(d => ({ ...d, ...patch })); setSaved(false); };
  const leave = () => saved || window.confirm('Leave this character without saving your changes?');
  const open = id => { if (!leave()) return; call('cast.get', id).then(s => { setDraft(s); setSaved(true); setTab('identity'); }).catch(e => notify(e.message, 'error')); };
  const create = name => {
    if (!name.trim()) return;
    call('cast.newId', name).then(id => {
      setDraft({ schemaVersion: 1, id, name: name.trim(), aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
      setSaved(false); setNaming(null); setTab('identity');
    }).catch(e => notify(e.message, 'error'));
  };
  const save = () => call('cast.save', draft).then(r => {
    setDraft(r.sheet); setSaved(true); loadList();
    if (r.conflicts.length) notify(`Kept the codex's ${r.conflicts.map(c => c.field).join(' and ')}: you changed it there too (codex: “${r.conflicts[0].codex}”).`, 'warn');
    else notify(`${r.sheet.name} saved.`);
  }).catch(e => notify(e.message, 'error'));
  const remove = () => {
    if (!window.confirm(`Delete ${draft.name}'s sheet? Their codex entry stays; a copy goes to the novel's backups.`)) return;
    call('cast.delete', draft.id).then(() => { setDraft(null); setSaved(true); loadList(); notify('Sheet deleted. The codex entry is kept.'); }).catch(e => notify(e.message, 'error'));
  };
  const known = list.some(s => s.id === draft?.id);

  return (
    <div className="page cast" data-tour="cast">
      <header className="page-head"><h2>Cast</h2></header>
      <div className="cast-body">
        <aside className="cast-list" aria-label="Characters">
          <button className="primary small" onClick={() => { if (leave()) setNaming(''); }}>New character</button>
          {naming != null && <input autoFocus value={naming} onChange={e => setNaming(e.target.value)} placeholder="Name, then Enter" aria-label="Name of the new character"
            onKeyDown={e => { if (e.key === 'Enter') create(naming); if (e.key === 'Escape') setNaming(null); }} />}
          {!list.length && naming == null && !draft && <p className="muted small">No characters yet. A sheet holds a character's race, body, look, stats, traits and relations; the codex and the stat windows follow it.</p>}
          <ul>
            {list.map(s => <li key={s.id}><button className={draft?.id === s.id ? 'on' : ''} onClick={() => open(s.id)}>{s.name}{s.role ? <span className="muted small"> · {s.role}</span> : null}</button></li>)}
            {draft && !known && <li><button className="on">{draft.name} <span className="muted small">(not saved)</span></button></li>}
          </ul>
        </aside>
        {draft ? <section className="cast-sheet" aria-label={`Sheet of ${draft.name}`}>
          <div className="row cast-head">
            <h3 className="grow">{draft.name}</h3>
            {!saved && <span className="tag warn">not saved</span>}
            <button className="primary small" disabled={saved && known} onClick={save}>Save</button>
            {known && <button className="small" onClick={remove}>Delete…</button>}
          </div>
          <div className="tabs" role="tablist" aria-label="Sheet parts">
            {TABS.map(([id, label]) => <button key={id} role="tab" id={`cast-tab-${id}`} aria-controls="cast-panel" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}
          </div>
          <div className="cast-panel" role="tabpanel" id="cast-panel" aria-labelledby={`cast-tab-${tab}`}>
            {problem && <p className="warn small">{problem}</p>}
            {lib && <Panel tab={tab} d={draft} edit={edit} lib={lib} res={res} list={list} chapter={chapter} setChapter={setChapter} chapters={chapters} />}
          </div>
        </section> : <p className="muted cast-empty">Pick a character, or make a new one.</p>}
      </div>
    </div>
  );
}

const TABS = [['identity', 'Identity'], ['ancestry', 'Ancestry'], ['body', 'Body'], ['look', 'Look'], ['anatomy', 'Anatomy'], ['stats', 'Stats'], ['traits', 'Traits & handicaps'], ['skills', 'Skills'], ['relations', 'Relations'], ['notes', 'Notes']];
const STAT_NAMES = { STR: 'Strength', AGI: 'Agility', VIT: 'Vitality', INT: 'Intelligence', WIS: 'Wisdom', PER: 'Perception', CHA: 'Charisma', MAN: 'Mana' };
const BUILDS = ['frail', 'slender', 'lean', 'average', 'athletic', 'stocky', 'heavy', 'massive'];
const num = v => (v === '' || v == null ? undefined : Number(v));

/** One tab of the sheet. @param {{ tab: string, d: any, edit: (p: any) => void, lib: any, res: any, list: any[], chapter: string, setChapter: (c: string) => void, chapters: number }} props */
function Panel({ tab, d, edit, lib, res, list, chapter, setChapter, chapters }) {
  const raceName = useMemo(() => Object.fromEntries(lib.races.map(r => [r.id, r.name])), [lib]);
  if (tab === 'identity') return (
    <div className="cast-form">
      <label>Name<input value={d.name} onChange={e => edit({ name: e.target.value })} /></label>
      <label>Aliases<input value={(d.aliases || []).join(', ')} onChange={e => edit({ aliases: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} placeholder="Other names, separated by commas" /></label>
      <label>Age<input type="number" min={0} value={d.age ?? ''} onChange={e => edit({ age: num(e.target.value) })} style={{ width: 90 }} /></label>
      {d.age != null && d.age < 18 && <p className="warn small">Under 18: Inkwright makes no pictures, posed renders or turntables of this character (the same rule as portraits).</p>}
      <label>Sex<select value={d.sex || 'other'} onChange={e => edit({ sex: e.target.value })}><option value="female">Female</option><option value="male">Male</option><option value="other">Other / not set</option></select></label>
      <label>Role in the story<input value={d.role || ''} onChange={e => edit({ role: e.target.value })} placeholder="e.g. main character, mentor, rival" /></label>
    </div>
  );
  if (tab === 'ancestry') {
    const set = (i, patch) => edit({ ancestry: d.ancestry.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
    return (
      <div className="cast-form">
        <p className="muted small">One race, or a mix: the race modifiers are averaged by share. Body regions for chimeras come next.</p>
        {d.ancestry.map((a, i) => <div key={i} className="row">
          <label className="grow">Race {i + 1}<select value={a.race} onChange={e => set(i, { race: e.target.value })} aria-label={`Race ${i + 1}`}>{lib.races.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <label>Share<input type="number" min={0} max={1} step={0.05} value={a.share} onChange={e => set(i, { share: Number(e.target.value) })} aria-label={`Share of race ${i + 1}`} style={{ width: 80 }} /></label>
          {d.ancestry.length > 1 && <button className="icon small" aria-label={`Remove race ${i + 1}`} onClick={() => edit({ ancestry: d.ancestry.filter((_, j) => j !== i) })}>×</button>}
        </div>)}
        <div className="row"><button className="small" onClick={() => edit({ ancestry: [...d.ancestry, { race: 'human', share: 0.5 }] })}>Add a race</button></div>
        <label>Overlays<select multiple value={d.overlays || []} onChange={e => edit({ overlays: [...e.target.selectedOptions].map(o => o.value) })} size={5}>{lib.overlays.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      </div>
    );
  }
  if (tab === 'body') {
    const b = d.body || {};
    const set = patch => edit({ body: Object.fromEntries(Object.entries({ ...b, ...patch }).filter(([, v]) => v !== undefined)) });
    const main = [...d.ancestry].sort((x, y) => y.share - x.share)[0];
    const typical = lib.races.find(r => r.id === main?.race)?.heights?.[d.sex === 'male' ? 'male' : 'female'];
    return (
      <div className="cast-form">
        <label>Height (cm)<input type="number" min={1} value={b.heightCm ?? ''} placeholder={typical ? String(typical) : ''} onChange={e => set({ heightCm: num(e.target.value) })} style={{ width: 100 }} /></label>
        <label>Weight (kg)<input type="number" min={1} value={b.weightKg ?? ''} onChange={e => set({ weightKg: num(e.target.value) })} style={{ width: 100 }} /></label>
        <label>Build<select value={b.build || ''} onChange={e => set({ build: e.target.value || undefined })}><option value="">From the race</option>{BUILDS.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Muscle<input type="range" min={0} max={1} step={0.05} value={b.muscle ?? 0.5} onChange={e => set({ muscle: Number(e.target.value) })} /></label>
        <label>Body fat<input type="range" min={0} max={1} step={0.05} value={b.bodyFat ?? 0.25} onChange={e => set({ bodyFat: Number(e.target.value) })} /></label>
        <p className="muted small">Empty fields come from the race{typical ? ` (typical height ${typical} cm)` : ''}. The 3D views read these values later.</p>
      </div>
    );
  }
  if (tab === 'look') return (
    <div className="cast-form">
      <label>Description<textarea rows={5} value={d.look?.description || ''} onChange={e => edit({ look: { ...(d.look || {}), description: e.target.value } })} placeholder="What others see first: face, hair, eyes, how they move. It becomes the codex entry's appearance." /></label>
      <label>Outfit<select value={d.outfit || 'base-layer'} onChange={e => edit({ outfit: e.target.value })}>{lib.outfits.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <p className="muted small">The base layer is always worn under any outfit and can't be taken off.</p>
    </div>
  );
  if (tab === 'anatomy') return (
    <div className="cast-form">
      <label>Skeleton<select value={d.anatomy?.skeleton || 'standard'} onChange={e => edit({ anatomy: { ...(d.anatomy || {}), skeleton: e.target.value } })}>{lib.skeletons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <p className="muted small">Organs and mana channels come with the chimera editor.</p>
    </div>
  );
  if (tab === 'stats') {
    const sb = d.statsBase || {};
    return (
      <div className="cast-form">
        <div className="row">
          <label>Stats at chapter<input type="number" min={1} max={Math.max(1, chapters)} value={chapter} placeholder="now" onChange={e => setChapter(e.target.value)} style={{ width: 80 }} /></label>
          <input type="range" min={1} max={Math.max(1, chapters)} value={chapter || Math.max(1, chapters)} onChange={e => setChapter(e.target.value)} aria-label="Chapter slider" className="grow" disabled={!chapters} />
          <button className="small" disabled={chapter === ''} onClick={() => setChapter('')}>Now</button>
        </div>
        <table className="cast-stats">
          <thead><tr><th>Stat</th><th>Value</th><th>Your adjustment</th></tr></thead>
          <tbody>{Object.entries(STAT_NAMES).map(([id, name]) => {
            const parts = res?.breakdown?.[id] || [];
            const why = parts.map(p => (p.label === 'Baseline' || /ledger/.test(p.label) ? `${p.label}: ${p.value}` : `${p.label} ${p.value > 0 ? '+' : ''}${p.value}`)).join(' · ');
            return <tr key={id} data-stat={id} title={why}>
              <th>{name}</th><td><b>{res?.stats?.[id] ?? '…'}</b>{parts.some(p => /ledger/.test(p.label)) && <span className="muted small"> (story)</span>}</td>
              <td><input type="number" value={sb[id] ?? ''} onChange={e => edit({ statsBase: Object.fromEntries(Object.entries({ ...sb, [id]: num(e.target.value) }).filter(([, v]) => v !== undefined)) })} aria-label={`Your adjustment to ${name}`} style={{ width: 70 }} /></td>
            </tr>;
          })}</tbody>
        </table>
        <p className="muted small">Hover a stat to see where it comes from. Human is 10 in every stat; the race adds or takes away; the story's own numbers (the ledger) win at the chapter picked.</p>
        {res?.block && <details><summary>Status window</summary><pre className="cast-block">{res.block.replace(/^```stat-status\n|\n```$/g, '')}</pre></details>}
      </div>
    );
  }
  if (tab === 'traits') {
    const on = new Set([...(d.traits || []), ...(d.handicaps || [])]);
    const toggle = t => {
      const key = t.kind === 'handicap' ? 'handicaps' : 'traits';
      const cur = d[key] || [];
      edit({ [key]: cur.includes(t.id) ? cur.filter(x => x !== t.id) : [...cur, t.id] });
    };
    return <TraitPicker lib={lib} on={on} toggle={toggle} />;
  }
  if (tab === 'skills') return (
    <div className="cast-form">
      {(d.skills || []).length ? <ul>{d.skills.map((s, i) => <li key={i}>{s.skill} <span className="muted small">· {s.status}{s.fromChapter != null ? ` from chapter ${s.fromChapter}` : ''}</span></li>)}</ul>
        : <p className="muted small">No skills yet. Skills and skill trees come with the power systems.</p>}
    </div>
  );
  if (tab === 'relations') {
    const others = list.filter(s => s.id !== d.id);
    const rel = d.relations || [];
    const set = (i, patch) => edit({ relations: rel.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    return (
      <div className="cast-form">
        {!others.length && <p className="muted small">Save another character first; relations link two sheets.</p>}
        {rel.map((r, i) => <div key={i} className="row">
          <select value={r.to} onChange={e => set(i, { to: e.target.value })} aria-label={`Relation ${i + 1}: who`}>{others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <select value={r.type} onChange={e => set(i, { type: e.target.value })} aria-label={`Relation ${i + 1}: kind`}>{lib.relations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input type="number" min={-5} max={5} value={r.strength ?? 0} onChange={e => set(i, { strength: Number(e.target.value) })} aria-label={`Relation ${i + 1}: strength from −5 to 5`} style={{ width: 70 }} />
          <button className="icon small" aria-label={`Remove relation ${i + 1}`} onClick={() => edit({ relations: rel.filter((_, j) => j !== i) })}>×</button>
        </div>)}
        {others.length > 0 && <div className="row"><button className="small" onClick={() => edit({ relations: [...rel, { to: others[0].id, type: lib.relations[0]?.id, strength: 0 }] })}>Add a relation</button></div>}
      </div>
    );
  }
  return (
    <div className="cast-form">
      <label>Notes<textarea rows={10} value={d.notes || ''} onChange={e => edit({ notes: e.target.value })} placeholder={`Anything else about ${d.name}: ${raceName[d.ancestry[0]?.race] || ''} history, secrets, voice.`} /></label>
    </div>
  );
}

/** Traits and handicaps, searchable, picked by clicking. @param {{ lib: any, on: Set<string>, toggle: (t: any) => void }} props */
function TraitPicker({ lib, on, toggle }) {
  const [q, setQ] = useState('');
  const shown = lib.traits.filter(t => on.has(t.id) || !q || `${t.name} ${t.category} ${t.description}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="cast-form">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search traits and handicaps" aria-label="Search traits and handicaps" />
      <div className="cast-chips">
        {shown.slice(0, 120).map(t => <button key={t.id} className={`chip${on.has(t.id) ? ' on' : ''}${t.kind === 'handicap' ? ' handicap' : ''}`} aria-pressed={on.has(t.id)} title={t.description} onClick={() => toggle(t)}>{t.name}</button>)}
      </div>
      <p className="muted small">Picked ones are highlighted; handicaps have a dashed border.</p>
    </div>
  );
}
