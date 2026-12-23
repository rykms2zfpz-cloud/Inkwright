import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { nameAt } from '../nameAt.js';

/**
 * A small card about the person or place whose name is under the mouse, or at the cursor with F2 (ADR 089). Esc, typing or scrolling closes it.
 * @param {{ editor: { current: any }, rel: string, children: any, className: string }} props
 */
export default function NameCard({ editor, rel, children, className }) {
  const [cards, setCards] = useState(/** @type {any[]} */ ([])), [shown, setShown] = useState(/** @type {any} */ (null)), [face, setFace] = useState('');
  const wait = useRef(/** @type {any} */ (0)), spot = useRef(/** @type {{ x: number, y: number } | null} */ (null));
  const load = useCallback(() => call('codex.cards', rel).then(c => { setCards(c); return c; }).catch(() => []), [rel]);   // no codex, no cards: the page works without
  useEffect(() => { setShown(null); load(); return () => clearTimeout(wait.current); }, [load]);
  const picture = shown?.card.picture || '';
  useEffect(() => { let here = true; setFace(''); if (picture) call('images.data', picture).then(d => { if (here) setFace(d); }).catch(() => {}); return () => { here = false; }; }, [picture]);

  /** @param {number} pos a place in the document @param {any[]} list */
  const lookup = (pos, list) => {
    const view = editor.current?.editor?.view;
    if (!view) return null;
    const $p = view.state.doc.resolve(pos);
    if (!$p.parent.isTextblock) return null;
    const hit = nameAt($p.parent.textBetween(0, $p.parent.content.size, undefined, '\n'), $p.parentOffset, list);
    if (!hit) return null;
    const a = view.coordsAtPos($p.start() + hit.from), b = view.coordsAtPos($p.start() + hit.to, -1);
    return { card: hit.card, left: Math.max(8, Math.min(a.left, innerWidth - 348)), ...(a.bottom > innerHeight - 260 ? { bottom: innerHeight - a.top + 6 } : { top: a.bottom + 6 }), box: [a.left, a.top, b.top === a.top ? b.right : innerWidth, b.bottom] };
  };
  const close = () => { clearTimeout(wait.current); setShown(null); };
  const onMove = (/** @type {any} */ e) => {
    if (e.target.closest?.('.name-card')) { clearTimeout(wait.current); return; }
    clearTimeout(wait.current); spot.current = { x: e.clientX, y: e.clientY };
    if (e.buttons || !cards.length) return;
    wait.current = setTimeout(() => {
      const { x, y } = /** @type {{ x: number, y: number }} */ (spot.current), at = editor.current?.editor?.view.posAtCoords({ left: x, top: y }), hit = at && lookup(at.pos, cards);
      setShown(hit && x >= hit.box[0] - 2 && x <= hit.box[2] + 2 && y >= hit.box[1] - 2 && y <= hit.box[3] + 2 ? hit : null);
    }, 350);
  };
  const onKey = async (/** @type {any} */ e) => {
    if (e.key === 'F2') { e.preventDefault(); const pos = editor.current?.editor?.state.selection.from, list = await load(); setShown(pos == null ? null : lookup(pos, list)); }
    else if (shown && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } close(); }
  };
  return (
    <div className={className} onMouseMove={onMove} onMouseLeave={() => clearTimeout(wait.current)} onMouseDown={e => { if (!(/** @type {any} */ (e.target).closest('.name-card'))) close(); }} onScroll={e => { if (e.target === e.currentTarget) close(); }} onKeyDownCapture={onKey}>
      {children}
      <div role="status">{shown && <div className="name-card" style={{ left: shown.left, top: shown.top, bottom: shown.bottom }}>
        {face && <img src={face} alt={`Portrait of ${shown.card.name}`} />}
        <div><b>{shown.card.name}</b> <span className="muted small">{shown.card.kind}</span><p className="small">{shown.card.text || 'Nothing is written about this one yet.'}</p></div></div>}</div>
    </div>
  );
}
