import { createContext, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { partAt, readFolds, readingLine, withFolds } from '../sections.js';

// The shared parts of a long form: sections that fold, and a list at the side to jump to them. Which ones are folded is
// remembered per page on this PC, like the width of the side panels.
const KEY = 'form.folds';
const load = () => readFolds(localStorage.getItem(KEY));

/** @typedef {{ id: string, title: string, off?: boolean }} Part `off`: not shown right now (a search, or it does not apply) */
const Form = createContext(/** @type {any} */ (null));

/** The box the page scrolls in. @param {HTMLElement} el @returns {HTMLElement} */
function scroller(el) {
  for (let p = el.parentElement; p; p = p.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(p).overflowY)) return p;
  return document.documentElement;
}

/** How far below the top of the window a section stands after a jump: under the list when that is a row on top. @param {HTMLElement} box @param {HTMLElement | null} nav */
function clearance(box, nav) {
  const pad = parseFloat(getComputedStyle(box).paddingTop) || 0, css = nav && getComputedStyle(nav);
  if (!nav || !css || css.position !== 'sticky') return pad + 12;
  const top = pad + (parseFloat(css.top) || 0);
  return nav.offsetWidth > (nav.parentElement?.offsetWidth || 0) / 2 ? top + nav.offsetHeight + 10 : top;
}

/**
 * @param {{ page: string, label: string, parts: Part[], open?: boolean, level?: 'h2' | 'h3' | 'h4', handle?: import('react').Ref<{ jump: (id: string, item?: string) => void }>, children: any }} props
 *   `page`: the name the folds are kept under; `label`: names the list for screen readers; `open`: show every section
 *   open for now (a search); `handle`: lets the page jump to a section, or to one `data-setting` in it
 */
export default function Sections({ page, label, parts, open = false, level = 'h2', handle, children }) {
  const [folds, setFolds] = useState(load);
  const [peek, setPeek] = useState(/** @type {string[]} */ ([]));   // folded, but opened by a jump: not remembered
  const [now, setNow] = useState('');
  const [wanted, setWanted] = useState(/** @type {{ id: string, item: string } | null} */ (null));
  const root = useRef(/** @type {HTMLDivElement | null} */ (null)), nav = useRef(/** @type {HTMLElement | null} */ (null));
  const held = useRef(/** @type {{ id: string, at: number } | null} */ (null));   // the section jumped to stays marked until the page is scrolled
  const shown = parts.filter(p => !p.off), isOpen = (/** @type {string} */ id) => open || peek.includes(id) || !(folds[page] || []).includes(id);

  const fold = (/** @type {string[]} */ ids, /** @type {boolean} */ folded) => {
    const next = withFolds(load(), page, ids, folded);   // read again: another form may have changed its own
    localStorage.setItem(KEY, JSON.stringify(next));
    setFolds(next); setPeek(p => p.filter(x => !ids.includes(x)));
  };
  const reveal = (/** @type {string} */ id) => setPeek(p => (p.includes(id) ? p : [...p, id]));
  const jump = (/** @type {string} */ id, item = '') => { reveal(id); setNow(id); setWanted({ id, item }); };
  useImperativeHandle(handle, () => ({ jump }));

  const places = useCallback(() => [...(root.current?.querySelectorAll('[data-section]:not([hidden])') || [])], []);
  const look = useCallback(() => {
    if (!root.current) return;
    const box = scroller(root.current), top = box.getBoundingClientRect().top;
    if (held.current && Math.abs(held.current.at - box.scrollTop) < 2) return setNow(held.current.id);
    held.current = null;
    setNow(partAt(places().map(e => ({ id: e.getAttribute('data-section') || '', top: e.getBoundingClientRect().top - top })), readingLine(box.scrollTop, box.scrollHeight - box.clientHeight, box.clientHeight, clearance(box, nav.current))));
  }, [places]);
  useEffect(() => {
    if (!root.current) return undefined;
    const box = scroller(root.current);
    box.addEventListener('scroll', look, { passive: true });
    return () => box.removeEventListener('scroll', look);
  }, [look]);

  // After a jump: the section is open by now. Its top comes under the top of the window, and the focus goes into it
  useLayoutEffect(() => {
    const el = /** @type {HTMLElement | undefined} */ (wanted ? places().find(e => e.getAttribute('data-section') === wanted.id) : undefined);
    if (!el || !wanted) return;
    const item = wanted.item ? /** @type {HTMLElement | null} */ (el.querySelector(`[data-setting="${wanted.id}.${wanted.item}"]:not([hidden])`)) : null;
    const box = scroller(el), at = item || el;
    box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - clearance(box, nav.current);
    held.current = { id: wanted.id, at: box.scrollTop };
    (/** @type {HTMLElement | null} */ (item?.matches('input, select, button') ? item : item?.querySelector('input, select, button, summary')) || el).focus({ preventScroll: true });
  }, [wanted, places]);

  // the guided tour points at something inside a folded section: open it, without remembering that
  useEffect(() => {
    const onReveal = (/** @type {any} */ e) => {
      const id = root.current?.querySelector(`[data-tour="${e.detail}"]`)?.closest('[data-section]')?.getAttribute('data-section');
      if (id) reveal(id);
    };
    window.addEventListener('tour:reveal', onReveal);
    return () => window.removeEventListener('tour:reveal', onReveal);
  }, []);

  const on = shown.some(p => p.id === now) ? now : shown[0]?.id, anyOpen = shown.some(p => isOpen(p.id));
  return (
    <Form.Provider value={{ page, parts, isOpen, level, toggle: (/** @type {string} */ id) => fold([id], isOpen(id)), fixed: open }}>
      <div className="sections" ref={root}>
        {parts.length > 2 && shown.length > 0 && <nav className="jump-list" aria-label={label} ref={nav}>
          <ul>{shown.map(p => <li key={p.id}><button aria-current={p.id === on ? 'true' : undefined} onClick={() => jump(p.id)}>{p.title}</button></li>)}</ul>
          {!open && <button className="link small" onClick={() => fold(shown.map(p => p.id), anyOpen)}>{anyOpen ? 'Fold all' : 'Open all'}</button>}
        </nav>}
        <div className="sections-body">{children}</div>
      </div>
    </Form.Provider>
  );
}

/**
 * One section of the form around it. What is inside stays there while it is folded, so nothing typed is lost.
 * @param {{ id: string, note?: any, className?: string, children: any, [data: `data-${string}`]: string }} props `note`: a few words beside the title, such as a count
 */
export function Section({ id, note, className = '', children, ...data }) {
  const { page, parts, isOpen, level: H, toggle, fixed } = useContext(Form);
  const part = parts.find((/** @type {Part} */ p) => p.id === id), key = `${page}.${id}`, open = isOpen(id);
  if (!part) return null;
  return (
    <section {...data} className={`section ${className}`} data-section={id} hidden={!!part.off} tabIndex={-1} aria-labelledby={`title-${key}`}>
      <H className="fold-head">
        {fixed ? <span id={`title-${key}`}>{part.title}</span>
          : <button aria-expanded={open} aria-controls={`body-${key}`} onClick={() => toggle(id)}><span className="fold-mark" aria-hidden="true">{open ? '▾' : '▸'}</span><span id={`title-${key}`}>{part.title}</span></button>}
        {note && <span className="muted small">{note}</span>}
      </H>
      <div id={`body-${key}`} className="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}
