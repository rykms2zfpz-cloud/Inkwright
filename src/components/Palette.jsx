import { useEffect, useMemo, useRef, useState } from 'react';
import { search } from '../palette.js';

const RECENT_KEY = 'palette.recent';

/**
 * Command palette (Ctrl+K). Type to filter; ↑/↓ to move; Enter to run; Esc to close.
 * @param {{ items: { id: string, label: string, group: string, hint?: string, run: () => void }[], onClose: () => void }} props
 */
export default function Palette({ items, onClose }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useRef(/** @type {HTMLDivElement | null} */ (null));
  const recent = useMemo(() => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } }, []);
  const results = useMemo(() => search(items, q, recent), [items, q, recent]);

  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const run = (/** @type {typeof items[number]} */ item) => {
    localStorage.setItem(RECENT_KEY, JSON.stringify([item.id, ...recent.filter((/** @type {string} */ r) => r !== item.id)].slice(0, 8)));
    onClose();
    item.run();
  };
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && results[sel]) { e.preventDefault(); run(results[sel]); }
  };

  return (
    <div className="modal palette-bg" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" onMouseDown={e => e.stopPropagation()}>
        <input autoFocus placeholder="Go to a view or chapter, or run an action…" value={q} onKeyDown={onKey}
          onChange={e => { setQ(e.target.value); setSel(0); }} aria-controls="palette-list" />
        <div className="palette-list" id="palette-list" role="listbox" ref={list}>
          {results.map((r, i) => (
            <div key={r.id} role="option" aria-selected={i === sel} className={`palette-item${i === sel ? ' on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => run(r)}>
              <span className="g">{r.group}</span><span className="l">{r.label}</span>{r.hint && <span className="h">{r.hint}</span>}
            </div>
          ))}
          {!results.length && <p className="muted" style={{ padding: '10px 14px' }}>Nothing matches “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}
