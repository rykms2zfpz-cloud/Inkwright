import { useState } from 'react';
import { summary } from '../storySetup.js';

const SEVERITY = { conflict: 'Must fix', warn: 'Worth a look', info: 'Tip' };
const ORDER = ['conflict', 'warn', 'info'];

/**
 * The advice panel (ADR 057 §6): warnings grouped by severity in a polite live region, each with "Why?", the fixes
 * it suggests and "Dismiss".
 * @param {{ warnings: any[], byId: Map<string, any>, onDismiss: (id: string) => void, onFix?: (item: any) => void }} props
 */
export function Warnings({ warnings, byId, onDismiss, onFix }) {
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const shown = (warnings || []).filter(w => w.severity !== 'auto');
  return (
    <section className="setup-warnings" aria-live="polite" aria-label="Advice">
      <h3>Advice</h3>
      {!shown.length && <p className="muted small">Nothing to flag. Your choices fit together.</p>}
      {ORDER.map(sev => shown.filter(w => w.severity === sev).map(w => (
        <div key={w.id} className={`setup-warning ${sev}`}>
          <div><span className="badge">{SEVERITY[/** @type {keyof SEVERITY} */ (sev)]}</span> {w.message}</div>
          <div className="row">
            <button className="link small" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>Why?</button>
            {sev !== 'conflict' && <button className="link small" onClick={() => onDismiss(w.id)}>Dismiss</button>}
          </div>
          {open === w.id && <div className="small">
            <p>{w.why}</p>
            {w.sources?.length > 0 && <p className="muted">Sources: {w.sources.map((/** @type {any} */ s) => s.title).join('; ')}</p>}
            {onFix && w.suggest?.length > 0 && <div className="row wrap">Fixes: {w.suggest.map((/** @type {string} */ id) => byId.get(id) && <button key={id} className="small" onClick={() => onFix(byId.get(id))}>{byId.get(id).name}</button>)}</div>}
          </div>}
        </div>
      )))}
    </section>
  );
}

/**
 * The last step: what was chosen, and an optional idea for the planner. "Start planning" is the only submit.
 * @param {{ bp: any, byId: Map<string, any>, onSpark: (text: string) => void, onStart: () => void, busy?: boolean }} props
 */
export default function SetupReview({ bp, byId, onSpark, onStart, busy }) {
  const rows = summary(bp, byId);
  return (
    <div className="setup-review">
      <dl>{rows.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>
      {bp.unresolved.length > 0 && <p className="small">Left to the brainstorm: {bp.unresolved.map((/** @type {string} */ s) => s.replace(/^step\./, '')).join(', ')}.</p>}
      <label>Your idea (optional)<textarea rows={5} value={bp.spark} onChange={e => onSpark(e.target.value)} /></label>
      <button className="primary" disabled={busy} onClick={onStart}>Start planning</button>
    </div>
  );
}
