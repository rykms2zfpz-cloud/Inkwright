import { useEffect, useState } from 'react';
import { SHOWN_FOR, stays, textOf } from '../toasts.js';

/** @param {{ toast: import('../toasts.js').Toast, onClose: () => void }} props */
function Toast({ toast, onClose }) {
  const [over, setOver] = useState(false), keep = stays(toast);
  // the same message again starts its time anew; the mouse on it stops the time
  useEffect(() => {
    if (keep || over) return undefined;
    const t = setTimeout(onClose, SHOWN_FOR);
    return () => clearTimeout(t);
  }, [keep, over, toast.count]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a click anywhere on it closes it, also the one on the button (which is there for the keyboard)
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} onClick={onClose} onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      <span>{textOf(toast)}{toast.earlier > 0 && <small>{toast.earlier === 1 ? 'One earlier message is' : `${toast.earlier} earlier messages are`} no longer shown.</small>}</span>
      {keep && <button type="button" title="Close this message" aria-label="Close this message">×</button>}
    </div>
  );
}

/** The messages at the bottom of the window, the newest last. @param {{ list: import('../toasts.js').Toast[], onClose: (id: number) => void }} props */
export default function Toasts({ list, onClose }) {
  return <div className="toasts">{list.map(t => <Toast key={t.id} toast={t} onClose={() => onClose(t.id)} />)}</div>;
}
