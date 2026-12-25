import { useState } from 'react';
import { fmt } from '../api.js';

/** @typedef {{ tokens: number, generate: number, numCtx: number, model?: string, sections: Record<string, number>, dropped?: string[], codex: any[], references?: any[] }} Call one prompt for the local writer: sizes, names and reasons, never its text (ADR 014) */

const SECTION = /** @type {Record<string, string>} */ ({ rules: 'Rules and voice', card: 'Scene card', codex: 'Codex', summary: 'Story so far', exemplars: 'Your writing', references: 'Reference passages', recent: 'Text so far' });

/** @param {{ c: Call }} props */
const Bar = ({ c }) => <span className="ctx-bar" aria-hidden="true">{Object.entries(c.sections).filter(([, t]) => t).map(([k, t]) => <span key={k} data-part={k} className={`ctx-${k}`} style={{ width: `${(t / (c.numCtx || 1)) * 100}%` }} title={`${SECTION[k] || k}: ${fmt(t)} tokens`} />)}</span>;

/** What one prompt was made of, and why the codex entries are in or out. @param {{ c: Call, mark?: string, bar?: boolean }} props mark: the block to point at */
export default function ContextCall({ c, mark = '', bar = true }) {
  return <>
    <p className="small">{c.model && `${c.model} · `}prompt {fmt(c.tokens)} + answer {fmt(c.generate)} of {fmt(c.numCtx)} tokens</p>
    {bar && <Bar c={c} />}
    <table className="small ctx-table"><tbody>{Object.entries(c.sections).map(([k, t]) => <tr key={k} className={k === mark ? 'on' : ''} aria-current={k === mark || undefined}><th><i className={`ctx-dot ctx-${k}`} aria-hidden="true" />{SECTION[k] || k}</th><td>{fmt(t)} tokens</td><td className="warn">{c.dropped?.includes(k) ? 'left out: no room' : ''}</td></tr>)}</tbody></table>
    {!!c.references?.length && <><h4>Reference passages</h4><ul className="ctx-list">{c.references.map(r => <li key={r.id}>✓ <b>{r.title}</b> <span className="small">{r.author} · {r.tokens} tokens · matches: {r.why}</span></li>)}</ul></>}
    <h4>Codex</h4>
    {c.codex.length ? <ul className="ctx-list">{c.codex.map(r => <li key={r.id} className={r.included ? '' : 'muted'}>{r.included ? '✓' : '·'} <b>{r.name}</b> <span className="small">{r.included ? `${r.tokens} tokens · ` : ''}{r.reason}</span></li>)}</ul> : <p className="muted small">No entry was needed for this part.</p>}
  </>;
}

/** The slim bar over a part of a draft: how its prompt was filled. A click opens it at that block. @param {{ saw: Call | undefined }} props */
export function WriterSaw({ saw }) {
  const [at, setAt] = useState(/** @type {string | null} */ (null));   // the block pointed at; '' for all of it
  if (!saw) return null;   // written by an older version of Inkwright
  const used = Object.values(saw.sections).reduce((a, b) => a + b, 0);
  return <div className="writer-saw">
    <button type="button" className="writer-saw-bar" aria-expanded={at !== null} onClick={e => { const k = /** @type {HTMLElement} */ (e.target).dataset.part || ''; setAt(at !== null && (k === at || !k) ? null : k); }}>
      <span className="muted small">What the writer saw · {fmt(used)} tokens{saw.dropped?.length ? <span className="warn"> · {saw.dropped.map(k => SECTION[k] || k).join(', ')} left out</span> : ''}</span><Bar c={{ ...saw, numCtx: used }} /></button>
    {at !== null && <div className="writer-saw-more"><ContextCall c={saw} mark={at} bar={false} /></div>}
  </div>;
}
