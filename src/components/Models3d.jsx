import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { useEye } from '../useEye.js';
import { drawGlb, readGlb } from '../glb.js';

const label = (/** @type {any} */ it) => `${it.title || it.character} · ${it.kind === 'portrait' ? 'portrait' : 'painted for a model'}`;

/**
 * 3D models from words or from a picture (ADR 124): painted alone first, then turned into a .glb by TRELLIS.2 in the local ComfyUI.
 * @param {{ items: any[], job: any, bgJob: any, notify: (m: string, kind?: string) => void, canStart: boolean }} props
 */
export default function Models3d({ items, job, bgJob, notify, canStart }) {
  const [st, setSt] = useState(/** @type {any} */ (null)), [what, setWhat] = useState(''), [file, setFile] = useState(''), [open, setOpen] = useState(''), [light, setLight] = useState(false);
  const load = useCallback(() => { call('images.models3d').then(setSt).catch(e => notify(e.message, 'error')); }, [notify]);
  useEffect(() => { load(); }, [load, items]);
  useEffect(() => { if (bgJob?.kind === 'download' && bgJob.status !== 'running') load(); }, [bgJob?.kind, bgJob?.status, load]);
  const busy = job?.status === 'running', sources = items.filter(it => ['object', 'portrait'].includes(it.kind)), pick = file || sources[0]?.file || '';
  const go = (/** @type {any} */ o) => call('images.model3d', { ...o, light }).then(() => { setWhat(''); notify('Making the 3D model starts. It takes about two minutes.', 'info'); }).catch(e => notify(e.message, 'error'));
  const install = () => {
    if (!window.confirm(`Download TRELLIS.2 (${st.sizeGB} GB) into ComfyUI's models folder?\n\nLicense: MIT. Each file is checked (SHA-256) before it is used.`)) return;
    call('images.install', st.id).catch(e => notify(e.message, 'error'));
  };
  return (
    <section className="panel" data-tour="images-models3d">
      <h3>3D models</h3>
      <p className="small muted">A thing or creature from your story as a 3D model (.glb), for Blender, 3D printing or as a start for your own parts in Studio. Inkwright paints it first, then builds it. Characters get a better file on the Cast page.</p>
      {st?.can && !st.can.ok && (st.can.old ? <p className="warn small" role="note">Your ComfyUI is too old for 3D models. Update it to 0.34 or newer.</p>
        : <p className="small" role="note">This needs the free model TRELLIS.2. <button className="small" disabled={bgJob?.status === 'running'} onClick={install}>Download ({st.sizeGB} GB)</button></p>)}
      <form className="row wrap" onSubmit={e => { e.preventDefault(); go({ what }); }}>
        <label className="grow">What should it be?<input value={what} onChange={e => setWhat(e.target.value)} placeholder="a curved ram horn, dark brown, with deep ridges" /></label>
        <button className="primary" disabled={busy || !canStart || !what.trim() || st?.can?.ok === false}>Make a 3D model</button>
      </form>
      {sources.length > 0 && <div className="row wrap">
        <label>Or from a picture<select value={pick} onChange={e => setFile(e.target.value)}>{sources.map(it => <option key={it.file} value={it.file}>{label(it)}</option>)}</select></label>
        <button disabled={busy || !canStart || st?.can?.ok === false} onClick={() => go({ file: pick })}>Make it 3D</button>
      </div>}
      <label className="check"><input type="checkbox" checked={light} onChange={e => setLight(e.target.checked)} /> Less detail (quicker, and better for fur)</label>
      {st?.models.length > 0 && <ul className="model-list" aria-label="Your 3D models">{st.models.map((/** @type {any} */ m) => <li key={m.file}>
        <div className="row wrap"><b className="grow">{m.title}</b><span className="muted small">{m.triangles ? `${m.triangles.toLocaleString('en')} triangles · ` : ''}{m.mb.toFixed(1)} MB</span>
          <button className="small" aria-expanded={open === m.file} onClick={() => setOpen(open === m.file ? '' : m.file)}>{open === m.file ? 'Close' : 'Look at it'}</button>
          <button className="small" onClick={() => call('images.showModel', m.file).catch(e => notify(e.message, 'error'))}>Show in folder</button></div>
        {open === m.file && <Look file={m.file} title={m.title} />}
      </li>)}</ul>}
    </section>
  );
}

/** @param {{ file: string, title: string }} props */
function Look({ file, title }) {
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null)), drawer = useRef(/** @type {ReturnType<typeof drawGlb> | null} */ (null));
  const [problem, setProblem] = useState(''), [ready, setReady] = useState(false);
  const { eye, props } = useEye({ yaw: 0.5, pitch: 0.2, zoom: 1 }, { min: 0.5, max: 8, low: -1.4, high: 1.4 });
  useEffect(() => {
    let live = true;
    (async () => {
      const m = readGlb(new Uint8Array(await call('images.modelBytes', file))), pic = m.picture && await createImageBitmap(m.picture);
      if (live && canvas.current) { drawer.current = drawGlb(canvas.current, m, pic); setReady(true); }
      pic?.close();
    })().catch(e => { if (live) setProblem(e.message); });
    return () => { live = false; drawer.current?.free(); drawer.current = null; };
  }, [file]);
  useEffect(() => { if (!ready) return undefined; const id = requestAnimationFrame(() => drawer.current?.draw(eye)); return () => cancelAnimationFrame(id); }, [eye, ready]);
  if (problem) return <p className="warn small">{problem}</p>;
  return <figure className="model-look"><canvas ref={canvas} width={1000} height={800} tabIndex={0} role="img" aria-busy={!ready} aria-label={`${title} in 3D. Arrow keys turn it, plus and minus zoom.`} {...props} /><figcaption className="muted small">Drag to turn, scroll to zoom.</figcaption></figure>;
}
