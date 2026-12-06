import { useEffect, useState } from 'react';
import { call } from '../api.js';

const STYLE_NAMES = { painterly: 'Painterly fantasy', anime: 'Anime / light novel', realistic: 'Realistic' };

/** One picture of the gallery; the bytes are loaded when it is shown. */
function Picture({ item, onReference }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let live = true; call('images.data', item.file).then(d => { if (live) setSrc(d); }).catch(() => {}); return () => { live = false; }; }, [item.file]);
  return (
    <figure className={`art-card${item.reference ? ' ref' : ''}`}>
      {src ? <img src={src} alt={`Portrait of ${item.character}`} /> : <div className="art-placeholder" aria-busy="true" />}
      <figcaption>
        <b>{item.character}</b>{item.reference && <span className="tag">Reference</span>}
        <div className="muted small">{item.model} · seed {item.seed}{item.license === 'check' ? ' · check the license before publishing' : item.license ? ` · ${item.license}` : ''}</div>
        {!item.reference && item.kind === 'portrait' && <button className="small" onClick={() => onReference(item.file)}>Use as reference</button>}
      </figcaption>
    </figure>
  );
}

/** Images (M8, HANDOFF Part 5): ComfyUI status, the style, portraits of the cast and the gallery. */
export default function Images({ ctx }) {
  const { job, notify, novel, refreshNovel } = ctx;
  const [status, setStatus] = useState(null);
  const [cast, setCast] = useState([]);
  const [items, setItems] = useState([]);
  const [extra, setExtra] = useState({});
  const style = novel?.settings?.imageStyle || ctx.settings.imageStyle || 'painterly';

  const loadStatus = () => call('images.status').then(setStatus).catch(e => notify(e.message, 'error'));
  const loadArt = () => { call('images.cast').then(setCast).catch(() => {}); call('images.gallery').then(setItems).catch(() => {}); };
  useEffect(() => { loadStatus(); loadArt(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!job || job.status === 'running' || !['image', 'comfy'].includes(job.kind)) return;
    if (job.status === 'error') notify(job.error, 'error');
    loadStatus(); loadArt();
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const busy = job?.status === 'running';
  const running = status?.probe?.running;
  const pick = status?.picks?.[style];
  const setStyle = v => call('novel.settings', { imageStyle: v }).then(refreshNovel).then(loadStatus).catch(e => notify(e.message, 'error'));
  const paint = name => call('images.portrait', name, { extra: extra[name] || '' }).catch(e => notify(e.message, 'error'));
  const reference = file => call('images.reference', file).then(() => { notify('Saved as the reference picture. The codex entry links to it.', 'info'); loadArt(); }).catch(e => notify(e.message, 'error'));

  return (
    <div className="view images-view">
      <h2>Images</h2>
      <section className="panel" data-tour="images-status">
        <h3>ComfyUI</h3>
        {!status ? <p className="muted">Looking for ComfyUI…</p>
          : running ? <p>Running: ComfyUI {status.probe.version} on {status.probe.gpu} ({status.probe.vramFreeGB} of {status.probe.vramTotalGB} GB free). {status.counts.checkpoints + status.counts.diffusion} image models, {status.counts.loras} LoRAs.</p>
            : status.installs.length ? <p>Found at <code>{status.installs[0].root}</code>, not running. <button disabled={busy} onClick={() => call('images.start').catch(e => notify(e.message, 'error'))}>Start ComfyUI</button></p>
              : <p>ComfyUI was not found on this PC. Install <a href="https://www.comfy.org/download" target="_blank" rel="noreferrer">ComfyUI Desktop</a>, or pick its folder in Settings › Images.</p>}
        {running && status.probe.openToNetwork && <p className="warn">This ComfyUI listens on your network, and it has no password: anyone on the network can use it. Start it with <code>--listen 127.0.0.1</code>.</p>}
        <div className="row">
          <label>Style <select value={style} onChange={e => setStyle(e.target.value)}>
            {Object.entries(STYLE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          {running && <span className="small muted">{pick ? <>Uses <b>{pick.title}</b> ({pick.license === 'check' ? 'license: check before publishing' : pick.license})</> : 'No installed model fits this style.'}</span>}
        </div>
        <p className="small muted">The graphics card does one big job at a time: your local writer model is unloaded before a picture is painted, and ComfyUI is emptied afterwards.</p>
      </section>

      <section className="panel" data-tour="images-cast">
        <h3>Portraits of your cast</h3>
        <p className="small muted">Built from the Story Bible: the age and the look. Only adults (a numeric age of 18 or more), safe for work, and never a real person.</p>
        {!cast.length && <p className="muted">No characters in the Story Bible yet.</p>}
        {cast.map(c => (
          <div key={c.name} className="cast-row">
            <div className="grow"><b>{c.name}</b>{c.age ? <span className="muted small"> · {c.age}</span> : null}
              {c.ok ? <div className="small muted">{c.look}</div> : <div className="small warn">{c.message}</div>}
            </div>
            {c.ok && <>
              <input aria-label={`Extra details for ${c.name}`} placeholder="Extra details (optional)" value={extra[c.name] || ''} onChange={e => setExtra(x => ({ ...x, [c.name]: e.target.value }))} />
              <button className="primary" disabled={busy || !status?.installs?.length && !running} onClick={() => paint(c.name)}>Paint portrait</button>
            </>}
          </div>
        ))}
      </section>

      <section className="panel" data-tour="images-gallery">
        <h3>Gallery</h3>
        {!items.length ? <p className="muted">No pictures yet. They are saved in the novel's Art folder, each with a note of how it was made.</p>
          : <div className="art-grid">{items.map(it => <Picture key={it.file} item={it} onReference={reference} />)}</div>}
      </section>
    </div>
  );
}
