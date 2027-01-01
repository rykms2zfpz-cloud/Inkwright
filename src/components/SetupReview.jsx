import { CLAUDE_ONLY } from '../edition.js';
import { useState } from 'react';
import { call } from '../api.js';
import BibleModules from './BibleModules.jsx';
import { ENDINGS, endingOf, setEnding, summary } from '../storySetup.js';

const SEVERITY = { conflict: 'Must fix', warn: 'Worth a look', info: 'Tip' };
const ORDER = ['conflict', 'warn', 'info'];

/**
 * The advice panel (ADR 057 §6): warnings grouped by severity in a polite live region, each with "Why?", the fixes
 * it suggests and "Dismiss".
 * @param {{ warnings: any[], byId: Map<string, any>, onDismiss: (id: string) => void, onFix?: (item: any) => void }} props
 */
export function Warnings({ warnings, byId, onDismiss, onFix }) {
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const [fixes, setFixes] = useState(/** @type {string | null} */ (null));
  const shown = (warnings || []).filter(w => w.severity !== 'auto');
  return (
    <section className="setup-warnings" aria-live="polite" aria-label="Advice">
      <h3>Advice</h3>
      {!shown.length && <p className="muted small">Nothing to flag. Your choices fit together.</p>}
      {ORDER.map(sev => shown.filter(w => w.severity === sev).map(w => (
        <div key={w.id} className={`setup-warning ${sev}`}>
          <div><span className="badge">{SEVERITY[/** @type {keyof typeof SEVERITY} */ (sev)]}</span> {w.message}</div>
          <div className="row">
            <button className="link small" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>Why?</button>
            {onFix && w.suggest?.length > 0 && <button className="link small" aria-expanded={fixes === w.id} onClick={() => setFixes(fixes === w.id ? null : w.id)}>Show fixes</button>}
            {sev !== 'conflict' && <button className="link small" onClick={() => onDismiss(w.id)}>Dismiss</button>}
          </div>
          {open === w.id && <div className="small">
            <p>{w.why}</p>
            {w.sources?.length > 0 && <p className="muted">Sources: {w.sources.map((/** @type {any} */ s) => s.title).join('; ')}</p>}
          </div>}
          {fixes === w.id && <div className="row wrap small" role="group" aria-label={`Fixes for: ${w.message}`}>{w.suggest.map((/** @type {string} */ id) => byId.get(id) && <button key={id} className="small" title={byId.get(id).summary} onClick={() => { setFixes(null); onFix?.(byId.get(id)); }}>{byId.get(id).name}</button>)}</div>}
        </div>
      )))}
    </section>
  );
}

/**
 * The last step: what was chosen, and an optional idea for the planner. "Start planning" is the only submit.
 * @param {{ bp: any, byId: Map<string, any>, onSpark: (text: string) => void, onChange: (bp: any) => void, onStart: () => void, onRestore: () => void, busy?: boolean, changes?: any }} props `changes`: when editing, shown in place of the idea and Start planning
 */
export default function SetupReview({ bp, byId, onSpark, onChange, onStart, onRestore, busy, changes = null }) {
  const rows = summary(bp, byId);
  return (
    <div className="setup-review">
      <dl>{rows.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>
      {bp.unresolved.length > 0 && <p className="small">Left to the brainstorm: {bp.unresolved.map((/** @type {string} */ s) => s.replace(/^step\./, '')).join(', ')}.</p>}
      {bp.dismissed.length > 0 && <p className="small">You dismissed {bp.dismissed.length} piece{bp.dismissed.length === 1 ? '' : 's'} of advice. <button className="link small" onClick={onRestore}>Bring it back</button></p>}
      <label className="row">How should it end?
        <select value={endingOf(bp)} onChange={e => onChange(setEnding(bp, e.target.value))}>
          <option value="">Not decided: the planner asks</option>
          {ENDINGS.map(([k, title]) => <option key={k} value={k}>{title}</option>)}
        </select>
      </label>
      {!changes && <label>Your idea (optional)<textarea rows={5} value={bp.spark} onChange={e => onSpark(e.target.value)} /></label>}
      <BibleModules bp={bp} />
      <AiSees bp={bp} />
      {changes || <button className="primary" disabled={busy} onClick={onStart}>Start planning</button>}
    </div>
  );
}

/** "What the AI sees": the planner's Blueprint section and the first message, with their size in tokens. @param {{ bp: any }} props */
function AiSees({ bp }) {
  const [p, setP] = useState(/** @type {any} */ (null));
  const [err, setErr] = useState('');
  return (
    <details className="ai-sees" onToggle={e => { if (/** @type {HTMLDetailsElement} */ (e.currentTarget).open) call('blueprint.preview', bp).then(setP, x => setErr(x.message)); }}>
      <summary>What the AI sees</summary>
      {err && <p className="warn small">{err}</p>}
      {p && <>
        <p className="small muted">Planner instructions: about {p.claude.tokens} tokens for Claude (limit 2,500){CLAUDE_ONLY ? '' : `, ${p.local.tokens} for a local model (limit 900)${p.local.dropped.length ? `; the local model misses ${p.local.dropped.length} lower-priority line(s)` : ''}`}. These fill empty Story Bible fields: {Object.keys(p.seeds.values).length} field(s) and {Object.keys(p.seeds.lists).length} list(s).</p>
        <h3>First message to the planner</h3>
        <pre className="small">{p.start}</pre>
        <h3>Planner instructions</h3>
        <pre className="small">{p.claude.text}</pre>
      </>}
    </details>
  );
}
