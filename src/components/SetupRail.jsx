import { useEffect, useRef, useState } from 'react';
import { hasContent, isAnswered, movePage, usualOrder } from '../setupOrder.js';
import { nav } from '../storySetup.js';

/**
 * The list of pages (F2, ADR 174): every page is open; a tick means answered, a dot means suggested and not looked at.
 * "Change the order" turns the list into one with arrows; the order is saved with the setup.
 * @param {{ steps: any[], visible: string[], bp: any, current: string, guided: boolean, onOpen: (id: string) => void, onChange: (bp: any) => void, onClose: () => void, old?: string[] }} props  `old`: pages filled before the story changed
 */
export default function SetupRail({ steps, visible, bp, current, guided, old = [], onOpen, onChange, onClose }) {
  const [moving, setMoving] = useState(false), [said, setSaid] = useState('');
  const list = useRef(/** @type {HTMLOListElement | null} */ (null)), back = useRef('');
  const stepOf = (/** @type {string} */ id) => steps.find(s => s.id === id);
  const where = nav(visible, current), groups = usualOrder(steps, bp);
  const pages = visible.filter(id => !['step.start', 'step.review'].includes(id)), done = pages.filter(id => isAnswered(bp, stepOf(id))).length;
  // the focus stays on the arrow of the page that moved; at an end, on its other arrow
  useEffect(() => {
    if (!back.current) return;
    const [id, dir] = back.current.split(' '); back.current = '';
    const at = (/** @type {string} */ d) => /** @type {HTMLButtonElement | null} */ (list.current?.querySelector(`[data-move="${id} ${d}"]`));
    const b = at(dir); (b?.disabled ? at(dir === 'up' ? 'down' : 'up') : b)?.focus();
  }, [bp.order]);
  const move = (/** @type {string} */ id, /** @type {number} */ by) => {
    const next = movePage(bp, steps, visible, id, by);
    if (next === bp) return;
    back.current = `${id} ${by < 0 ? 'up' : 'down'}`;
    setSaid(`${stepOf(id).title} moved to position ${visible.indexOf(id) + 1 + by} of ${visible.length}`);
    onChange(next);
  };
  const mark = (/** @type {string} */ id, /** @type {number} */ i) => {
    if (old.includes(id)) return ['↻', 'Your story changed: '];
    if (isAnswered(bp, stepOf(id))) return ['✓', 'Answered: '];
    return guided && hasContent(bp, stepOf(id)) ? ['•', 'Suggested: '] : [`${i + 1}.`, ''];
  };
  return (
    <nav className="setup-rail" aria-label="Setup steps">
      <p className="muted small">Step {where.index + 1} of {where.count}{guided && `, ${done} answered`}</p>
      {guided && <p className="muted small">Open any page, in any order. ✓ is answered, • is only suggested so far.{visible.some(id => old.includes(id)) ? ' ↻ was filled before your story changed.' : ''}</p>}
      <ol ref={list}>
        {visible.map((id, i) => {
          const s = stepOf(id), [sign, says] = mark(id, i), fixed = ['step.start', 'step.review'].includes(id);
          const group = groups && s.group && s.group !== stepOf(visible[i - 1] || '')?.group;
          return <li key={id}>{group && <span className="setup-group">{s.group}</span>}
            <div className="setup-page">
              <button className={`link${id === current ? ' on' : ''}`} aria-current={id === current ? 'step' : undefined} onClick={() => onOpen(id)}>
                <span aria-hidden="true">{sign}</span> {says && <span className="sr-only">{says}</span>}{s.title}{bp.unresolved.includes(id) ? ' (open)' : ''}
              </button>
              {moving && !fixed && <>
                <button className="small" data-move={`${id} up`} aria-label={`Move ${s.title} up`} disabled={i <= 1} onClick={() => move(id, -1)}>↑</button>
                <button className="small" data-move={`${id} down`} aria-label={`Move ${s.title} down`} disabled={i >= visible.length - 2} onClick={() => move(id, 1)}>↓</button>
              </>}
            </div>
          </li>;
        })}
      </ol>
      <span className="sr-only" role="status">{said}</span>
      {guided && <button className="small" aria-pressed={moving} onClick={() => setMoving(!moving)}>{moving ? 'Done moving' : 'Change the order'}</button>}
      <button className="small" onClick={onClose}>Close (Esc)</button>
    </nav>
  );
}
