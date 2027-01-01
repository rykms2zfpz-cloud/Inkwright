import { useEffect, useState } from 'react';
import { call, on } from '../api.js';
import { film, FPS } from './turntable.js';

const VIEWS = [['front', 'Front'], ['side', 'Side'], ['back', 'Back'], ['face', 'Face'], ['view', 'As it stands in Studio'], ['turn', 'Once around (video)']];   // electron/studio/pictures.cjs's SHOTS
const MAX_LINE = 6;   // electron/studio/lineup.cjs's MAX
// what the character does in Studio; the ids are electron/studio/moods.cjs's
const MOODS = [['', 'Standing still'], ['breathing', 'Breathing'], ['walking', 'Walking'], ['happy', 'Happy'], ['angry', 'Angry'], ['sad', 'Sad'], ['afraid', 'Afraid'], ['surprised', 'Surprised']];

/**
 * Inkwright Studio in the Cast view (M15 PR 13, ADR 050): open or close the Unreal Engine + MetaHuman window and
 * send the open character to it. Sending links the character to Studio's Choices panel (14b): choices made there
 * are checked and saved by Inkwright. Studio takes a few minutes to start; the bar checks every few seconds until its
 * bridge answers. `id` is the saved character to send, or null while the sheet has unsaved changes.
 * `cast` is every saved character: a line-up shows several of them side by side (ADR 109).
 * @param {{ id: string | null, cast: { id: string, name: string }[], notify: (m: string, kind?: string) => void }} p
 */
