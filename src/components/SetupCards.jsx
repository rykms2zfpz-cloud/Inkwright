import { useRef } from 'react';
import { call } from '../api.js';

const EVIDENCE = { research: 'Researched', convention: 'Convention', proposal: 'Proposal' };

/**
 * A grid of Story Setup cards (ADR 057 §6): a radiogroup (single) or a checkbox group (multi) with a roving tabindex,
 * arrow keys, and 1–9 to pick. Badges are words, never colour alone.
 * @param {{ label: string, items: any[], scores: any[], selected: string[], multi?: boolean, max?: number,
 *   onToggle: (item: any) => void, onFocusItem?: (item: any) => void }} props
 */
export default function SetupCards({ label, items, scores, selected, multi = false, max = Infinity, onToggle, onFocusItem }) {
  const grid = useRef(/** @type {HTMLDivElement | null} */ (null));
  const score = new Map((scores || []).map(s => [s.id, s]));
  // recommended first, then by score; the library order breaks ties
  const order = items.map((it, i) => ({ it, s: score.get(it.id), i }))
    .sort((a, b) => (a.s?.conflicts?.length ? 1 : 0) - (b.s?.conflicts?.length ? 1 : 0) || (b.s?.recommended ? 1 : 0) - (a.s?.recommended ? 1 : 0) || (b.s?.score ?? 0) - (a.s?.score ?? 0) || a.i - b.i);
  const full = multi && selected.length >= max;
  const focusAt = (/** @type {number} */ i) => /** @type {HTMLElement | undefined} */ (grid.current?.querySelectorAll('[data-card]')[i])?.focus();
  const tabStop = Math.max(0, order.findIndex(o => selected.includes(o.it.id)));

  const onKey = (/** @type {React.KeyboardEvent} */ e, /** @type {number} */ i) => {
    const cols = Math.max(1, Math.round((grid.current?.clientWidth || 1) / ((/** @type {HTMLElement} */ (e.currentTarget)).offsetWidth || 1)));
    const move = { ArrowRight: 1, ArrowDown: cols, ArrowLeft: -1, ArrowUp: -cols, Home: -i, End: order.length - 1 - i }[e.key];
    if (move !== undefined) { e.preventDefault(); focusAt(Math.min(order.length - 1, Math.max(0, i + move))); return; }
    if (e.key === ' ') { e.preventDefault(); onToggle(order[i].it); return; }
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) { const o = order[Number(e.key) - 1]; if (o) { e.preventDefault(); onToggle(o.it); focusAt(Number(e.key) - 1); } }
  };

  return (
    <div ref={grid} className="setup-cards" role={multi ? 'group' : 'radiogroup'} aria-label={`${label}. Number keys 1 to 9 pick.`}>
      {order.map(({ it, s }, i) => {
        const on = selected.includes(it.id);
        const blocked = !on && ((s?.conflicts?.length ?? 0) > 0 || full);
        return (
          <div key={it.id} data-card className={`setup-card${on ? ' on' : ''}${blocked ? ' blocked' : ''}`}
            role={multi ? 'checkbox' : 'radio'} aria-checked={on} aria-disabled={blocked || undefined}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => !blocked && onToggle(it)} onFocus={() => onFocusItem?.(it)} onKeyDown={e => onKey(e, i)}>
            <div className="setup-card-head">
              {i < 9 && <kbd>{i + 1}</kbd>}
              <b>{it.name}</b>
            </div>
            <p>{it.summary}</p>
            {s?.recommended && s.why?.length > 0 && <p className="small">Fits: {s.why.join('; ')}</p>}
            <div className="setup-badges">
              {it.source === 'user' && <span className="badge mine">Mine</span>}
              {s?.recommended && <span className="badge rec">Recommended</span>}
              {s?.unusual && !s?.conflicts?.length && <span className="badge unusual">Unusual combo</span>}
              {s?.conflicts?.map((/** @type {string} */ c) => <span key={c} className="badge conflict">{c}</span>)}
              <span className="badge evidence">{EVIDENCE[/** @type {keyof typeof EVIDENCE} */ (it.evidence)]}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** What a card offers, for the right-hand panel. @param {{ item: any }} props */
export function CardPreview({ item }) {
  if (!item) return null;
  return (
    <div className="setup-preview">
      <h3>{item.name}</h3>
      <p>{item.summary}</p>
      {item.details && <p className="small">{item.details}</p>}
      {item.pros?.length > 0 && <p className="small"><b>Strengths:</b> {item.pros.join('; ')}</p>}
      {item.cons?.length > 0 && <p className="small"><b>Watch out:</b> {item.cons.join('; ')}</p>}
      {item.examples?.length > 0 && <p className="small"><b>Examples:</b> {item.examples.join(', ')}</p>}
      {item.tiers?.length > 0 && <p className="small"><b>Tiers:</b> {item.tiers.map((/** @type {any} */ t) => t.name).join(' → ')}</p>}
      {item.sources?.length > 0 && <p className="small muted">Sources: {item.sources.map((/** @type {any} */ s, /** @type {number} */ i) => <span key={i}>{i ? '; ' : ''}{s.url ? <a href="#" onClick={e => { e.preventDefault(); call('shell.open', s.url); }}>{s.title}</a> : s.title}</span>)}</p>}
    </div>
  );
}
