import { useEffect, useState } from 'react';
import Clips from './Clips.jsx';
import Models3d from '../components/Models3d.jsx';
import ImageBakeOff from '../components/ImageBakeOff.jsx';
import ArtImage from '../components/ArtImage.jsx';
import { call } from '../api.js';
import LongList from '../components/LongList.jsx';
import { useJobDone } from '../useJobDone.js';
import { useUndone } from '../undo.js';
import { ChapterDoor, Door, DoorList } from '../components/Door.jsx';

const STYLE_NAMES = { painterly: 'Painterly fantasy', anime: 'Anime / light novel', realistic: 'Realistic' };

/** One picture of the gallery. */
function Picture({ item, onReference, onRepaint }) {
  const [clothes, setClothes] = useState(null);   // what they wear in the painted version; null = not asked yet
  return (
    <figure className={`art-card${item.reference ? ' ref' : ''}`}>
      <ArtImage file={item.file} version={item.created} alt={item.kind === 'moment' ? `Story moment: ${item.title || ''}` : item.character ? `${item.kind === 'poster' ? 'Poster' : 'Portrait'} of ${item.character}` : item.title} />
      <figcaption>
        <b>{item.kind !== 'moment' && item.character ? <Door name={item.character} /> : item.title}</b>{item.reference && <span className="tag">Reference</span>}
        {item.kind === 'studio' ? <div className="muted small">{item.character ? `${item.title} · ` : ''}photographed in Studio</div> : item.kind === 'poster' ? <div className="muted small">Poster</div> : <div className="muted small">{item.model} · seed {item.seed}{item.license === 'check' ? ' · check the license before publishing' : item.license ? ` · ${item.license}` : ''}</div>}
        {!item.reference && (item.kind === 'portrait' || (item.kind === 'studio' && item.character)) && <button className="small" onClick={() => onReference(item.file)}>Use as reference</button>}
        {onRepaint && item.kind === 'studio' && item.character && (clothes === null
          ? <button className="small" onClick={() => setClothes('')}>Paint it…</button>
          : <form className="art-repaint" onSubmit={e => { e.preventDefault(); onRepaint(item.file, clothes); setClothes(null); }}>
            <label className="small">Clothes<input autoFocus value={clothes} onChange={e => setClothes(e.target.value)} placeholder="dark leather coat, silver clasps" /></label>
            <div className="row"><button className="small primary">Paint</button><button type="button" className="small" onClick={() => setClothes(null)}>Cancel</button></div>
          </form>)}
      </figcaption>
    </figure>
  );
}

