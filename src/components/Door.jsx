import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import ArtImage from './ArtImage.jsx';
import { call } from '../api.js';
import { cut, doorOf, named } from '../doors.js';

/** @typedef {{ known: import('../doors.js').Named[], chapters: { path: string, title: string }[], go: (w: import('../doors.js').Where) => void }} Book */
const Doors = createContext(/** @type {Book} */ ({ known: [], chapters: [], go: () => {} }));

/**
 * The names of the open novel for all doors in it. Read again when `stamp` changes (a page was opened, a chapter was written).
 * @param {{ root: string, stamp: string, chapters: any[], onGo: (w: import('../doors.js').Where) => void, children: any }} props
 */
export function DoorNames({ root, stamp, chapters, onGo, children }) {
  const [known, setKnown] = useState(/** @type {{ root: string, names: import('../doors.js').Named[] }} */ ({ root: '', names: [] }));
  useEffect(() => {
    if (!root) return undefined;
    let on = true;
    const t = setTimeout(() => call('find.names', null).then(names => { if (on) setKnown({ root, names }); }).catch(() => {}), 200);   // without them names are plain text, as before
    return () => { on = false; clearTimeout(t); };
  }, [root, stamp]);
  const book = useMemo(() => ({ known: known.root === root ? known.names : [], chapters, go: onGo }), [known, root, chapters, onGo]);
  return <Doors.Provider value={book}>{children}</Doors.Provider>;
}

/** A click that belongs to the door and not to the row it stands in. @param {any} e @param {() => void} go */
const only = (e, go) => { e.preventDefault(); e.stopPropagation(); go(); };

/** @param {{ of: import('../doors.js').Named, children: any }} props */
function NameDoor({ of, children }) {
  const { go } = useContext(Doors), [card, setCard] = useState(/** @type {{ left: number, top?: number, bottom?: number } | null} */ (null)), wait = useRef(/** @type {any} */ (0));
  useEffect(() => () => clearTimeout(wait.current), []);
  const show = (/** @type {HTMLElement} */ el) => { const r = el.getBoundingClientRect(); setCard({ left: Math.max(8, Math.min(r.left, innerWidth - 348)), ...(r.bottom > innerHeight - 260 ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) }); };
  const close = () => { clearTimeout(wait.current); setCard(null); };
  return (
    <span className="door-at" onMouseLeave={close}>
      <button type="button" className="door" onClick={e => only(e, () => { close(); go(doorOf(of)); })} onKeyDown={e => { if (e.key === 'Escape' && card) { e.stopPropagation(); close(); } else if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}
        onMouseEnter={e => { const el = e.currentTarget; clearTimeout(wait.current); wait.current = setTimeout(() => show(el), 350); }}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget); }} onBlur={close}>{children}</button>
      {card && <span className="name-card" role="status" style={card}>
        {of.picture && <ArtImage quiet file={of.picture} alt="" />}
        <span><b>{of.name}</b> <span className="muted small">{of.kind}</span><span className="small door-text">{of.text || 'Nothing is written about this one yet.'}</span></span></span>}
    </span>
  );
}

/** A name that opens its page; plain text while the story does not know it. @param {{ name: string, children?: any }} props */
export function Door({ name, children = name }) {
  const { known } = useContext(Doors), of = named(known, name);
  return of ? <NameDoor of={of}>{children}</NameDoor> : children;
}

/** Several names with commas between them. @param {{ names: string[] }} props */
export const DoorList = ({ names }) => names.map((n, i) => <span key={n + i}>{i > 0 && ', '}<Door name={n} /></span>);

/** A longer text; the names in it are doors. @param {{ children: string | null | undefined }} props */
export function Named({ children }) {
  const { known } = useContext(Doors), text = String(children ?? ''), parts = useMemo(() => cut(text, known), [text, known]);
  return parts.map((p, i) => (typeof p === 'string' ? p : <NameDoor key={i} of={p.of}>{p.text}</NameDoor>));
}

/** A chapter that opens in Write, by its file or its number; plain text while it is not written. @param {{ path?: string | undefined, number?: number | undefined, children: any }} props */
export function ChapterDoor({ path, number, children }) {
  const { chapters, go } = useContext(Doors), c = path ? chapters.find(x => x.path === path) : chapters[Number(number) - 1];
  return c ? <button type="button" className="door" title={`Open “${c.title}” in Write`} onClick={e => only(e, () => go({ open: c.path }))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}>{children}</button> : children;
}
