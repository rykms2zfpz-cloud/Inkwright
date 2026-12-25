import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import CoverStudio from './CoverStudio.jsx';
import BookPictures from '../components/BookPictures.jsx';
import AplusContent from './AplusContent.jsx';
import EpubCheck from '../components/EpubCheck.jsx';
import { useSpot } from '../visits.js';

export default function Book({ ctx }) {
  const { novel, notify } = ctx;
  const [b, setB] = useState(null);
  const [trims, setTrims] = useState({});
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(null);
  const [voiceUsed, setVoiceUsed] = useState(null);
  const [check, setCheck] = useState(null);   // what our own check found in the last e-book (ADR 157)
  useSpot('book', { check }, true, s => setCheck(s.check));   // Back from a chapter returns to the list
  useEffect(() => { call('book.settings').then(setB); call('book.trims').then(setTrims); call('novelVoice.used').then(setVoiceUsed).catch(() => {}); }, []);
  if (!b) return <div className="page">Loading…</div>;
  const set = patch => { setB({ ...b, ...patch }); call('book.settings', patch); };
  const run = async (what, fn) => { setBusy(what); try { const r = await fn(); if (r?.check) setCheck({ file: r.file, found: r.check }); if (r) notify(`Saved ${r.file}${r.chapters ? ` (${r.chapters} chapters, ${fmt(r.words)} words)` : ''}.${r.pictures ? ` ${r.pictures} picture${r.pictures === 1 ? '' : 's'} in the text ${r.pictures === 1 ? 'was' : 'were'} left out: put pictures into the book with “Pictures in the chapters”.` : ''}`); } catch (e) { notify(e.message, 'error'); } setBusy(''); };
  const all = !Array.isArray(b.chapters) || !b.chapters.length;
  const selected = p => all || b.chapters.includes(p);
  const toggle = p => { const cur = all ? novel.chapters.map(c => c.path) : b.chapters; set({ chapters: cur.includes(p) ? cur.filter(x => x !== p) : [...cur, p] }); };

  return (
    <div className="page">
      <h1>Book</h1>
      {voiceUsed && <p className="notice warn" role="note" aria-label="Preset voice reminder">Some chapters were drafted with the preset voice {voiceUsed.names.map(n => `“${n}”`).join(', ')}{voiceUsed.books.length ? <>, learned from {voiceUsed.books.join(', ')}</> : null}. A voice learned from someone else’s books is for private drafting: before you publish, make sure you own those books’ rights or have rewritten the chapters in your own words.{voiceUsed.chapters.length ? <> Drafts: {voiceUsed.chapters.join(', ')}.</> : null}</p>}
      <div className="book-grid">
        <section className="card">
          <h2>Details</h2>
          <label>Title<input value={b.title} onChange={e => set({ title: e.target.value })} /></label>
          <label>Subtitle<input value={b.subtitle} onChange={e => set({ subtitle: e.target.value })} /></label>
          <label>Author (pen name)<input value={b.author} onChange={e => set({ author: e.target.value })} /></label>
          <div className="grid2"><label>Publisher<input value={b.publisher} onChange={e => set({ publisher: e.target.value })} /></label><label>Year<input value={b.year} onChange={e => set({ year: e.target.value })} /></label></div>
          <label>Language code<input value={b.language} onChange={e => set({ language: e.target.value })} style={{ width: 80 }} /></label>
          <label>Dedication<textarea rows={2} value={b.dedication} onChange={e => set({ dedication: e.target.value })} /></label>
          <label>Afterword (Markdown)<textarea rows={4} value={b.afterword} onChange={e => set({ afterword: e.target.value })} /></label>
          <div className="row"><button onClick={() => call('book.pickCover').then(setB)}>Cover image…</button>{b.cover !== 'studio' && <button title="The e-book gets the cover you made below" onClick={() => set({ cover: 'studio' })}>Use the Cover studio</button>}<span className="small muted">{b.cover === 'studio' ? 'from the Cover studio below' : b.cover ? b.cover.split(/[\\/]/).pop() : 'none (e-book only)'}</span>{b.cover && <button className="link" onClick={() => set({ cover: '' })}>remove</button>}</div>
          <div><b className="small">Maps</b>{b.maps.length ? <ul className="plain">{b.maps.map(m => <li key={m.file} className="row"><span className="grow">{m.title}</span><button className="link" aria-label={`Take ${m.title} out of the book`} onClick={() => set({ maps: b.maps.filter(x => x.file !== m.file) })}>remove</button></li>)}</ul> : <p className="small muted">None. Make one on a map of the Universe page, under “Map for the book”.</p>}</div>
        </section>
        <section className="card">
          <h2>Print layout</h2>
          <label>Trim size<select value={b.trim} onChange={e => set({ trim: e.target.value })}>{Object.entries(trims).map(([k, [w, h]]) => <option key={k} value={k}>{k === 'a5' ? 'A5' : `${w}″ × ${h}″`}</option>)}</select></label>
          <div className="grid2"><label>Font<select value={b.font} onChange={e => set({ font: e.target.value })}>{['Georgia', 'Garamond', 'Palatino Linotype', 'Book Antiqua', 'Cambria', 'Times New Roman', 'Constantia'].map(f => <option key={f}>{f}</option>)}</select></label>
            <label>Size (pt)<input type="number" min={8} max={14} step={0.5} value={b.fontSize} onChange={e => set({ fontSize: Number(e.target.value) })} /></label></div>
          <label>Scene break<input value={b.sceneBreak} onChange={e => set({ sceneBreak: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={b.toc} onChange={e => set({ toc: e.target.checked })} /> Table of contents</label>
          <h2>Export</h2>
          <div className="row wrap">
            <button className="primary" disabled={!!busy} onClick={() => run('epub', () => call('book.epub'))}>{busy === 'epub' ? 'Building…' : 'E-book (EPUB)'}</button>
            <button disabled={!!busy} onClick={() => run('pdf', () => call('book.pdf'))}>{busy === 'pdf' ? 'Building…' : 'Print-ready PDF'}</button>
            <button disabled={!!busy} onClick={() => call('book.previewHTML').then(setPreview)}>Preview</button>
            <button disabled={!!busy} onClick={() => run('md', () => call('book.manuscript', 'md'))}>Manuscript (.md)</button>
            <button disabled={!!busy} onClick={() => run('txt', () => call('book.manuscript', 'txt'))}>Plain text</button>
            <button disabled={!!busy} title="Plain text for an audiobook narrator: stat blocks become sentences to read aloud" onClick={() => run('narration', () => call('book.manuscript', 'narration'))}>Narration script</button>
          </div>
          {check && <EpubCheck check={check} />}
          <p className="muted small">The PDF is laid out for the trim size (mirrored margins, chapters on new pages), ready for KDP / IngramSpark interiors. The EPUB works with Kindle (Send to Kindle), Apple Books, Kobo and Google Play.</p>
        </section>
        <section className="card">
          <div className="row"><h2>Chapters</h2><span className="grow" /><button className="link" onClick={() => set({ chapters: null })}>All</button></div>
          <div className="chapter-picks">{novel.chapters.map(c => <label key={c.path} className="check"><input type="checkbox" checked={selected(c.path)} onChange={() => toggle(c.path)} /> {c.title} <span className="muted small">{fmt(c.words)}</span></label>)}</div>
        </section>
        <BookPictures b={b} set={set} chapters={novel.chapters} notify={notify} painted={`${ctx.job?.id} ${ctx.job?.status} ${ctx.bgJob?.id} ${ctx.bgJob?.status}`} />
      </div>
      <CoverStudio ctx={ctx} />
      <AplusContent ctx={ctx} />
      {preview && <div className="modal" onClick={() => setPreview(null)}><div className="modal-body wide" onClick={e => e.stopPropagation()}><header><h2>Print preview</h2><button className="icon" onClick={() => setPreview(null)}>×</button></header><iframe title="preview" className="print-preview" sandbox="" srcDoc={preview} /></div></div>}
    </div>
  );
}
