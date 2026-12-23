import { useEffect, useRef, useState } from 'react';

/**
 * One short question with one line to type. The window's own prompt() does not exist in Electron, so a button that used it did nothing.
 * @param {{ title: string, label: string, ok: string, onDone: (text: string) => void, onClose: () => void }} props
 */
export default function Ask({ title, label, ok, onDone, onClose }) {
  const [text, setText] = useState(''), box = useRef(/** @type {HTMLInputElement | null} */ (null));
  useEffect(() => { const before = /** @type {HTMLElement | null} */ (document.activeElement); box.current?.focus(); return () => before?.focus?.(); }, []);
  const done = (/** @type {any} */ e) => { e.preventDefault(); if (text.trim()) { onClose(); onDone(text.trim()); } };
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal-body" role="dialog" aria-modal="true" aria-label={title} onSubmit={done}>
        <header><h2>{title}</h2><button type="button" className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        <label>{label}<input ref={box} value={text} onChange={e => setText(e.target.value)} /></label>
        <div className="row"><button className="primary" disabled={!text.trim()}>{ok}</button><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}
