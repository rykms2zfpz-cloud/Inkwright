import { useEffect, useState } from 'react';
import { call } from '../api.js';

/** @param {{ file: string }} props */
function Thumb({ file }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let here = true; call('images.data', file).then(d => { if (here) setSrc(d); }).catch(() => { if (here) setSrc(''); }); return () => { here = false; }; }, [file]);
  return src ? <img src={src} alt="" /> : <span className="art-placeholder" />;
}
const label = (/** @type {any} */ g) => `${g.title || g.character || g.book || 'Picture'} (${{ moment: 'story moment', portrait: 'portrait', cover: 'cover art' }[/** @type {'cover'} */ (g.kind)] || g.kind}, ${String(g.created).slice(0, 10)})`;

/** Pictures under the chapter titles of the EPUB and the PDF (ADR 088). `painted` changes when a job starts or ends: there may be a new picture. @param {{ painted: string, b: any, set: (p: any) => void, chapters: any[], notify: any }} props */
export default function BookPictures({ painted, b, set, chapters, notify }) {
  const [all, setAll] = useState(/** @type {any[]} */ ([]));
  const [pick, setPick] = useState('');
  const [chapter, setChapter] = useState('');
  useEffect(() => { call('images.gallery').then(setAll).catch(e => notify(e.message, 'error')); }, [painted]);   // eslint-disable-line react-hooks/exhaustive-deps
  const list = b.pictures || [], change = (/** @type {number} */ i, /** @type {any} */ p) => set({ pictures: list.map((/** @type {any} */ x, /** @type {number} */ j) => (j === i ? { ...x, ...p } : x)) });
  const options = chapters.map(c => <option key={c.path} value={c.path}>{c.title}</option>);
  return (
    <section className="card" data-tour="book-pictures">
      <h2>Pictures in the chapters</h2>
      {!all.length && !list.length ? <p className="small muted">None yet. Paint portraits or story moments on the Images page, and you can put them under a chapter title here.</p> : <>
        <ul className="book-pictures">{list.map((/** @type {any} */ p, /** @type {number} */ i) => (
          <li key={`${p.file} ${i}`}><Thumb file={p.file} /><div>
            <label>Chapter<select value={p.chapter} onChange={e => change(i, { chapter: e.target.value })}>{options}</select></label>
            <label>Caption (can stay empty)<input value={p.caption} onChange={e => change(i, { caption: e.target.value })} /></label>
            <button className="link small" onClick={() => set({ pictures: list.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i) })}>Take out</button></div></li>))}</ul>
        <div className="row wrap">
          <label>Picture<select value={pick} onChange={e => setPick(e.target.value)}><option value="">Pick one…</option>{all.map(g => <option key={g.file} value={g.file}>{label(g)}</option>)}</select></label>
          <label>In chapter<select value={chapter || chapters[0]?.path || ''} onChange={e => setChapter(e.target.value)}>{options}</select></label>
          <button disabled={!pick || !chapters.length} onClick={() => { set({ pictures: [...list, { file: pick, chapter: chapter || chapters[0].path, caption: '' }] }); setPick(''); }}>Add</button></div>
        <p className="small muted">They stand under the chapter title, in the EPUB and the PDF. Pictures from a model that forbids selling stop the export.</p></>}
    </section>
  );
}
