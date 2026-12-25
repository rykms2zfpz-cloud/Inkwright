import { useState } from 'react';
import { call } from '../api.js';

/** A wide banner from the cover picture, for a Patreon page or a website (ADR 165). @param {{ s: any, artError: string, busy: string, run: (what: string, fn: () => Promise<any>) => void, notify: any }} props */
export default function CoverBanner({ s, artError, busy, run, notify }) {
  const [part, setPart] = useState(40);
  const [words, setWords] = useState(true);
  const [made, setMade] = useState(/** @type {{ image: string, soft: string, of: string } | null} */ (null));
  const design = JSON.stringify([s.art, s.title, s.author, s.titleColor, s.accent, s.titleLook, part, words]);
  const shown = made?.of === design ? made : null;   // an old picture must not look like the new choice
  const no = !!busy || !s.art || !!artError;
  return (
    <details data-tour="cover-banner">
      <summary><b>Wide banner</b></summary>
      <p className="small muted">A wide cut of the cover picture for your Patreon page or website (2500 × 625 JPEG).{s.art ? '' : ' Pick or paint a cover picture first.'}</p>
      <label>Which part of the picture: top to bottom<input type="range" min={0} max={100} step={5} value={part} onChange={e => setPart(Number(e.target.value))} aria-label="Which part of the picture" /></label>
      <label className="check"><input type="checkbox" checked={words} onChange={e => setWords(e.target.checked)} /> Title and author on it</label>
      <p><button disabled={no} onClick={() => run('banner', async () => setMade({ ...await call('cover.banner', { part, words }), of: design }))}>{busy === 'banner' ? 'Rendering…' : 'Show the banner'}</button>{' '}
        <button disabled={no} onClick={() => run('banner', async () => notify(`Saved ${(await call('cover.banner', { part, words, save: true })).file}.`))}>Save the banner</button></p>
      {shown && <img src={shown.image} alt="Banner preview" className="cover-banner" />}
      {shown?.soft && <p className="warn small">{shown.soft}</p>}
    </details>
  );
}
