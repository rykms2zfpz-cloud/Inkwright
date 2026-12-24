import { useEffect, useRef } from 'react';

/** Long stretches without a change are cut to the paragraph next to one. @param {string} t @param {boolean} first @param {boolean} last */
function short(t, first, last) {
  const p = t.split(/(\n\s*\n)/);
  if (p.length < 7) return t;
  return `${first ? '' : p.slice(0, 3).join('')}…${last ? '' : p.slice(-3).join('')}`;
}

/**
 * The changes the AI made, each one to take or to leave (ADR 149). A click or Enter switches a change; J and K go on and back, A takes, R leaves.
 * @param {{ list: { change: boolean, before: string, after: string }[], left: Set<number>, onLeft: (left: Set<number>) => void, old?: boolean, fold?: boolean, focus?: boolean, disabled?: boolean }} props
 *   `left`: places in the list that stay as they were; `old`: show the old words beside the new ones
 */
export default function ChangeList({ list, left, onLeft, old = false, fold = false, focus = false, disabled = false }) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const all = () => /** @type {HTMLElement[]} */ ([...(box.current?.querySelectorAll('[data-change]') || [])]);
  useEffect(() => { if (focus) all()[0]?.focus(); }, [focus]);
  const set = (/** @type {number} */ i, /** @type {boolean} */ leave) => { if (disabled) return; const n = new Set(left); if (leave) n.add(i); else n.delete(i); onLeft(n); };
  const key = (/** @type {import('react').KeyboardEvent} */ e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const els = all(), at = els.indexOf(/** @type {HTMLElement} */ (document.activeElement)), i = Number(els[at]?.dataset.change), k = e.key.toLowerCase();
    const go = (/** @type {number} */ to) => { els[Math.max(0, Math.min(els.length - 1, to))]?.focus(); };
    if (k === 'j') go(at + 1);
    else if (k === 'k') go(at - 1);
    else if (at >= 0 && k === 'a') { set(i, false); go(at + 1); }
    else if (at >= 0 && k === 'r') { set(i, true); go(at + 1); }
    else if (at >= 0 && (k === 'enter' || k === ' ')) set(i, !left.has(i));
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div ref={box} className="change-list" role="group" aria-label="The changes, one by one" onKeyDown={key}>
      {list.map((s, i) => {
        if (!s.change) return <span key={i} className="stays">{fold ? short(s.after, i === 0, i === list.length - 1) : s.after}</span>;
        const out = left.has(i), was = s.before.trim() ? s.before : '', now = s.after.trim() ? s.after : '';
        return (
          <span key={i} data-change={i} role="button" tabIndex={0} aria-pressed={!out} aria-disabled={disabled} className={`one-change${out ? ' out' : ''}`}
            title={out ? 'Stays as it was. Click to take the change.' : 'The change is taken. Click to keep the old words.'} onClick={() => set(i, !out)}>
            {out ? (was || <i>(not added)</i>) : <>{(old || !now) && was && <del>{was}</del>}{now && <ins>{now}</ins>}</>}
          </span>
        );
      })}
    </div>
  );
}

/** "3 of 5 changes", or nothing when all are taken. @param {{ change: boolean }[]} list @param {Set<number>} left */
export const taken = (list, left) => { const n = list.filter(s => s.change).length; return left.size ? `${n - left.size} of ${n} changes` : ''; };
