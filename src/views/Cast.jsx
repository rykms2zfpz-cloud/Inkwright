import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import { CommaField } from '../components/CommaField.jsx';
import { call, on } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import CastPsych from '../components/CastPsych.jsx';
import Figure from '../components/Figure.jsx';
import CastStudio from '../components/CastStudio.jsx';
import CastModels from '../components/CastModels.jsx';
import CastPoster from '../components/CastPoster.jsx';
import CastDescribe from '../components/CastDescribe.jsx';
import CastImport from '../components/CastImport.jsx';
import BibleExport from '../components/BibleExport.jsx';
import CastSkills from '../components/CastSkills.jsx';
import CastTalk from '../components/CastTalk.jsx';
import { useAsked } from '../askPage.js';
import CastCompare from '../components/CastCompare.jsx';
import { applyChanges } from '../castDescribe.js';
import { assignRegion, baseIndex, isChimera, setChimera, sourceOf, STAT_REGIONS } from '../castRegions.js';
import { useOwnUndo, useUndone } from '../undo.js';
import { useSpot } from '../visits.js';

/**
 * The Cast (Builders M13 item 4, ADR 055): every character as a sheet. A list on the left, the sheet in tabs on the
 * right. The stats follow the ancestry and the author's adjustments, and the numbers the story set (the ledger) at
 * the chapter picked; each stat shows where its value comes from. Nothing is written until Save.
 * @param {{ ctx: any }} props
 */
/** Changes that were not saved when the author went to another page; they wait here. @type {{ root: string, draft: any } | null} */
let unsaved = null;
const LAST = 'cast.last';   // the sheet you looked at last, until Inkwright closes