export default function CastStudio({ id, cast, notify }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState('');
  const [show, setShow] = useState(/** @type {Record<string, any>} */ ({}));   // what glows through the skin (channels, organs, bones), and the mood
  const [linked, setLinked] = useState(null);   // the character linked to Studio's Choices panel
  const [line, setLine] = useState(null);   // ids picked for a line-up; null = closed
  const [shoot, setShoot] = useState(null);   // the views to photograph; null = closed
  const [pack, setPack] = useState(null);   // the 3D file's choices; null = closed
  const [stage, setStage] = useState(0);   // how many stand on the stage
  useEffect(() => on('studio', e => {
    const step = text => setBusy(b => b && text);   // one that comes in after the answer is old news
    if (e?.step) step(e.step);
    if (e?.pictures) step(`Taking picture ${e.pictures.at} of ${e.pictures.of}…`);
    if (e?.stopped) setLinked(null);
    if (e?.lineup) step(`Sending ${e.lineup.name} (${e.lineup.at} of ${e.lineup.of})…`);
  }), []);
  const refresh = () => call('studio.status').then(setSt).catch(() => setSt(null));
  useEffect(() => { refresh(); }, []);
  const waiting = !!st?.started && !st?.bridge;
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [waiting]);

  const act = (name, label, ...args) => {
    setBusy(label);
    return call(name, ...args).then(r => { if (r && 'engine' in r) setSt(r); return r; })
      .catch(e => { notify(e.message, 'error'); return null; }).finally(() => setBusy(''));
  };
  const openStudio = () => act('studio.open', 'Opening…').then(r => {
    if (r?.filesProblem) notify(r.filesProblem, 'warn');
    if (r?.files?.kept?.length) notify(`Studio got new files. ${r.files.kept.length === 1 ? 'One was' : `${r.files.kept.length} were`} different from the ones Inkwright put there; the old ${r.files.kept.length === 1 ? 'file is' : 'files are'} kept in ${r.files.backup}.`, 'warn');
    else if (r?.files?.updated?.length) notify('Studio got the newest files from Inkwright.');
  });
  const send = () => act('studio.apply', 'Sending…', id, show).then(r => {
    if (!r) return;
    setStage(1);
    setLinked(r.linked || null);
    const looks = ['skin', 'eyes'].filter(k => r.report?.applied?.includes(k));
    const values = (r.report?.applied || []).filter(k => k !== 'skin' && k !== 'eyes').length;
    notify(`Sent to Studio: ${values} body ${values === 1 ? 'value' : 'values'}${looks.length ? ` and ${looks.join(' and ')}` : ''}${r.report?.clamped?.length ? `, ${r.report.clamped.length} kept inside MetaHuman's limits` : ''}.${looks.includes('skin') ? ' The skin shows in Studio after a minute or two, while MetaHuman makes its textures.' : ''}`);
    const parts = r.report?.parts;
    if (parts?.attached?.length) notify(`Parts in Studio: ${parts.attached.join(', ')}.`);
    if (parts?.body) notify(`Your model ${parts.body} is shown as the body.${parts.covered?.length ? ` Not shown with it: ${parts.covered.join(', ')}.` : ''}`);
    if (parts?.missing?.length) notify(`Not shown in Studio: ${parts.missing.join(', ')}.`, 'warn');
    for (const why of Object.entries(parts?.registered?.failed || {})) notify(`Your model ${why[0]}: ${why[1]}`, 'warn');
    if (parts?.error) notify(parts.error, 'warn');
    for (const note of [...(r.problems || []), ...(r.notes || [])]) notify(note, 'warn');
  });

  const lineUp = () => act('studio.lineup', 'Sending…', line, show).then(r => {
    if (!r) return;
    setLinked(null); setLine(null); setStage(r.shown.length);
    notify(`Side by side in Studio: ${r.shown.join(', ')}.`);
    for (const p of r.problems) notify(p, 'warn');
  });

  const take = () => act('studio.pictures', 'Taking pictures…', shoot).then(async r => {
    if (!r) return;
    setShoot(null);
    if (r.turn) {
      setBusy('Making the video…');
      try {
        const bytes = await film({ frames: r.turn, read: i => call('studio.turnFrame', i), onStep: n => setBusy(`Making the video… ${Math.round(100 * n / r.turn)} %`) });
        notify(`The video is saved as ${await call('studio.turnSave', bytes, FPS)}. You find it on the Images page, under Clips.`);
      } catch (e) { notify(`The video could not be made. ${e.message}`, 'error'); call('studio.turnSave', null).catch(() => {}); }
      setBusy('');
    }
    if (!r.files.length) return;
    notify(`${r.files.length === 1 ? 'One picture' : `${r.files.length} pictures`} saved in ${r.dir}. You find ${r.files.length === 1 ? 'it' : 'them'} on the Images page.`);
  });

  const file = () => act('studio.model', 'Studio is packing the character…', pack).then(r => {
    if (!r) return;
    setPack(null);
    notify([`Saved in ${r.dir}: ${r.files.map(f => f.split('/').at(-1)).join(' and ')}.`, r.left.length && `A 3D file can't hold: ${r.left.join(', ')}.`, r.problem].filter(Boolean).join(' '), r.problem ? 'warn' : undefined);
  });

  if (!st) return null;
  if (!st.engine) return <p className="muted small studio-bar">3D in Inkwright Studio needs Unreal Engine 5 with MetaHuman (free, from the Epic Games Launcher).</p>;
  return (
    <div className="row studio-bar" aria-label="Inkwright Studio">
      <span className="muted small">
        Studio (Unreal {st.engine.version || '5'}): {st.bridge ? 'ready' : waiting ? 'starting… this takes a few minutes' : st.project ? 'closed' : 'no project folder picked'}
      </span>
      {!st.project && <button className="small" disabled={!!busy} onClick={() => act('studio.chooseProject', 'Picking…')}>Pick Studio folder…</button>}
      {st.project && !st.bridge && !st.started && <button className="small" disabled={!!busy} onClick={openStudio} title="Frees the graphics card (unloads the writer model), then opens Studio in its own window">Open Studio</button>}
      {st.bridge && <button className="small" disabled={!!busy || !id} onClick={send} title={id ? 'Shape this character in Studio from the sheet' : 'Save the sheet first'}>Show in Studio</button>}
      {st.bridge && [['channels', 'Mana channels'], ['organs', 'Organs'], ['bones', 'Bones']].map(([k, label]) => (
        <label key={k} className="check small" title="Shows through a dark veil over the body. Press Show in Studio after changing this"><input type="checkbox" checked={!!show[k]} disabled={!!busy} onChange={e => setShow({ ...show, [k]: e.target.checked })} /> {label}</label>
      ))}
      {st.bridge && <select className="small" aria-label="What the character does in Studio" title="Adults only. Press Show in Studio after changing this" value={show.mood || ''} disabled={!!busy} onChange={e => setShow({ ...show, mood: e.target.value })}>
        {MOODS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>}
      {st.bridge && cast.length > 1 && !line && <button className="small" disabled={!!busy} onClick={() => setLine(id ? [id] : [])} title="Show several characters side by side at their true sizes">Line-up…</button>}
      {st.bridge && line && <fieldset className="row studio-bar" disabled={!!busy}>
        <legend className="small">Line-up, left to right as you tick them (2 to {MAX_LINE})</legend>
        {cast.map(c => <label key={c.id} className="check small"><input type="checkbox" checked={line.includes(c.id)} disabled={!line.includes(c.id) && line.length >= MAX_LINE} onChange={e => setLine(e.target.checked ? [...line, c.id] : line.filter(x => x !== c.id))} /> {c.name}</label>)}
        <button className="small" disabled={line.length < 2} onClick={lineUp}>Show line-up</button>
        <button className="small" onClick={() => setLine(null)}>Cancel</button>
      </fieldset>}
      {st.bridge && stage > 0 && !shoot && !line && <button className="small" disabled={!!busy} onClick={() => setShoot(stage > 1 ? ['front'] : ['front', 'side', 'back', 'face'])} title="Adults only. Photographs whoever stands in Studio">Pictures…</button>}
      {st.bridge && stage === 1 && !shoot && !line && !pack && <button className="small" disabled={!!busy} onClick={() => setPack({ fbx: false })} title="Adults only. For Blender, game engines and 3D viewers">3D file…</button>}
      {st.bridge && pack && <fieldset className="row studio-bar" disabled={!!busy}>
        <legend className="small">The character in Studio as a 3D file (.glb), with skeleton, skin and clothes</legend>
        <label className="check small" title="An older kind of file that some programs prefer. Blender on this PC makes it"><input type="checkbox" checked={pack.fbx} onChange={e => setPack({ fbx: e.target.checked })} /> Also as .fbx (needs Blender)</label>
        <button className="small" onClick={file}>Save 3D file</button>
        <button className="small" onClick={() => setPack(null)}>Cancel</button>
      </fieldset>}
      {st.bridge && shoot && <fieldset className="row studio-bar" disabled={!!busy}>
        <legend className="small">Pictures of {stage > 1 ? 'the line-up' : 'the character in Studio'}, with a plain background and studio light</legend>
        {VIEWS.filter(([k]) => stage === 1 || !['side', 'face', 'turn'].includes(k)).map(([k, label]) => <label key={k} className="check small"><input type="checkbox" checked={shoot.includes(k)} onChange={e => setShoot(e.target.checked ? [...shoot, k] : shoot.filter(x => x !== k))} /> {label}</label>)}
        <button className="small" disabled={!shoot.length} onClick={take}>Take pictures</button>
        <button className="small" onClick={() => setShoot(null)}>Cancel</button>
      </fieldset>}
      {st.started && <button className="small" disabled={!!busy} onClick={() => act('studio.close', 'Closing…')}>Close Studio</button>}
      {st.bridge && linked && <span className="muted small" title="Choices you make in Studio's Choices panel are checked and saved here">Linked: choices in Studio save here</span>}
      {st.bridge && linked && <button className="small" disabled={!!busy} onClick={() => act('studio.unlink', 'Unlinking…').then(() => setLinked(null))}>Unlink</button>}
      {busy && <span className="muted small">{busy}</span>}
    </div>
  );
}
