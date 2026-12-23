import { useEffect, useRef, useState } from 'react';

/** Takes files dragged in from the Explorer, anywhere in the window (ADR 092). Text dragged inside the page is left alone. @param {{ onResult: (r: any) => void, notify: any }} props */
export default function DropZone({ onResult, notify }) {
  const [over, setOver] = useState(false), last = useRef({ onResult, notify });
  useEffect(() => { last.current = { onResult, notify }; });
  useEffect(() => {
    const files = (/** @type {DragEvent} */ e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const onOver = (/** @type {DragEvent} */ e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; setOver(true); };
    const onLeave = (/** @type {DragEvent} */ e) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = async (/** @type {DragEvent} */ e) => {
      if (!files(e)) return;
      e.preventDefault(); e.stopPropagation(); setOver(false);
      const list = [...(e.dataTransfer?.files || [])];   // an ordinary array: a FileList can't cross into the bridge
      const r = await /** @type {any} */ (window).inkwright.dropped(list).catch((/** @type {Error} */ err) => ({ ok: false, error: err.message }));
      if (!r.ok) last.current.notify(r.error, 'error'); else if (r.value) last.current.onResult(r.value);
    };
    window.addEventListener('dragover', onOver, true); window.addEventListener('dragleave', onLeave, true); window.addEventListener('drop', onDrop, true);
    return () => { window.removeEventListener('dragover', onOver, true); window.removeEventListener('dragleave', onLeave, true); window.removeEventListener('drop', onDrop, true); };
  }, []);
  return over ? <div className="drop-zone"><p><b>Drop it here</b><br />Word, Markdown or text: new chapters · EPUB: reference books · Folder: open as a novel</p></div> : null;
}
