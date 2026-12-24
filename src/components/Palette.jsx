import { useEffect, useMemo, useRef, useState } from 'react';
import { search } from '../palette.js';
import { chapterIn, things } from '../paletteThings.js';
import { settingThings } from '../settingsFind.js';
import PaletteMeaning from './PaletteMeaning.jsx';

const RECENT_KEY = 'palette.recent';
const NAMES = 8;   // names shown above the places in the text

/**
 * Command palette (Ctrl+K). Type to filter; ↑/↓ to move; Enter to run; Esc to close. From three letters on it also
 * looks into the text of the novel (`find`, ADR 133) and lists the places under the names. A name, with or without a
 * chapter ("Kael at chapter 300"), brings what can be done with it (`names`, `onThing`, ADR 145).
 * Settings come after the text, or first when "settings" is typed too.
 * With `meaning` it also finds passages by what happens in them (ADR 146): one line to choose, then its places stand alone.
 * @param {{ items: { id: string, label: string, group: string, hint?: string, run: () => void }[], onClose: () => void,
 *   find?: (q: string) => Promise<any>, onPlace?: (hit: any, pattern: string) => void,
 *   names?: (chapter: number | null) => Promise<any[]>, chapters?: { path: string, title: string }[], onThing?: (t: import('../paletteThings.js').Thing) => void,
 *   meaning?: (q: string) => Promise<any>, jobs?: any[], onLearn?: () => Promise<any>, onModel?: (model: string) => Promise<any> }} props
 */