export default function Cast({ ctx }) {
  const { notify, novel } = ctx;
  const [lib, setLib] = useState(null);
  const [list, setList] = useState([]);
  const [kept] = useState(() => (unsaved?.root === novel.root ? unsaved : null));   // changes you left the page with
  const [draft, setDraft] = useState(kept?.draft || null);     // the sheet being edited
  const [saved, setSaved] = useState(!kept);
  const [tab, setTab] = useState('identity');
  const [naming, setNaming] = useState(null);   // the name typed for a new character
  const [chapter, setChapter] = useState('');   // '' = now
  const [res, setRes] = useState(null);         // resolved stats of the draft
  const [problem, setProblem] = useState('');
  const [poster, setPoster] = useState(false);  // the poster window is open
  const [models, setModels] = useState(false);  // the 3D models form is open
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [telling, setTelling] = useState('');   // id of the sheet being filled from a description
  const chapters = novel?.chapters?.length || 0;

  const loadList = () => call('cast.list').then(setList).catch(e => notify(e.message, 'error'));
  useEffect(() => { call('cast.library').then(setLib).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!draft) return undefined;
    const t = setTimeout(() => call('cast.preview', draft, chapter === '' ? null : Number(chapter)).then(r => { setRes(r); setProblem(''); }).catch(e => setProblem(e.message)), 120);
    return () => clearTimeout(t);
  }, [draft, chapter]);

  // A choice made in Studio's panel was saved (14b): show it, unless the author has unsaved edits here
  useEffect(() => on('studio', e => {
    if (e?.stopped) notify(e.stopped, 'warn');
    if (!e?.saved) return;
    loadList();
    if (draft?.id !== e.saved) return;
    if (saved) call('cast.get', e.saved).then(s => setDraft(s)).catch(() => {});
    else notify(`${draft.name} was changed in Studio. Your unsaved edits here are kept; Save would replace the Studio change.`, 'warn');
  }), [draft?.id, draft?.name, saved]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+Z on a sheet: first the changes that are not saved yet, then what the page did (ADR 151)
  const past = useRef(/** @type {{ id: string, back: any[], on: any[], what: string, at: number }} */ ({ id: '', back: [], on: [], what: '', at: 0 }));
  const mine = () => { if (past.current.id !== draft?.id) past.current = { id: draft?.id, back: [], on: [], what: '', at: 0 }; return past.current; };
  const edit = patch => {
    const p = mine(), what = Object.keys(patch).join();
    if (p.what !== what || Date.now() - p.at > 1500) { p.back.push(draft); if (p.back.length > 100) p.back.shift(); }   // typing in one field is one step
    Object.assign(p, { what, at: Date.now(), on: [] });
    setDraft(d => ({ ...d, ...patch })); setSaved(false);
  };
  useOwnUndo('cast', again => {
    if (!draft) return null;
    const p = mine(), to = (again ? p.on : p.back).pop();
    if (!to) return null;
    (again ? p.back : p.on).push(draft); p.what = '';
    setDraft(to); setSaved(false);
    return again ? 'Done again in this sheet. Save to keep it.' : 'Undone in this sheet. Save to keep it.';
  });
  useUndone(() => loadList());
  const shown = useRef(false);   // a sheet was opened, by the author, by Ctrl+K or below
  const leave = () => saved || window.confirm('Leave this character without saving your changes?');
  const open = (id, at = 'identity') => { if (!leave()) return; shown.current = true; sessionStorage.setItem(LAST, id); setImporting(false); call('cast.get', id).then(s => { setDraft(s); setSaved(true); setTab(at); }).catch(e => notify(e.message, 'error')); };
  useEffect(() => { unsaved = saved || !draft ? null : { root: novel.root, draft }; }, [draft, saved, novel.root]);
  useSpot('cast', { id: draft?.id, tab, chapter }, true, s => { setChapter(s.chapter || ''); if (draft?.id === s.id) setTab(s.tab); else if (s.id) open(s.id, s.tab); });
  // Ctrl+K: "Kael at chapter 300". The sheet that is open stays open, with its unsaved changes
  useAsked('cast', true, a => { setChapter(a.chapter ? String(a.chapter) : ''); if (draft?.id === a.id) { setImporting(false); setTab(a.tab); } else open(a.id, a.tab); });
  // the page opens at the sheet you looked at last, or at the first one, instead of half empty
  const first = useEffectEvent((/** @type {any[]} */ all) => {
    if (shown.current || !all.length || draft || naming != null) return;
    open((all.find(s => s.id === sessionStorage.getItem(LAST)) || all[0]).id);
  });
  useEffect(() => { call('cast.list').then(all => { setList(all); first(all); }).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const create = name => {
    if (!name.trim()) return;
    shown.current = true;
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
    if (!leave()) return;
    call('cast.delete', draft.id).then(() => { setDraft(null); setSaved(true); loadList(); }).catch(e => notify(e.message, 'error'));
  };
  const known = list.some(s => s.id === draft?.id);

  return (
    <div className="page cast" data-tour="cast">
      <header className="page-head"><h1>Cast</h1>
        <div className="row studio-bar">
          <button className="small" data-tour="bible-export" onClick={() => setExporting(true)}>Export to Story Bible…</button>
          {!CLAUDE_ONLY && <CastStudio id={draft && saved && known ? draft.id : null} cast={list} notify={notify} />}
          {!CLAUDE_ONLY && <button className="small" disabled={!lib} onClick={() => setModels(true)} title="Add your own models for Inkwright Studio">3D models…</button>}
        </div></header>
      {exporting && <BibleExport ctx={ctx} unsaved={draft && !saved ? draft.name : ''} onClose={() => setExporting(false)} />}
      {poster && draft && <CastPoster id={draft.id} name={draft.name} chapters={chapters} notify={notify} onClose={() => setPoster(false)} />}
      {models && lib && <CastModels lib={lib} notify={notify} onClose={() => setModels(false)} />}
      <div className="cast-body">
        <aside className="cast-list" aria-label="Characters" data-tour="cast-new">
          {(list.length > 0 || draft) && <button className="primary small" onClick={() => { if (leave()) setNaming(''); }}>New character</button>}
          <button className="small" disabled={!lib} aria-expanded={importing} onClick={() => setImporting(!importing)}>Import cast…</button>
          {naming != null && <input autoFocus value={naming} onChange={e => setNaming(e.target.value)} placeholder="Name, then Enter" aria-label="Name of the new character"
            onKeyDown={e => { if (e.key === 'Enter') create(naming); if (e.key === 'Escape') setNaming(null); }} />}
          {!list.length && naming == null && !draft && <p className="muted small">No characters yet.</p>}
          <ul>
            {list.map(s => <li key={s.id}><button className={draft?.id === s.id ? 'on' : ''} onClick={() => open(s.id)}>{s.name}{s.role ? <span className="muted small"> · {s.role}</span> : null}{s.draft ? <span className="tag">draft</span> : null}</button></li>)}
            {draft && !known && <li><button className="on">{draft.name} <span className="muted small">(not saved)</span></button></li>}
          </ul>
        </aside>
        {importing && lib ? <CastImport lib={lib} notify={notify} onClose={() => setImporting(false)} onDone={() => { setImporting(false); loadList(); }} />
        : draft ? <section className="cast-sheet" aria-label={`Sheet of ${draft.name}`}>
          <div className="row cast-head">
            <h3 className="grow">{draft.name}</h3>
            {!saved && <span className="tag warn">not saved</span>}
            <button className="small" onClick={() => setTelling(telling === draft.id ? '' : draft.id)} aria-expanded={telling === draft.id}>Fill from a description…</button>
            <button className="primary small" disabled={saved && known && !draft.draft} onClick={save}>Save</button>
            {known && <button className="small" disabled={!saved} title={saved ? 'A picture with stats and skills, for your readers' : 'Save the sheet first'} onClick={() => setPoster(true)}>Poster…</button>}
            {known && <button className="small" onClick={remove}>Delete…</button>}
          </div>
          {telling === draft.id && <CastDescribe key={draft.id} sheet={draft} ctx={ctx} onClose={() => setTelling('')}
            onApply={c => { edit(applyChanges(draft, c)); setTelling(''); notify(`${c.length === 1 ? 'One change is' : `${c.length} changes are`} in the sheet. Save to keep them.`, 'info'); }} />}
          <div className="tabs" role="tablist" aria-label="Sheet parts">
            {TABS.map(([id, label]) => <button key={id} role="tab" id={`cast-tab-${id}`} aria-controls="cast-panel" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}
          </div>
          <div className="cast-beside">
          <div className="cast-panel" role="tabpanel" id="cast-panel" aria-labelledby={`cast-tab-${tab}`}>
            {draft.draft && <p className="small">This is a draft, made from what your novel says. Check it, then press Save: only then does it reach the codex.</p>}
            {problem && <p className="warn small">{problem}</p>}
            {lib && <Panel tab={tab} d={draft} edit={edit} lib={lib} res={res} list={list} chapter={chapter} setChapter={setChapter} chapters={chapters} ctx={ctx} saved={saved && known} known={known} />}
          </div>
          {WITH_FIGURE.has(tab) && <Figure key={draft.id} sheet={draft} />}
          </div>
        </section> : list.length ? <p className="muted cast-empty">Pick a character, or make a new one.</p>
          : <EmptyPage start="New character" onStart={() => setNaming('')} onExample={() => ctx.openHelp('cast')}>Every character gets a sheet with race, body, look, stats, traits and relations. The codex, the stat windows and the pictures follow it.</EmptyPage>}
      </div>
    </div>
  );
}

const WITH_FIGURE = new Set(['identity', 'ancestry', 'body', 'look']);   // the tabs whose fields change the figure
const TABS = [['identity', 'Identity'], ['ancestry', 'Ancestry'], ['body', 'Body'], ['look', 'Look'], ['anatomy', 'Anatomy'], ['stats', 'Stats'], ['traits', 'Traits & handicaps'], ['skills', 'Skills'], ['relations', 'Relations'], ['psychology', 'Psychology'], ['talk', 'Talk'], ['notes', 'Notes']].filter(([id]) => !CLAUDE_ONLY || id !== 'talk');   // a character is only played by a model on this PC
const STAT_NAMES = { STR: 'Strength', AGI: 'Agility', VIT: 'Vitality', INT: 'Intelligence', WIS: 'Wisdom', PER: 'Perception', CHA: 'Charisma', MAN: 'Mana' };
const BUILDS = ['frail', 'slender', 'lean', 'average', 'athletic', 'stocky', 'heavy', 'massive'];
const SWATCH = ['#b5651d', '#3f7cac', '#5a9a4a', '#9b59b6', '#c0392b', '#d4a017'];
const LABEL = { head: 'Head', face: 'Face', eyes: 'Eyes', ears: 'Ears', horns: 'Horns', torso: 'Torso', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet', tail: 'Tail', wings: 'Wings', skin: 'Skin', bones: 'Bones', organs: 'Organs', blood: 'Blood', channels: 'Mana channels' };
// The outline: each region one group of shapes (drawn back to front)
const SHAPES = {
  wings: <><path d="M78 92 C30 60 12 110 40 150 C52 130 66 118 78 112Z" /><path d="M122 92 C170 60 188 110 160 150 C148 130 134 118 122 112Z" /></>,
  tail: <path d="M110 170 L162 228 L150 242 L104 182Z" />,
  legs: <><rect x="78" y="176" width="19" height="84" rx="8" /><rect x="103" y="176" width="19" height="84" rx="8" /></>,
  feet: <><ellipse cx="84" cy="268" rx="13" ry="7" /><ellipse cx="116" cy="268" rx="13" ry="7" /></>,
  arms: <><rect x="54" y="78" width="16" height="86" rx="8" /><rect x="130" y="78" width="16" height="86" rx="8" /></>,
  hands: <><circle cx="62" cy="172" r="9" /><circle cx="138" cy="172" r="9" /></>,
  torso: <rect x="74" y="72" width="52" height="108" rx="14" />,
  ears: <><ellipse cx="74" cy="40" rx="7" ry="11" /><ellipse cx="126" cy="40" rx="7" ry="11" /></>,
  head: <circle cx="100" cy="40" r="24" />,
  horns: <><path d="M86 20 L80 2 L94 16Z" /><path d="M114 20 L120 2 L106 16Z" /></>,
  eyes: <><circle cx="91" cy="38" r="4.5" /><circle cx="109" cy="38" r="4.5" /></>,
};
const INSIDE = ['face', 'skin', 'bones', 'organs', 'blood', 'channels'];

/**
 * The chimera region editor: pick a race to paint with, then click body parts on the outline (or the parts inside
 * the body below it). A part nobody painted comes from the base body (largest share) and is drawn faded.
 * @param {{ ancestry: any[], raceName: Record<string, string>, onAssign: (i: number, region: string) => void }} props
 */
function BodyMap({ ancestry, raceName, onAssign }) {
  const [brush, setBrush] = useState(0);
  const pen = Math.min(brush, ancestry.length - 1);
  const label = r => { const i = sourceOf(ancestry, r); const own = (ancestry[i].regions || []).includes(r); return `${LABEL[r]}: ${raceName[ancestry[i].race] || ancestry[i].race}${own ? '' : ' (base body)'}${STAT_REGIONS.has(r) ? '' : ', looks only'}`; };
  const region = r => {
    const i = sourceOf(ancestry, r);
    return { 'data-region': r, role: 'button', tabIndex: 0, 'aria-label': label(r), 'data-own': (ancestry[i].regions || []).includes(r) ? 'yes' : 'no', style: { '--c': SWATCH[i % SWATCH.length] },
      onClick: () => onAssign(pen, r), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAssign(pen, r); } } };
  };
  return (
    <div className="cast-map">
      <fieldset className="cast-brush"><legend>Paint body parts with</legend>
        {ancestry.map((a, i) => <label key={i}><input type="radio" name="cast-brush" checked={pen === i} onChange={() => setBrush(i)} /><span className="cast-swatch" style={{ background: SWATCH[i % SWATCH.length] }} aria-hidden="true" /> <span className="sr-only">Paint with </span>{raceName[a.race] || a.race}</label>)}
      </fieldset>
      <div className="cast-map-body">
        <svg viewBox="0 0 200 280" role="group" aria-label="Body outline: click a part to give it to the race picked">
          {Object.entries(SHAPES).map(([r, shapes]) => <g key={r} {...region(r)}><title>{label(r)}</title>{shapes}</g>)}
        </svg>
        <div className="cast-inside">
          <span className="muted small">Inside the body</span>
          {INSIDE.map(r => <button key={r} className="chip" {...region(r)} role={undefined} tabIndex={undefined} onKeyDown={undefined} title={label(r)}><span className="cast-swatch" aria-hidden="true" /> {LABEL[r]}</button>)}
        </div>
      </div>
      <p className="muted small">Faded parts come from the base body (the race with the largest share). Parts marked “looks only” don't change stats.</p>
    </div>
  );
}

const num = v => (v === '' || v == null ? undefined : Number(v));

/** One tab of the sheet. @param {{ tab: string, d: any, edit: (p: any) => void, lib: any, res: any, list: any[], chapter: string, setChapter: (c: string) => void, chapters: number, ctx: any, saved: boolean, known: boolean }} props */
function Panel({ tab, d, edit, lib, res, list, chapter, setChapter, chapters, ctx, saved, known }) {
  const raceName = useMemo(() => Object.fromEntries(lib.races.map(r => [r.id, r.name])), [lib]);
  const [comparing, setComparing] = useState(false);
  if (tab === 'identity') return (
    <div className="cast-form">
      <label>Name<input value={d.name} onChange={e => edit({ name: e.target.value })} /></label>
      <label>Aliases<CommaField value={d.aliases || []} onChange={aliases => edit({ aliases })} placeholder="Other names, separated by commas" /></label>
      <label>Age<input type="number" min={0} value={d.age ?? ''} onChange={e => edit({ age: num(e.target.value) })} style={{ width: 90 }} /></label>
      {d.age != null && d.age < 18 && <p className="warn small">Under 18: Inkwright makes no pictures, posed renders or turntables of this character (the same rule as portraits).</p>}
      <label>Sex<select value={d.sex || 'other'} onChange={e => edit({ sex: e.target.value })}><option value="female">Female</option><option value="male">Male</option><option value="other">Other / not set</option></select></label>
      <label>Role in the story<input value={d.role || ''} onChange={e => edit({ role: e.target.value })} placeholder="e.g. main character, mentor, rival" /></label>
    </div>
  );
  if (tab === 'ancestry') {
    const set = (i, patch) => edit({ ancestry: d.ancestry.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
    const total = Math.round(d.ancestry.reduce((t, a) => t + (Number(a.share) || 0), 0) * 100) / 100;
    const chimera = isChimera(d.ancestry);
    return (
      <div className="cast-form">
        <p className="muted small">One race, or a mix. A <b>hybrid</b> mixes the races by share (a half-elf is Human 0.5 and High elf 0.5). A <b>chimera</b> takes each body part from one race.</p>
        {d.ancestry.map((a, i) => <div key={i} className="row">
          <span className="cast-swatch" style={{ background: SWATCH[i % SWATCH.length] }} aria-hidden="true" />
          <label className="grow">Race {i + 1}<select value={a.race} onChange={e => set(i, { race: e.target.value })} aria-label={`Race ${i + 1}`}>{lib.races.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <label>Share<input type="number" min={0} max={1} step={0.05} value={a.share} onChange={e => set(i, { share: Number(e.target.value) })} aria-label={`Share of race ${i + 1}`} style={{ width: 80 }} /></label>
          {d.ancestry.length > 1 && <button className="icon small" aria-label={`Remove race ${i + 1}`} onClick={() => edit({ ancestry: d.ancestry.filter((_, j) => j !== i) })}>×</button>}
        </div>)}
        <div className="row">
          <button className="small" onClick={() => edit({ ancestry: [...d.ancestry, { race: 'human', share: 0.5, regions: [] }] })}>Add a race</button>
          {d.ancestry.length > 1 && total !== 1 && <span className="muted small">The shares add up to {total}; they count as parts of the whole.</span>}
        </div>
        {d.ancestry.length > 1 && <label className="check"><input type="checkbox" checked={chimera} onChange={e => edit({ ancestry: setChimera(d.ancestry, e.target.checked) })} /> Chimera: body parts from different races</label>}
        {chimera && <>
          <BodyMap ancestry={d.ancestry} raceName={raceName} onAssign={(i, r) => edit({ ancestry: assignRegion(d.ancestry, i, r) })} />
          <div className="row">
            <label className="grow">Soul&apos;s race<select value={d.soul?.race || ''} onChange={e => edit({ soul: { ...(d.soul || {}), race: e.target.value || null } })}><option value="">Human (or no race)</option>{lib.races.filter(r => r.id !== 'human').map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
            <label className="grow">About the soul<input value={d.soul?.note || ''} onChange={e => edit({ soul: { ...(d.soul || {}), note: e.target.value } })} placeholder="e.g. a reincarnated human soul" /></label>
          </div>
          <p className="muted small">Intelligence, wisdom and charisma come from the soul; the body parts give the rest.</p>
          <div className="row">
            <label className="grow">Integration<input type="range" min={0} max={1} step={0.05} value={d.integration ?? 0} onChange={e => edit({ integration: Number(e.target.value) })} /></label>
            <b>{Math.round((d.integration ?? 0) * 100)}%</b>
          </div>
          <p className="muted small">How far the body has accepted the soul. A fresh body of several races loses up to 30% of its body stats; at 100% nothing. The story can set it per chapter in the ledger (“Name Integration → 0.4”).</p>
        </>}
        <label>Overlays<select multiple value={d.overlays || []} onChange={e => edit({ overlays: [...e.target.selectedOptions].map(o => o.value) })} size={5}>{lib.overlays.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <p className="muted small">Overlays add something on top of the race, such as Vampire or Reincarnated. Hold Ctrl to pick more than one.</p>
      </div>
    );
  }
  if (tab === 'body') {
    const b = d.body || {};
    const set = patch => edit({ body: Object.fromEntries(Object.entries({ ...b, ...patch }).filter(([, v]) => v !== undefined)) });
    const race = lib.races.find(r => r.id === d.ancestry[baseIndex(d.ancestry)]?.race);
    const sex = d.sex === 'male' ? 'male' : 'female';
    const preset = race?.presets?.[sex];
    return (
      <div className="cast-form">
        {preset && <div className="row">
          <button className="small" onClick={() => set({ heightCm: preset.heightCm, weightKg: preset.weightKg, build: preset.build, muscle: preset.muscle, bodyFat: preset.bodyFat })}>Use the {race.name} preset ({sex})</button>
          <span className="muted small">{preset.heightCm} cm · {preset.weightKg} kg · {preset.build}</span>
        </div>}
        <label>Height (cm)<input type="number" min={1} value={b.heightCm ?? ''} placeholder={preset ? String(preset.heightCm) : ''} onChange={e => set({ heightCm: num(e.target.value) })} style={{ width: 100 }} /></label>
        <label>Weight (kg)<input type="number" min={1} value={b.weightKg ?? ''} placeholder={preset ? String(preset.weightKg) : ''} onChange={e => set({ weightKg: num(e.target.value) })} style={{ width: 100 }} /></label>
        <label>Build<select value={b.build || ''} onChange={e => set({ build: e.target.value || undefined })}><option value="">From the race</option>{BUILDS.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Muscle<input type="range" min={0} max={1} step={0.05} value={b.muscle ?? preset?.muscle ?? 0.5} onChange={e => set({ muscle: Number(e.target.value) })} /></label>
        <label>Body fat<input type="range" min={0} max={1} step={0.05} value={b.bodyFat ?? preset?.bodyFat ?? 0.25} onChange={e => set({ bodyFat: Number(e.target.value) })} /></label>
        <p className="muted small">Empty fields come from the race{race ? ` (${race.name}, ${sex})` : ''}; for a chimera, from the base body. The figure and Inkwright Studio use these values.</p>
      </div>
    );
  }
  if (tab === 'look') {
    const race = lib.races.find(r => r.id === d.ancestry[baseIndex(d.ancestry)]?.race);
    const setLook = patch => edit({ look: Object.fromEntries(Object.entries({ ...(d.look || {}), ...patch }).filter(([, v]) => v !== '')) });
    return (
    <div className="cast-form">
      {['skin', 'eyes', 'hair'].map(k => (
        <label key={k}>{{ skin: 'Skin', eyes: 'Eyes', hair: 'Hair' }[k]}
          <input list={`cast-${k}-words`} value={d.look?.[k] || ''} onChange={e => setLook({ [k]: e.target.value })} placeholder={race?.colours?.[k]?.[0] ? `${race.colours[k][0]} (from the race)` : ''} style={{ width: 220 }} />
          <datalist id={`cast-${k}-words`}>{(race?.colours?.[k] || []).map(w => <option key={w} value={w} />)}</datalist>
        </label>
      ))}
      <p className="muted small">A colour word ({race ? `${race.name}: ${(race.colours?.skin || []).slice(0, 4).join(', ')}` : 'for example olive, green or violet'}). Inkwright Studio turns skin and eye colours into MetaHuman's palettes; colours a real person can't have are added in a later step.</p>
      <label>Description<textarea rows={5} value={d.look?.description || ''} onChange={e => edit({ look: { ...(d.look || {}), description: e.target.value } })} placeholder="What others see first: face, hair, eyes, how they move. It becomes the codex entry's appearance." /></label>
      <label>Outfit<select value={d.outfit || 'base-layer'} onChange={e => edit({ outfit: e.target.value })}>{lib.outfits.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <p className="muted small">The base layer is always worn under any outfit and can't be taken off.</p>
    </div>
    );
  }
  if (tab === 'anatomy') return (
    <div className="cast-form">
      <label>Skeleton<select value={d.anatomy?.skeleton || 'standard'} onChange={e => edit({ anatomy: { ...(d.anatomy || {}), skeleton: e.target.value } })}>{lib.skeletons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Mana channels<select value={d.anatomy?.manaLayout || ''} onChange={e => { const { manaLayout: _old, ...rest } = d.anatomy || {}; edit({ anatomy: e.target.value ? { ...rest, manaLayout: e.target.value } : rest }); }}><option value="">From the power system or race</option>{lib.manaLayouts.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <p className="muted small">Studio can show them: tick Mana channels, Organs or Bones next to Show in Studio.</p>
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
          <button className="small" aria-expanded={comparing} onClick={() => setComparing(!comparing)}>Compare…</button>
        </div>
        {comparing && <CastCompare key={d.id} sheet={d} list={list} chapters={chapters} names={STAT_NAMES} notify={ctx.notify} onClose={() => setComparing(false)} />}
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
  if (tab === 'psychology') return <CastPsych d={d} edit={edit} lib={lib.psychology} ctx={ctx} saved={saved} />;
  if (tab === 'talk') return <CastTalk key={d.id} d={d} edit={edit} ctx={ctx} chapters={chapters} chapter={chapter} setChapter={setChapter} known={known} saved={saved} />;
  if (tab === 'skills') return <CastSkills d={d} edit={edit} ctx={ctx} chapters={chapters} traits={lib.traits} />;
  if (tab === 'relations') {
    const others = list.filter(s => s.id !== d.id);
    const rel = d.relations || [];
    const set = (i, patch) => edit({ relations: rel.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    return (
      <div className="cast-form">
        {!others.length && <p className="muted small">Save another character first; relations link two sheets.</p>}
        {rel.map((r, i) => <div key={i} className="row">
          <select value={r.to} onChange={e => set(i, { to: e.target.value })} aria-label={`Relation ${i + 1}: who`}>{!others.some(o => o.id === r.to) && <option value={r.to}>{r.to} (no longer in the cast)</option>}{others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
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
