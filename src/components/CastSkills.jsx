import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import { clashes } from '../skillRules.js';
import Sections, { Section } from './Sections.jsx';
import SkillAdvice from './SkillAdvice.jsx';
import SkillTimeline from './SkillTimeline.jsx';
import { useUndone } from '../undo.js';
const SkillTree = lazy(() => import('./SkillTree.jsx'));

export const STATUS = [['known', 'Known'], ['learning', 'Learning'], ['planned', 'Planned'], ['locked', 'Locked'], ['lost', 'Lost']];
const LABELS = Object.fromEntries(STATUS);
const num = (/** @type {string} */ v) => (v === '' || !Number.isFinite(Number(v)) ? undefined : Math.max(0, Math.round(Number(v))));

/**
 * The Skills tab of a sheet (Builders M14 item 10, ADR 075): what this character can do, and from which chapter to which.
 * Kept with the sheet's own Save; the author's own skills are saved at once, for the whole novel.
 * @param {{ d: any, edit: (patch: any) => void, ctx: any, chapters: number, traits?: { id: string, name: string }[] }} props
 */
export default function CastSkills({ d, edit, ctx, chapters, traits = [] }) {
  const { notify, setView } = ctx;
  const [lib, setLib] = useState(/** @type {any} */ (null));
  const [form, setForm] = useState(/** @type {any} */ (null));   // the own skill being made or changed
  const [show, setShow] = useState('list');
  const [advice, setAdvice] = useState(false);
  const load = () => call('skills.library').then(setLib).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(load);
  const byId = useMemo(() => new Map((lib?.skills || []).map((/** @type {any} */ k) => [k.id, k])), [lib]);
  const wrongs = useMemo(() => (lib ? clashes(d, lib) : []), [d, lib]);
  if (!lib) return <p className="muted">Loading…</p>;
  const mine = d.skills || [];
  const set = (/** @type {number} */ i, /** @type {any} */ patch) => edit({ skills: mine.map((/** @type {any} */ s, /** @type {number} */ j) => (j === i ? { ...s, ...patch } : s)) });
  const rank = (/** @type {any} */ k) => lib.ranks.find((/** @type {any} */ r) => r.id === k.rank)?.name || (k.was ? `${k.was}, not on your ladder` : 'no rank');
  const saveOwn = () => call('skills.save', form).then(async k => {
    const isNew = !form.id;
    await load(); setForm(null);
    if (isNew) edit({ skills: [...mine, { skill: k.id, status: 'known' }] });
  }).catch(e => notify(e.message, 'error'));
  const removeOwn = (/** @type {any} */ k) => {
    call('skills.remove', k.id).then(() => { setForm(null); load(); }).catch(e => notify(e.message, 'error'));
  };

  return (
    <div className="cast-skills">
      {lib.problem && <p className="warn small">{lib.problem}</p>}
      {!lib.system && <p className="muted small">Ready-made skills come with a power system. <button className="link" onClick={() => setView('powers')}>Choose one</button>, or add skills of your own.</p>}
      {lib.ranks.length > 0 && <div className="row wrap skill-place">
        <label>Rank now<select value={d.rank || ''} onChange={e => edit({ rank: e.target.value || undefined })}><option value="">Not set</option>{lib.ranks.map((/** @type {any} */ r) => <option key={r.id} value={r.id}>{r.name || 'Unnamed'}</option>)}
          {d.rank && !lib.ranks.some((/** @type {any} */ r) => r.id === d.rank) && <option value={d.rank}>{d.rank} (not on your ladder)</option>}</select></label>
        <details><summary>Affinities: {(d.affinities || []).map((/** @type {string} */ a) => lib.affinities.find((/** @type {any} */ x) => x.id === a)?.name || a).join(', ') || 'none chosen'}</summary>
          <div className="cast-chips" role="group" aria-label="Affinities">{lib.affinities.map((/** @type {any} */ a) => { const on = (d.affinities || []).includes(a.id); return <button key={a.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => edit({ affinities: on ? d.affinities.filter((/** @type {string} */ x) => x !== a.id) : [...(d.affinities || []), a.id] })}>{a.name || 'Unnamed'}</button>; })}</div></details>
      </div>}
      <div className="seg" role="group" aria-label="Show skills as">{[['list', 'List'], ['tree', 'Tree'], ['timeline', 'Timeline']].map(([id, label]) => <button key={id} className={show === id ? 'on' : ''} aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>)}</div>
      {show === 'tree' && <Suspense fallback={<p className="muted">Loading…</p>}><SkillTree sheet={d} chapters={chapters} traits={traits} lib={lib} mine={mine} labels={LABELS} rank={rank} onAdd={(id, status) => edit({ skills: [...mine, { skill: id, status }] })}
        onTake={(next, count) => { edit({ skills: next.skills, ...(next.rank !== d.rank ? { rank: next.rank } : {}) }); notify(`${count === 1 ? 'One change is' : `${count} changes are`} in the sheet. Save to keep them.`, 'info'); }} /></Suspense>}
      {show === 'timeline' && <SkillTimeline mine={mine} nameOf={id => byId.get(id)?.name || id} labels={LABELS} chapters={chapters} />}
      {show === 'list' && <Sections page="cast.skills" label="Skills" level="h4" parts={[{ id: 'mine', title: `Skills of ${d.name || 'this character'}` }, { id: 'add', title: 'Add a skill', off: !lib.skills.length }]}>
      <Section id="mine" note={mine.length ? String(mine.length) : ''}>
      {!mine.length && <p className="muted small">No skills yet.</p>}
      {mine.map((/** @type {any} */ s, /** @type {number} */ i) => {
        const k = byId.get(s.skill), name = k?.name || s.skill;
        const wrong = s.fromChapter != null && s.untilChapter != null && s.untilChapter < s.fromChapter;
        return <div key={`${s.skill}-${i}`} className="skill-row" role="group" aria-label={name}>
          <div className="row"><b>{name}</b><span className="muted small grow">{k ? `${k.type} · ${rank(k)}` : 'not in this novel\'s skills any more'}</span>
            {k && !lib.locked && <button className="link small" aria-label={`Change ${name}`} onClick={() => setForm({ ...k })}>Change skill…</button>}
            <button className="icon small" aria-label={`Remove ${name}`} onClick={() => edit({ skills: mine.filter((/** @type {any} */ _s, /** @type {number} */ j) => j !== i) })}>×</button></div>
          {k?.effect && <span className="small">{k.effect}</span>}
          <div className="row">
            <label>Status<select value={s.status} onChange={e => set(i, { status: e.target.value })}>{STATUS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label>From chapter<input type="number" min={0} value={s.fromChapter ?? ''} onChange={e => set(i, { fromChapter: num(e.target.value) })} placeholder="start" /></label>
            <label>Until chapter<input type="number" min={0} value={s.untilChapter ?? ''} onChange={e => set(i, { untilChapter: num(e.target.value) })} placeholder="open" /></label>
            <label>Level<input value={s.level ?? ''} onChange={e => set(i, { level: e.target.value || undefined })} style={{ width: 90 }} /></label>
            <label className="grow">Note<input value={s.note || ''} onChange={e => set(i, { note: e.target.value || undefined })} /></label>
          </div>
          {wrong && <p className="warn small">It ends before it begins.</p>}
          {wrongs.filter(w => w.skill === s.skill).map(w => <p key={w.text} className="warn small">{w.text}</p>)}
          {s.status === 'planned' && s.fromChapter != null && s.fromChapter <= chapters && <p className="muted small">Chapter {s.fromChapter} is written. Is it known by now?</p>}
        </div>;
      })}
      {advice ? <SkillAdvice sheet={d} ctx={ctx} ready={!lib.ranks.length || lib.ranks.some((/** @type {any} */ r) => r.id === d.rank)} onClose={() => setAdvice(false)} onPlan={(id, chapter) => edit({ skills: [...mine, { skill: id, status: 'planned', fromChapter: chapter }] })} />
        : lib.skills.length > 0 && <button className="small" onClick={() => setAdvice(true)}>Suggest skills…</button>}
      {form ? <SkillForm form={form} setForm={setForm} lib={lib} onSave={saveOwn} onRemove={form.own ? () => removeOwn(form) : null} />
        : !lib.locked && <button className="small" onClick={() => setForm({ name: '', type: lib.types[0], rank: '', effect: '', limits: [], affinities: [], evolvesInto: [], prerequisites: { stats: {}, traits: [], skills: [] } })}>New skill of your own…</button>}
      </Section>
      <Section id="add">{lib.skills.length > 0 && <Picker lib={lib} rank={rank} have={new Set(mine.map((/** @type {any} */ s) => s.skill))} onPick={id => edit({ skills: [...mine, { skill: id, status: 'known' }] })} />}</Section>
      </Sections>}
    </div>
  );
}

/** The novel's skills to pick from. @param {{ lib: any, rank: (k: any) => string, have: Set<string>, onPick: (id: string) => void }} props */
function Picker({ lib, rank, have, onPick }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState('');
  const words = q.toLowerCase().trim();
  const shown = lib.skills.filter((/** @type {any} */ k) => !have.has(k.id) && (!r || (r === 'none' ? !k.rank : k.rank === r)) && (!words || `${k.name} ${k.type} ${k.effect} ${(k.tags || []).join(' ')} ${k.affinities.join(' ')}`.toLowerCase().includes(words)));
  return (
    <>
      <div className="row"><input className="grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, effect or element" aria-label="Search skills" />
        <select value={r} onChange={e => setR(e.target.value)} aria-label="Rank"><option value="">Every rank</option>{lib.ranks.map((/** @type {any} */ x) => <option key={x.id} value={x.id}>{x.name || 'Unnamed'}</option>)}<option value="none">Not on your ladder</option></select></div>
      <div className="skill-pick">{shown.slice(0, 60).map((/** @type {any} */ k) => <button key={k.id} aria-label={`Add ${k.name}`} onClick={() => onPick(k.id)}><b>{k.name}{k.own ? <span className="tag">yours</span> : null}</b><span className="muted small">{k.type} · {rank(k)}</span><span className="small">{k.effect}</span></button>)}</div>
      <p className="muted small" role="status">{!shown.length ? 'No skill fits.' : shown.length > 60 ? `60 of ${shown.length} shown. Search to find the others.` : `${shown.length} ${shown.length === 1 ? 'skill' : 'skills'}.`}</p>
    </>
  );
}

/** @param {{ form: any, setForm: (f: any) => void, lib: any, onSave: () => void, onRemove: (() => void) | null }} props */
function SkillForm({ form, setForm, lib, onSave, onRemove }) {
  const set = (/** @type {any} */ patch) => setForm({ ...form, ...patch });
  const types = [...new Set([...lib.types, form.type])];
  const others = lib.skills.filter((/** @type {any} */ k) => k.id !== form.id);
  const nameOf = (/** @type {string} */ id) => lib.skills.find((/** @type {any} */ k) => k.id === id)?.name || id;
  /** @type {(label: string, ids: string[], put: (ids: string[]) => void) => any} */
  const links = (label, ids, put) => <fieldset><legend>{label}</legend>
    <div className="row wrap">{ids.map(id => <button key={id} className="chip on" aria-label={`Remove ${nameOf(id)}`} onClick={() => put(ids.filter(x => x !== id))}>{nameOf(id)} ×</button>)}
      <select value="" aria-label={`${label}: add`} onChange={e => put([...ids, e.target.value])}><option value="">Add…</option>{others.filter((/** @type {any} */ k) => !ids.includes(k.id)).map((/** @type {any} */ k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div></fieldset>;
  return (
    <section className="cast-form skill-form" aria-label={form.id ? `Change ${form.name}` : 'New skill'}>
      <h4>{form.id ? `Change ${form.name}` : 'New skill'} <span className="muted small">for everyone in this novel</span></h4>
      <label>Skill name<input value={form.name} onChange={e => set({ name: e.target.value })} /></label>
      <div className="row"><label>Kind<select value={form.type} onChange={e => set({ type: e.target.value })}>{types.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
        <label>Needs rank<select value={form.rank} onChange={e => set({ rank: e.target.value })}><option value="">None</option>{lib.ranks.map((/** @type {any} */ r) => <option key={r.id} value={r.id}>{r.name || 'Unnamed'}</option>)}</select></label></div>
      <label>What it does<textarea rows={2} value={form.effect} onChange={e => set({ effect: e.target.value })} /></label>
      <label>Limits, one per line<textarea rows={2} value={form.limits.join('\n')} onChange={e => set({ limits: e.target.value.split('\n') })} /></label>
      {links('Skills it needs first', form.prerequisites.skills, skills => set({ prerequisites: { ...form.prerequisites, skills } }))}
      {links('What it can turn into', form.evolvesInto, evolvesInto => set({ evolvesInto }))}
      <div className="row"><button className="primary small" disabled={!form.name.trim()} onClick={onSave}>Save skill</button><button className="small" onClick={() => setForm(null)}>Cancel</button>
        {onRemove && <button className="small" onClick={onRemove}>{form.changed ? 'Undo my changes…' : 'Delete skill…'}</button>}</div>
    </section>
  );
}
