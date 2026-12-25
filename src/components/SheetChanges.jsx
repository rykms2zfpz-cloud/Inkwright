import { useState } from 'react';

/**
 * Changes to a sheet, one line each with a tick. Nothing changes until the author presses the button, and Save still writes it.
 * @param {{ changes: { id: string, title: string, now: string, next: string }[], onApply: (taken: any[]) => void, children?: any }} props
 */
export default function SheetChanges({ changes, onApply, children }) {
  const [off, setOff] = useState(/** @type {Record<string, boolean>} */ ({}));
  const taken = changes.filter(c => !off[c.id]);
  return <>
    {changes.map(c => (
      <label key={c.id} className="setup-change">
        <input type="checkbox" checked={!off[c.id]} onChange={e => setOff({ ...off, [c.id]: !e.target.checked })} />
        <span><b>{c.title}</b>{c.now && <span><span className="muted">Now:</span> {c.now}</span>}<span><span className="muted">{c.now ? 'New:' : 'Add:'}</span> {c.next}</span></span>
      </label>
    ))}
    {children}
    {changes.length > 0 && <button className="primary" disabled={!taken.length} onClick={() => onApply(taken)}>Take {taken.length === changes.length ? 'all' : 'these'} ({taken.length})</button>}
  </>;
}
