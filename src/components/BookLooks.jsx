import { useState } from 'react';

// Only signs that all fonts of the Book page have, so none is printed in another font or as an empty box (ADR 158).
const ORNAMENTS = { '* * *': 'three stars', '• • •': 'three dots', '◊ ◊ ◊': 'three diamonds', '◊': 'one diamond', '~': 'a wave', '—': 'a line' };

/** How the book looks between scenes, at the start of a chapter and at the end of a page. @param {{ b: any, set: (patch: any) => void }} props */
export default function BookLooks({ b, set }) {
  const [own, setOwn] = useState(!(b.sceneBreak in ORNAMENTS));
  return <>
    <label>Scene break<select value={own ? 'own' : b.sceneBreak} onChange={e => { const v = e.target.value; setOwn(v === 'own'); if (v !== 'own') set({ sceneBreak: v }); }}>{Object.entries(ORNAMENTS).map(([sign, name]) => <option key={sign} value={sign}>{sign} ({name})</option>)}<option value="own">Your own…</option></select></label>
    {own && <label>Your own sign<input value={b.sceneBreak} onChange={e => set({ sceneBreak: e.target.value })} /></label>}
    <label className="check"><input type="checkbox" checked={!!b.dropCaps} onChange={e => set({ dropCaps: e.target.checked })} /> Large first letter in each chapter (drop cap)</label>
    <label>Page ends (PDF)<select value={b.pageEnds} onChange={e => set({ pageEnds: e.target.value })}><option value="lines">Fewer lonely lines</option><option value="even">Even page ends</option></select></label>
  </>;
}
