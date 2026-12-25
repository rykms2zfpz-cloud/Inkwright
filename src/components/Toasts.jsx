import { useEffect, useState } from 'react';
import { SHOWN_FOR, stays, textOf, TO_UNDO } from '../toasts.js';

/** @typedef {(step: { id: number, again: boolean }) => void} OnStep */
/** @param {{ toast: import('../toasts.js').Toast, onClose: () => void, onStep?: OnStep | undefined }} props */
function Toast({ toast, onClose, onStep }) {
  const [over, setOver] = useState(false), keep = stays(toast), step = toast.step;
  // the same message again starts its time anew; the mouse on it stops the time
  useEffect(() => {
    if (keep || over) return undefined;
    const t = setTimeout(onClose, step ? TO_UNDO : SHOWN_FOR);
    return () => clearTimeout(t);
  }, [keep, over, toast.count]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a click anywhere on it closes it, also the one on the button (which is there for the keyboard)
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} onClick={onClose} onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      <span>{textOf(toast)}{toast.earlier > 0 && <small>{toast.earlier === 1 ? 'One earlier message is' : `${toast.earlier} earlier messages are`} no longer shown.</small>}</span>
      {step && <button type="button" className="act" onFocus={() => setOver(true)} onBlur={() => setOver(false)} onClick={() => onStep?.(step)}>{step.again ? 'Do it again' : 'Undo'}</button>}
      {keep && <button type="button" title="Close this message" aria-label="Close this message">×</button>}
    </div>
  );
}

/** The messages at the bottom of the window, the newest last. @param {{ list: import('../toasts.js').Toast[], onClose: (id: number) => void, onStep?: OnStep }} props */
export default function Toasts({ list, onClose, onStep }) {
  return <div className="toasts">{list.map(t => <Toast key={t.id} toast={t} onClose={() => onClose(t.id)} onStep={onStep} />)}</div>;
}
