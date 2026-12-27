import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import { useJobDone } from '../useJobDone.js';
import CoverBanner from '../components/CoverBanner.jsx';
import ArtBrief from '../components/ArtBrief.jsx';
import SeriesLook from '../components/SeriesLook.jsx';

const PAPER = { white: 'White', cream: 'Cream', 'standard-color': 'Standard color', 'premium-color': 'Premium color' };
const inch = n => `${+Number(n).toFixed(3)} in`;

/**
 * Cover studio (M9, HANDOFF Part 6): pick or paint text-free art, set the type, see the KDP sizes, preview at full and
 * thumbnail size, and export the eBook JPEG and the paperback PDF into Upload/Covers.
 */
export default function CoverStudio({ ctx }) {
  const { job, notify } = ctx;
  const [st, setSt] = useState(null);
  const [idea, setIdea] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const edits = useRef(0);   // in a long novel an answer takes a while: one from before the last letter would take that letter back
  const load = () => call('cover.get').then(s => { setSt(s); setIdea(i => i || s.spec.idea || ''); }).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useJobDone(job, ['image', 'title3d'], done => { if (done.status === 'error') notify(done.error, 'error'); load(); });
  if (!st) return <section className="card cover-studio"><h2>Cover studio</h2><p className="muted">Loading…</p></section>;

  const s = st.spec;
  const set = patch => { const turn = ++edits.current; setSt(x => ({ ...x, spec: { ...x.spec, ...patch } })); setPreview(null); call('cover.set', patch).then(r => { if (turn === edits.current) setSt(r); }).catch(e => notify(e.message, 'error')); };
  const run = async (what, fn) => { setBusy(what); try { await fn(); } catch (e) { notify(e.message, 'error'); } setBusy(''); };
  const d = st.dims;

  return (
    <section className="card cover-studio">
      <h2>Cover studio</h2>
      <p className="muted small">The picture never has text in it: Inkwright sets the title, series and author with fonts that are free for commercial use. Change the title and author under Details.</p>
      <div className="cover-grid">
        <div>
          <h3>Picture</h3>
          <div data-tour="cover-art">
            <label>Cover picture<select value={s.art} onChange={e => set({ art: e.target.value })}>
              <option value="">No picture (plain colour)</option>
              {st.choices.map(c => <option key={c.file} value={c.file}>{c.file.replace(/^Art\//, '')}{c.license === 'check' ? ' (license not checked)' : ''}</option>)}
            </select></label>
            {st.art && <p className="muted small">{st.art.model ? `${st.art.model} · ${st.art.license}` : 'Your own picture'}{st.art.pixels ? ` · ${st.art.pixels.width} × ${st.art.pixels.height} px` : ''}</p>}
            {st.artError && <p className="bad small" role="alert">{st.artError}</p>}
            {CLAUDE_ONLY ? <p className="muted small">Covers and story moments painted in Inkwright on Windows show up here with the novel. For a finished cover of your own, use “Cover image…” under Details.</p> : <><label>Paint new cover art (describe the picture, no text)<textarea rows={2} value={idea} onChange={e => setIdea(e.target.value)} placeholder="A lighthouse on a black cliff in a storm, one lit window" aria-label="Cover art idea" /></label>
            <button disabled={!idea.trim() || job?.status === 'running'} onClick={() => run('paint', () => call('cover.paint', idea))}>Paint cover art</button></>}
          </div>
          <h3>Series look</h3>
          <SeriesLook st={st} setSt={next => { setSt(next); setPreview(null); }} notify={notify} />
          <h3>Type</h3>
          <div className="grid2">
            <label>Series<input value={s.series} onChange={e => set({ series: e.target.value })} /></label>
            <label>Book number<input value={s.number} onChange={e => set({ number: e.target.value })} style={{ width: 70 }} /></label>
          </div>
          <label>Tagline<input value={s.tagline} onChange={e => set({ tagline: e.target.value })} /></label>
          {!CLAUDE_ONLY && <div data-tour="cover-title3d">
            <label>Lettering<select value={s.titleLook} onChange={e => set({ titleLook: e.target.value })}>
              <option value="">Flat lettering</option>
              {st.title3d.looks.map(l => <option key={l.id} value={l.id}>3D: {l.label}</option>)}
            </select></label>
            {s.titleLook && (st.title3d.blender
              ? (st.title3d.ready ? <p className="muted small">The 3D title is ready.</p>
                : <p><button className="primary" disabled={job?.status === 'running'} onClick={() => run('title', () => call('cover.title3d'))}>Make the 3D title</button> <span className="muted small">About half a minute.</span></p>)
              : <div className="small"><p className="warn">3D lettering needs Blender 4.2 or newer. It is free, also for books you sell.</p>
                <button onClick={() => call('shell.open', 'https://www.blender.org/download/')}>Get Blender</button>{' '}
                <button onClick={() => run('blender', async () => { const p = await call('dialog.file', 'Pick blender.exe', ['exe']); if (p) { await call('settings.set', { blenderPath: p }); load(); } })}>Pick blender.exe…</button></div>)}
          </div>}
          <div className="grid2">
            <label>Title colour<input type="color" value={s.titleColor} disabled={!!s.titleLook} onChange={e => set({ titleColor: e.target.value })} /></label>
            <label>Accent colour<input type="color" value={s.accent} onChange={e => set({ accent: e.target.value })} /></label>
          </div>
          <div className="grid2">
            <label>Title at<select value={s.titlePosition} onChange={e => set({ titlePosition: e.target.value })}><option value="top">Top</option><option value="bottom">Bottom</option></select></label>
            <label>Title size<input type="range" min={100} max={320} step={10} value={s.titlePx} onChange={e => set({ titlePx: Number(e.target.value) })} aria-label="Title size" /></label>
          </div>
          <label>Back cover text (blurb)<textarea rows={4} value={s.blurb} onChange={e => set({ blurb: e.target.value })} /></label>
        </div>
        <div>
          <h3>Paperback size for KDP</h3>
          <div data-tour="cover-size">
            <div className="grid2">
              <label>Trim size<select value={s.trim} onChange={e => set({ trim: e.target.value })}>{st.trims.map(t => <option key={t} value={t}>{t.replace('x', ' × ')} in</option>)}</select></label>
              <label>Paper<select value={s.paper} onChange={e => set({ paper: e.target.value })}>{st.papers.map(p => <option key={p} value={p}>{PAPER[p] || p}</option>)}</select></label>
            </div>
            <label>Pages (from your interior PDF)<input type="number" min={24} max={828} value={s.pages || ''} placeholder={String(st.pages)} onChange={e => set({ pages: Number(e.target.value) || 0 })} style={{ width: 100 }} aria-label="Page count" /></label>
            {st.estimated && <p className="muted small">About {st.pages} pages, estimated from {st.words.toLocaleString()} words. Enter the real count from your print PDF.</p>}
            {st.sizeError ? <p className="bad small" role="alert">{st.sizeError}</p> : d && (
              <dl className="cover-dims">
                <dt>Spine</dt><dd>{inch(d.spine)}{d.spineText ? '' : ' (too thin for text: KDP needs more than 79 pages)'}</dd>
                <dt>Full wrap</dt><dd>{inch(d.width)} × {inch(d.height)} with {inch(d.bleed)} bleed</dd>
                <dt>At 300 DPI</dt><dd>{d.px.width} × {d.px.height} px</dd>
              </dl>
            )}
            <p className="muted small">Always compare with KDP’s own cover calculator before you upload.</p>
          </div>
          <h3>Preview</h3>
          <div data-tour="cover-preview">
            <button disabled={!!busy} onClick={() => run('preview', async () => setPreview(await call('cover.preview')))}>{busy === 'preview' ? 'Rendering…' : 'Show preview'}</button>
            {preview && (
              <div className="cover-preview">
                <img src={preview.image} alt="eBook cover preview" className="cover-full" />
                <figure><img src={preview.image} alt="The cover at Amazon thumbnail size" className="cover-thumb" /><figcaption className="muted small">Amazon search size</figcaption></figure>
              </div>
            )}
            {[...(preview?.warnings || st.warnings)].map(w => <p key={w} className="warn small">{w}</p>)}
            {preview && !preview.warnings.length && <p className="muted small">The title reads well at thumbnail size (contrast {preview.contrast.toFixed(1)}:1).</p>}
          </div>
          <div data-tour="cover-export">
            <button className="primary" disabled={!!busy || !!st.sizeError || !!st.artError} onClick={() => run('export', async () => { const r = await call('cover.export'); notify(`Saved ${r.files.join(' and ')}.`); })}>{busy === 'export' ? 'Exporting…' : 'Export for KDP'}</button>
            <p className="muted small">Makes the Kindle eBook cover (1600 × 2560 JPEG) and the paperback full wrap (PDF) in Upload/Covers, and measures both. Leave the white box on the back free: KDP prints the barcode there.</p>
          </div>
          <CoverBanner s={s} artError={st.artError} busy={busy} run={run} notify={notify} />
          <ArtBrief s={s} set={set} busy={busy} run={run} notify={notify} />
        </div>
      </div>
    </section>
  );
}
