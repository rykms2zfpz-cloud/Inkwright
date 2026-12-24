import { useEffect, useRef } from 'react';
import { paragraphs, wordAt } from '../draftWords.js';

/**
 * The text of one part of a draft. A double click picks a word (ADR 143).
 * @param {{ text: string, word: { start: number, end: number } | null, onWord?: (w: { start: number, end: number } | null) => void }} props
 */
export default function DraftText({ text, word, onWord }) {
  const mark = useRef(/** @type {HTMLElement | null} */ (null));
  useEffect(() => { mark.current?.scrollIntoView({ block: 'nearest' }); }, [word?.start]);
  const pick = () => {
    const r = window.getSelection()?.rangeCount ? window.getSelection()?.getRangeAt(0) : null;
    const p = (r?.startContainer instanceof Element ? r.startContainer : r?.startContainer.parentElement)?.closest('p[data-at]');
    if (!r || !p) return;
    const before = document.createRange();   // from the paragraph's beginning to the click
    before.setStart(p, 0); before.setEnd(r.startContainer, r.startOffset);
    onWord?.(wordAt(text, Number(p.getAttribute('data-at')) + before.toString().length));
  };
  return <div className="draft-text" onDoubleClick={onWord && pick}>
    {paragraphs(text).map(p => { const a = word ? word.start - p.start : -1, z = word ? word.end - p.start : -1;
      return <p key={p.start} data-at={p.start}>{a >= 0 && z <= p.text.length ? <>{p.text.slice(0, a)}<mark ref={mark}>{p.text.slice(a, z)}</mark>{p.text.slice(z)}</> : p.text}</p>; })}
  </div>;
}
