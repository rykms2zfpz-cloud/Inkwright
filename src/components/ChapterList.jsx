import { memo, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { asButton } from '../keyboard.js';
import { fmt } from '../api.js';

// A novel can have 500 chapters. Every row is always there, so searching, scrolling and the keyboard work as in any list, but the
// three buttons of a row (two thirds of its elements) are only drawn near what is on the screen (ADR 175).
const AROUND = 20;

/** The rows that get their buttons: what is on the screen and some around it, in steps, so that scrolling seldom draws anything. */
export function rowsNear(scrollTop, height, all, count) {
  const row = count ? all / count : 0;
  if (!row || !height) return { from: 0, to: 3 * AROUND };   // not shown yet
  const first = Math.floor(scrollTop / row / AROUND) * AROUND;
  return { from: Math.max(0, first - AROUND), to: first + (Math.ceil(height / row / AROUND) + 2) * AROUND };
}

const Row = memo(function Row(/** @type {{ chapter: any, n: number, on: boolean, near: boolean, explicit: boolean, renaming: boolean, act: (what: string, ...args: any[]) => void }} */ { chapter: c, n, on, near, explicit, renaming, act }) {
  if (renaming) return <div className="file-row"><input className="file-rename" aria-label="Chapter title" autoFocus defaultValue={c.title === 'Untitled' ? '' : c.title} onBlur={e => act('rename', c.path, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') act('renaming', null); }} /></div>;
  return (
    // the row and its buttons are siblings: a button inside a button can't be reached by screen readers (M11 axe)
    <div className="file-row">
      <div className={`file ${on ? 'on' : ''}`} {...asButton} onClick={() => act('open', c.path)} onDoubleClick={() => act('renaming', c.path)}>
        <span className="n">{n}</span><span className="t">{c.title}</span>{explicit && <span className="lock" title="Marked explicit: never sent to Claude, only to the local model"><Icon name="lock" size={14} /></span>}<span className="w">{fmt(c.words)}</span>
      </div>
      {near && <span className="acts"><button className="icon" title="Rename" onClick={() => act('renaming', c.path)}><Icon name="edit" /></button><button className="icon" title={explicit ? 'Unmark explicit (Claude may read it again)' : 'Mark as explicit (never sent to Claude)'} onClick={() => act('mature', c.path, explicit ? 'none' : 'sexual')}><Icon name={explicit ? 'unlock' : 'lock'} /></button><button className="icon" title="Remove" onClick={() => act('remove', c.path)}><Icon name="trash" /></button></span>}
    </div>
  );
});

/** @param {{ chapters: any[], mature?: Record<string, string>, rel: string | null, renaming: string | null, act: (what: string, ...args: any[]) => void }} p `act` must stay the same function, or every key draws every row */
function ChapterList({ chapters, mature, rel, renaming, act }) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [near, setNear] = useState({ from: 0, to: 3 * AROUND });
  const count = chapters.length;
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const look = () => setNear(was => { const now = rowsNear(el.scrollTop, el.clientHeight, el.scrollHeight, count); return now.from === was.from && now.to === was.to ? was : now; });
    const size = new ResizeObserver(look);
    size.observe(el); el.addEventListener('scroll', look, { passive: true });
    return () => { size.disconnect(); el.removeEventListener('scroll', look); };
  }, [count]);
  return (
    <div className="file-list" ref={box}>
      {chapters.map((c, i) => <Row key={c.path} chapter={c} n={i + 1} on={c.path === rel} near={i >= near.from && i < near.to} explicit={mature?.[c.path] === 'sexual'} renaming={renaming === c.path} act={act} />)}
      {!count && <p className="muted small">No chapters yet. Write one yourself (+) or let the AI write the first one (right).</p>}
    </div>
  );
}

export default memo(ChapterList);