export default function Palette({ items, onClose, find, onPlace, names: ask, chapters = [], onThing, meaning, jobs = [], onLearn, onModel }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useRef(/** @type {HTMLDivElement | null} */ (null));
  const recent = useMemo(() => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } }, []);
  const [found, setFound] = useState(/** @type {any} */ (null));   // the places in the text, with the words they are for
  const want = q.trim(), looks = !!find && want.length >= 3;
  useEffect(() => {
    if (!looks) return undefined;
    let on = true;
    const t = setTimeout(() => /** @type {any} */ (find)(want).then((/** @type {any} */ r) => { if (on && r) setFound({ ...r, want }); }).catch(() => { if (on) setFound({ hits: [], total: 0, want, failed: true }); }), 200);
    return () => { on = false; clearTimeout(t); };
  }, [want, looks]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [known, setKnown] = useState(/** @type {any[]} */ ([]));   // the names of the story; kept while those of another chapter load, so the list doesn't jump
  const chapter = Math.min(chapters.length, chapterIn(want).chapter || 0) || null;
  useEffect(() => {
    if (!ask) return undefined;
    let on = true;
    const t = setTimeout(() => ask(chapter).then(k => { if (on) setKnown(k); }).catch(() => {}), chapter ? 150 : 0);   // without them the search works as before
    return () => { on = false; clearTimeout(t); };
  }, [chapter]);   // eslint-disable-line react-hooks/exhaustive-deps
  const about = useMemo(() => { const r = things(want, { names: known, chapters }); return { ...r, items: r.items.map(x => ({ ...x, run: () => onThing?.(x) })) }; }, [want, known, chapters]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = useMemo(() => { const r = settingThings(want); return { ...r, items: r.items.map(x => ({ ...x, run: () => onThing?.(x) })) }; }, [want]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [deep, setDeep] = useState(/** @type {any} */ (null));   // the answer of the search by meaning, with the words it is for
  const think = (/** @type {string} */ words) => {
    setDeep({ want: words, state: 'asking' });
    /** @type {any} */ (meaning)(words).then((/** @type {any} */ r) => setDeep((/** @type {any} */ d) => (d?.want === words ? { ...r, want: words } : d)))
      .catch((/** @type {any} */ e) => setDeep((/** @type {any} */ d) => (d?.want === words ? { want: words, state: 'failed', why: e?.message || '' } : d)));
  };
  const meant = deep && deep.want === want ? deep : null;
  const box = useRef(/** @type {HTMLInputElement | null} */ (null));
  useEffect(() => { if (deep?.state === 'found') box.current?.focus(); }, [deep]);   // the button that was pressed is gone: ↑, ↓ and Enter must go on working
  const text = looks && found?.want === want ? found : null;
  const names = useMemo(() => search(items, q, recent), [items, q, recent]);
  // as soon as the author may be looking for text, few names: the list must not jump when the places arrive
  const listed = looks ? names.slice(0, NAMES) : names;
  const place = (/** @type {any} */ h, /** @type {string} */ group, /** @type {string} */ pattern) => ({ id: `${group}:${h.path}:${h.nth}:${pattern}`, group, label: '', hint: h.title, place: h, run: () => onPlace?.(h, pattern) });
  const deeper = meaning && looks && !meant ? [{ id: 'meaning', group: 'Meaning', label: `Find passages about “${want}”`, hint: 'not word for word', stay: true, run: () => think(want) }] : [];
  /** @type {any[]} */
  const results = meant?.hits?.length ? meant.hits.map((/** @type {any} */ h) => place(h, 'Meaning', h.pattern)) : [...(set.first ? set.items : []), ...(about.first ? [...about.items, ...listed] : [...listed, ...about.items]), ...(text?.hits || []).map((/** @type {any} */ h) => place(h, 'Text', text.pattern)), ...(set.first ? [] : set.items), ...deeper];

  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const run = (/** @type {any} */ item) => {
    if (item.stay) { setSel(0); item.run(); return; }
    if (!item.place && !item.ask && !item.open) localStorage.setItem(RECENT_KEY, JSON.stringify([item.id, ...recent.filter((/** @type {string} */ r) => r !== item.id)].slice(0, 8)));
    onClose();
    item.run();
  };
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && results[sel]) { e.preventDefault(); run(results[sel]); }
  };

  // a line that appears under a resting mouse is not chosen: only a mouse that moves picks
  return (
    <div className="modal palette-bg" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" onMouseDown={e => e.stopPropagation()}>
        <input ref={box} autoFocus placeholder={find ? 'Find text, a chapter, a page, or “Kael at chapter 3”…' : 'Go to a page, or run an action…'} value={q} onKeyDown={onKey}
          onChange={e => { setQ(e.target.value); setSel(0); }} aria-controls="palette-list" />
        <div className="palette-list" id="palette-list" role="listbox" ref={list}>
          {results.map((r, i) => (
            <div key={r.id} role="option" aria-selected={i === sel} className={`palette-item${i === sel ? ' on' : ''}${'ask' in r ? ' thing' : ''}`} onMouseMove={e => { if (e.movementX || e.movementY) setSel(i); }} onClick={() => run(r)}>
              <span className="g">{r.group}</span>
              {'place' in r ? <span className="l place"><span>{r.place.before}</span>{r.place.hit && <mark>{r.place.hit}</mark>}<span>{r.place.after}</span></span> : <span className="l">{r.label}</span>}{r.hint && <span className="h">{r.hint}</span>}
            </div>
          ))}
          {!results.length && !meant && (!looks || text) && <p className="muted" style={{ padding: '10px 14px' }}>Nothing matches “{q}”.</p>}
        </div>
        {meant ? <PaletteMeaning r={meant} jobs={jobs} again={() => think(want)} onLearn={onLearn} onModel={onModel} /> : looks && !(about.first && chapter && !text?.total) && <p className="palette-note" role="status">{!text ? 'Looking in the text…' : text.failed ? 'The text could not be searched just now.' : !text.total ? 'Not in the text of the novel.'
          : `${text.words ? 'Not word for word. All of these words together: ' : ''}${text.total} ${text.total === 1 ? 'place' : 'places'} in ${text.files} ${text.files === 1 ? 'file' : 'files'}${text.total > text.hits.length ? `, the first ${text.hits.length} are listed` : ''}.`}</p>}
      </div>
    </div>
  );
}
