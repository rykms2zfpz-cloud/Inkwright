import { useEffect, useState } from 'react';
import { call } from '../api.js';

const FOCUS = { top: 'Top', middle: 'Middle', bottom: 'Bottom' };

/**
 * A+ content (ADR 028): your pictures cut to the sizes KDP gives for A+ modules, exported under 2 MB at 300 DPI into
 * Upload/A+ Content, and a check of the A+ text against KDP's guidelines. Inkwright never uploads anything.
 */
export default function AplusContent({ ctx }) {
  const { notify } = ctx;
  const [st, setSt] = useState(null);
  const [mod, setMod] = useState('banner');
  const [file, setFile] = useState('');
  const [focus, setFocus] = useState('middle');
  const [slot, setSlot] = useState(1);
  const [preview, setPreview] = useState(null);
  const [text, setText] = useState('');
  const [notes, setNotes] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = () => call('aplus.get').then(s => { setSt(s); setFile(f => f || s.pictures.find(p => p.file !== s.coverArt)?.file || ''); }).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!file) return;
    let live = true;
    call('aplus.preview', { module: mod, file, focus }).then(p => { if (live) setPreview(p); }).catch(e => { if (live) { setPreview(null); notify(e.message, 'error'); } });
    return () => { live = false; };
  }, [mod, file, focus]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => call('aplus.check', text).then(n => { if (live) setNotes(n); }).catch(() => {}), 250);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  if (!st) return null;

  const m = st.modules.find(x => x.id === mod);
  const exportIt = async () => {
    setBusy(true);
    try { const r = await call('aplus.export', { module: mod, file, focus, slot }); notify(`Saved ${r.file} (${r.kb} KB).`); load(); } catch (e) { notify(e.message, 'error'); }
    setBusy(false);
  };
  return (
    <section className="card aplus" data-tour="aplus">
      <h2>A+ content</h2>
      <p className="muted small">Extra pictures and text on your book’s Amazon page, added in KDP’s A+ Content Manager once the book is live. Inkwright makes the pictures the exact size KDP wants, under 2 MB at 300 DPI, and checks your text. Pictures have no words in them: the words go into Amazon’s text boxes.</p>
      <div className="cover-grid">
        <div>
          <label>Module<select value={mod} onChange={e => { setMod(e.target.value); setSlot(1); }}>
            {st.modules.map(x => <option key={x.id} value={x.id}>{x.title} · {x.width} × {x.height} px</option>)}
          </select></label>
          <p className="muted small">{m.note}</p>
          {!st.pictures.length ? <p className="muted small">No pictures yet. Paint some in Images (story moments make good banners), then come back.</p> : <>
            <label>Picture<select value={file} onChange={e => setFile(e.target.value)}>
              {st.pictures.map(p => <option key={p.file} value={p.file}>{p.file.replace(/^Art\//, '')}{p.file === st.coverArt ? ' (your cover)' : ''}</option>)}
            </select></label>
            <div className="grid2">
              <label>Keep the<select value={focus} onChange={e => setFocus(e.target.value)} aria-label="Part of the picture to keep">
                {Object.entries(FOCUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
              {m.count > 1 && <label>Picture number<select value={slot} onChange={e => setSlot(Number(e.target.value))}>
                {Array.from({ length: m.count }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {m.count}</option>)}
              </select></label>}
            </div>
            {preview && <img src={preview.image} alt="A+ picture preview" className={`aplus-preview ${mod}`} />}
            {(preview?.warnings || []).map(w => <p key={w} className="warn small">{w}</p>)}
            <button className="primary" disabled={busy || !file} onClick={exportIt}>{busy ? 'Exporting…' : 'Export for A+'}</button>
          </>}
          {st.exported.length > 0 && <p className="muted small">In Upload/A+ Content: {st.exported.join(', ')}</p>}
        </div>
        <div>
          <label>Check your A+ text<textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="Paste the headline and text you plan for your A+ modules." aria-label="A+ text to check" /></label>
          {text.trim() && (notes.length
            ? <ul className="aplus-notes">{notes.map(n => <li key={n.rule} className="warn small">{n.message} <span className="muted">(“{n.found}”)</span></li>)}</ul>
            : <p className="small ok">No problems found with KDP’s A+ rules. KDP’s reviewers still decide.</p>)}
          <p className="muted small">Not allowed in A+: prices, promotions (free, bonus, buy now), time words (now, new, latest), boasts (#1, bestselling), links, contact details and customer reviews.</p>
        </div>
      </div>
    </section>
  );
}