/** Images (M8, HANDOFF Part 5): ComfyUI status, the style, portraits of the cast and the gallery. */
export default function Images({ ctx }) {
  const { job, bgJob, notify, novel, refreshNovel } = ctx;
  const [status, setStatus] = useState(null);
  const [cast, setCast] = useState([]);
  const [items, setItems] = useState([]);
  const [extra, setExtra] = useState({});
  const [models, setModels] = useState(null);
  const [moments, setMoments] = useState([]);
  const style = novel?.settings?.imageStyle || ctx.settings.imageStyle || 'painterly';

  const loadStatus = () => { call('images.status').then(setStatus).catch(e => notify(e.message, 'error')); call('images.models', style).then(setModels).catch(() => {}); };
  const loadArt = () => { call('images.cast').then(setCast).catch(() => {}); call('images.gallery').then(setItems).catch(() => {}); call('images.moments').then(setMoments).catch(() => {}); };
  useEffect(() => { loadStatus(); loadArt(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(loadArt);   // a story moment was taken back, or marked on the page beside this one
  useJobDone(job, ['image', 'comfy'], done => { if (done.status === 'error') notify(done.error, 'error'); loadStatus(); loadArt(); });
  // an image model download runs in the background lane (ADR 032)
  useJobDone(bgJob, 'download', done => { if (done.status === 'error') notify(done.error, 'error'); loadStatus(); });

  const busy = job?.status === 'running';
  const downloading = bgJob?.status === 'running';
  const running = status?.probe?.running;
  const pick = status?.picks?.[style];
  const setStyle = v => call('novel.settings', { imageStyle: v }).then(refreshNovel).then(() => { loadStatus(); return call('images.models', v).then(setModels); }).catch(e => notify(e.message, 'error'));
  const paint = name => call('images.portrait', name, { extra: extra[name] || '' }).catch(e => notify(e.message, 'error'));
  const repaint = (file, clothes) => call('images.repaint', file, { extra: clothes }).then(() => notify('Painting starts. The picture appears in the gallery.')).catch(e => notify(e.message, 'error'));
  const install = m => {
    if (!window.confirm(`Download ${m.title} (${m.sizeGB} GB) into ComfyUI's models folder?

License: ${m.license}. Each file is checked (SHA-256) before it is used.`)) return;
    call('images.install', m.id).catch(e => notify(e.message, 'error'));
  };
  const reference = file => call('images.reference', file).then(() => { notify('Saved as the reference picture. The codex entry links to it.', 'info'); loadArt(); }).catch(e => notify(e.message, 'error'));

  return (
    <div className="view images-view">
      <h1>Images</h1>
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
          <span className="grow" />
          <button className="link" onClick={() => call('images.log').then(ok => { if (!ok) notify('There is no ComfyUI log yet. Inkwright writes one when it starts ComfyUI itself.'); })}>Show ComfyUI log</button>
        </div>
        {models && <details className="image-models" data-tour="images-models">
          <summary>Models for this style ({models.filter(m => m.installed).length} installed)</summary>
          {models.map(m => (
            <div key={m.id} className="cast-row">
              <div className="grow"><b>{m.title}</b> <span className="small muted">· {m.license === 'check' ? 'license: check before publishing' : m.license}</span>
                {m.addOn && <p className="small">Needs the ComfyUI add-on <a href={m.addOn.url} target="_blank" rel="noreferrer">{m.addOn.name}</a>. An add-on is a program that runs on your PC, so Inkwright does not install it for you. If you trust it, add it in ComfyUI under <b>Manager</b> and restart ComfyUI.</p>}</div>
              {m.addOn ? <span className="tag">Needs an add-on</span>
                : m.installed ? <span className="tag">Installed</span>
                : m.download ? <button disabled={downloading} onClick={() => install(m)}>Download ({m.sizeGB} GB)</button>
                  : <a href={m.url} target="_blank" rel="noreferrer">Download by hand</a>}
            </div>
          ))}
        </details>}
        <p className="small muted">The graphics card does one big job at a time: your local writer model is unloaded before a picture is painted, and ComfyUI is emptied afterwards.</p>
      </section>

      <section className="panel" data-tour="images-bakeoff">
        <h3>Image bake-off</h3>
        <ImageBakeOff ctx={ctx} style={style} styleName={STYLE_NAMES[style]} canStart={!!running} onPick={loadStatus} />
      </section>

      <section className="panel" data-tour="images-cast">
        <h3>Portraits of your cast</h3>
        <p className="small muted">Built from the Story Bible: the age and the look. Only adults (a numeric age of 18 or more), safe for work, and never a real person.</p>
        {!cast.length && <p className="muted">No characters in the Story Bible yet.</p>}
        {cast.filter(c => c.ok).map(c => (
          <div key={c.name} className="cast-row">
            <div className="grow"><b><Door name={c.name} /></b>{c.age ? <span className="muted small"> · {c.age}</span> : null}<div className="small muted">{c.look}</div></div>
            <>
              <input aria-label={`Extra details for ${c.name}`} placeholder="Extra details (optional)" value={extra[c.name] || ''} onChange={e => setExtra(x => ({ ...x, [c.name]: e.target.value }))} />
              <button disabled={busy || !status?.installs?.length && !running} onClick={() => paint(c.name)}>Paint portrait</button>
            </>
          </div>
        ))}
        <NoPortrait people={cast.filter(c => !c.ok)} />
      </section>

      <section className="panel" data-tour="images-moments">
        <h3>Story moments</h3>
        <p className="small muted">Events from your Roadmap. People are described by their age and look, never named; chapters marked explicit are left out.</p>
        {!moments.length && <p className="muted">No events in the Roadmap yet. Map a chapter in Roadmap to get suggestions, or mark a moment while you write (Write › Notes).</p>}
        <LongList items={moments} first={40}>{m => (
          <div key={m.id} className="cast-row">
            <div className="grow"><b>{m.title}</b> <span className="small muted">· <ChapterDoor path={m.chapter}>{m.chapter.split('/').pop().replace(/[.]md$/i, '')}</ChapterDoor>{m.cast.length > 0 && <> · <DoorList names={m.cast} /></>}</span>
              {m.ok ? <div className="small muted">{m.summary}</div> : <div className="small warn">{m.message}</div>}
              {m.ok && m.references?.length > 0 && <div className="small muted">Uses the reference picture of {m.references.join(', ')} when a model that reads reference pictures (FLUX.2 [klein]) is installed.</div>}
            </div>
            {m.ok && <button disabled={busy || !status?.installs?.length && !running} onClick={() => call('images.moment', m.id).catch(e => notify(e.message, 'error'))}>Paint this moment</button>}
          </div>
        )}</LongList>
      </section>

      <Clips items={items} job={job} notify={notify} canStart={!!(status?.installs?.length || running)} />

      <Models3d items={items} job={job} bgJob={bgJob} notify={notify} canStart={!!(status?.installs?.length || running)} />

      <section className="panel" data-tour="images-gallery">
        <h3>Gallery</h3>
        {!items.length ? <p className="muted">No pictures yet. They are saved in the novel's Art folder, each with a note of how it was made.</p>
          : <div className="art-grid">{items.map(it => <Picture key={it.file} item={it} onReference={reference} onRepaint={!busy && (status?.installs?.length || running) ? repaint : null} />)}</div>}
      </section>
    </div>
  );
}

/** Who gets no portrait and why: one line for each reason instead of the same sentence for everybody. @param {{ people: { name: string, message: string, why?: string }[] }} props */
function NoPortrait({ people }) {
  /** @type {Map<string, string[]>} */
  const by = new Map();
  for (const p of people) { const why = String(p.message || '').replaceAll(p.name, 'This person'); by.set(why, [...(by.get(why) || []), p.name]); }
  return [...by].map(([why, names]) => names.length === 1
    ? <p key={why} className="small warn">{why.replaceAll('This person', names[0])}</p>
    : <details key={why} className="no-portrait"><summary className="small warn">{names.length} people can’t have a portrait yet</summary><p className="small">{why.replaceAll('This person', 'Each of them')}</p><p className="small muted">{names.join(', ')}</p></details>);
}
