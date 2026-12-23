import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { change, emptyForm, fileName, formProblem, idOf, toEntry, KINDS, MOTIONS, SKELETONS, SOURCES } from '../studioModels.js';

const options = (/** @type {string[][]} */ list) => list.map(([v, label]) => <option key={v} value={v}>{label}</option>);
const byName = (/** @type {{ id: string, name: string }[]} */ list) => list.map(x => <option key={x.id} value={x.id}>{x.name}</option>);

/**
 * The author's own 3D models for Inkwright Studio (M15 15a, ADR 061): the registered ones, and a form to add one.
 * Works without Unreal installed: models are kept in the profile and imported the next time a character is shown.
 * @param {{ lib: { races: any[], parts: any[] }, notify: (m: string, kind?: string) => void, onClose: () => void }} p
 */
export default function CastModels({ lib, notify, onClose }) {
  const [list, setList] = useState(/** @type {any[] | null} */ (null));
  const [f, setF] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [seen, setSeen] = useState('');   // what was recognised in the picked textures
  const load = () => call('studio.assets').then(setList).catch(e => { setList([]); setProblem(e.message); });
  useEffect(() => { load(); }, []);

  const set = (/** @type {any} */ patch) => { setF(x => change(x, patch)); setProblem(''); };
  const pick = (/** @type {string} */ title, /** @type {(p: string) => any} */ patch) => call('dialog.file', title, ['fbx', 'glb'])
    .then(p => { if (p) set(patch(p)); }).catch(e => setProblem(e.message));
  const pickTextures = () => call('dialog.files', 'The model’s textures', ['png', 'jpg', 'jpeg', 'tga'])
    .then(async (/** @type {string[]} */ p) => { if (!p.length) return; set({ textures: p }); setSeen((await call('studio.textures', p.map(fileName))).message); }).catch(e => setProblem(e.message));
  const rigs = (list || []).filter(a => a.kind === 'rig');
  const touched = !!(f.model || f.name || f.licence);

  const add = async () => {
    const wrong = formProblem(f, lib.parts);
    if (wrong) { setProblem(wrong); return; }
    const entry = toEntry(f);
    if (list?.some(a => a.id === entry.id) && !window.confirm(`There is already a model called “${entry.id}”. Replace it?`)) return;
    setBusy(true); setProblem('');
    try {
      await call('studio.addAsset', entry);
      setF(emptyForm()); setSeen('');
      notify(`${entry.id} added. Studio imports it the next time you press Show in Studio.`);
      await load();
    } catch (e) { setProblem(/** @type {Error} */ (e).message); } finally { setBusy(false); }
  };
  const remove = (/** @type {string} */ id) => {
    if (!window.confirm(`Remove ${id}? Inkwright deletes its copy; your own file stays where it is.`)) return;
    setProblem('');
    call('studio.removeAsset', id).then(load).catch(e => setProblem(e.message));
  };
  const use = (/** @type {any} */ a) => a.for.part ? (lib.parts.find(p => p.id === a.for.part)?.name || a.for.part)
    : a.for.race ? `${lib.races.find(r => r.id === a.for.race)?.name || a.for.race} (race)` : 'animation only';

  return (
    <div className="modal" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); if (!busy && (!touched || window.confirm('Close without adding this model?'))) onClose(); } }}>
      <div className="modal-body cast-models" role="dialog" aria-modal="true" aria-label="3D models">
        <header><h2>3D models</h2><button className="icon" title="Close" aria-label="Close" disabled={busy} onClick={onClose}>×</button></header>
        <p className="muted small">Your own models for Inkwright Studio. Inkwright keeps a copy on this PC and uses it in place of its built-in model.</p>
        {list && !list.length && <p className="muted small">No models added yet.</p>}
        {!!list?.length && <ul className="cast-model-list" aria-label="Added models">
          {list.map(a => <li key={a.id} className="row">
            <span className="grow"><b>{a.id}</b> <span className="muted small">for {use(a)} · {a.licence}</span>
              {a.shareable && <span className="tag" title="Its licence allows sharing it">may be shared</span>}
              {a.problem && <span className="warn small"> {a.problem}</span>}</span>
            <button className="small danger" onClick={() => remove(a.id)} aria-label={`Remove ${a.id}`}>Remove…</button>
          </li>)}
        </ul>}

        <form className="cast-form" aria-label="Add a model" onSubmit={e => { e.preventDefault(); add(); }}>
          <h3>Add a model</h3>
          <div className="row">
            <button type="button" className="small" autoFocus onClick={() => pick('The model file', p => ({ model: p, ...(f.name ? {} : { name: fileName(p).replace(/\.[^.]+$/, '') }) }))}>Pick model file…</button>
            <span className="muted small">{f.model ? fileName(f.model) : '.fbx (recommended) or .glb'}</span>
          </div>
          <label>Name<input value={f.name} onChange={e => set({ name: e.target.value })} placeholder="for example: long elf ears" />
          </label>
          {idOf(f.name) && idOf(f.name) !== f.name && <p className="muted small">Saved as {idOf(f.name)}.</p>}
          <label>What is it?<select value={f.kind} onChange={e => set({ kind: e.target.value })}>{options(KINDS)}</select></label>
          {f.kind === 'part' && <label>Which part?<select value={f.part} onChange={e => set({ part: e.target.value })}><option value="">Pick a part…</option>{byName(lib.parts)}</select></label>}
          {(f.kind === 'body' || f.kind === 'creature') && <>
            <label>Which race?<select value={f.race} onChange={e => set({ race: e.target.value })}><option value="">Pick a race…</option>{byName(lib.races)}</select></label>
            <p className="muted small">{f.skeleton === 'metahuman-body' ? 'Everyone of this race wears it in place of the MetaHuman body and keeps their own head.' : `It stands in for everyone of this race, head included.${f.kind === 'body' ? ' Studio makes it as tall as the character.' : ' It keeps the size it was made in.'}`} For a horse, snake, spider or fish lower body, choose “A body part”.</p>
          </>}
          {f.kind !== 'rig' && f.kind !== 'creature' && <label>Bones<select value={f.skeleton} onChange={e => set({ skeleton: e.target.value })}>{options(SKELETONS)}</select></label>}
          {f.skeleton === 'own' && <>
            <label>Name of its skeleton<input value={f.skeletonName} onChange={e => set({ skeletonName: e.target.value })} placeholder="for example: quadruped" /></label>
            <label>Standing animation<select value={f.motion} onChange={e => set({ motion: e.target.value })}>{options(f.kind === 'rig' ? MOTIONS.filter(([v]) => v === 'inside' || v === 'file') : MOTIONS)}</select></label>
            {f.motion === 'file' && <div className="row">
              <button type="button" className="small" onClick={() => pick('The animation file', p => ({ idleFile: p }))}>Pick animation file…</button>
              <span className="muted small">{f.idleFile ? fileName(f.idleFile) : 'made for the same bones'}</span>
            </div>}
            {f.motion === 'rig' && (rigs.length
              ? <label>Borrow it from<select value={f.rig} onChange={e => set({ rig: e.target.value })}><option value="">Pick a model…</option>{rigs.map(r => <option key={r.id} value={r.id}>{r.id}</option>)}</select></label>
              : <p className="muted small">Nothing to borrow from yet. First add a model as “Only an animation that other models borrow”.</p>)}
          </>}
          <label>Where is it from?<select value={f.source} onChange={e => set({ source: e.target.value })}>{options(SOURCES)}</select></label>
          <label>Licence<input value={f.licence} onChange={e => set({ licence: e.target.value })} placeholder="for example: my own work, CC0, MIT" /></label>
          {f.kind !== 'rig' && <><div className="row">
            <button type="button" className="small" onClick={pickTextures}>Pick textures…</button>
            <span className="muted small">{f.textures.length ? `${f.textures.length} ${f.textures.length === 1 ? 'picture' : 'pictures'}` : 'optional'}</span>
            {f.textures.length > 0 && <button type="button" className="link small" onClick={() => { set({ textures: [] }); setSeen(''); }}>Without</button>}
          </div>
          <p className="muted small" role="status">{seen || 'With its own textures a model keeps its look. Without them Studio paints it in the character’s colours.'}</p></>}
          {problem && <p className="bad small" role="alert">{problem}</p>}
          <div className="row"><button className="primary" disabled={busy}>{busy ? 'Adding…' : 'Add model'}</button></div>
        </form>
      </div>
    </div>
  );
}
