import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import BibleModules from './BibleModules.jsx';

const STATE = /** @type {Record<string, string>} */ ({ new: 'new', changed: 'changed', deleted: 'you took this out', gone: 'no longer in Inkwright' });
const starts = (/** @type {any} */ b, /** @type {any} */ c) => (b.state === 'new' || b.state === 'changed') && !c.clash;
const show = (/** @type {string} */ l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '');

/**
 * "Export to Story Bible" (ADR 076): every block and every changed line with a tick; nothing is written before the button.
 * @param {{ ctx: any, unsaved?: string, onClose: () => void }} props `unsaved`: a character whose edits are not saved yet
 */
export default function BibleExport({ ctx, unsaved, onClose }) {
  const { notify, refreshNovel, setOpenFile, setView } = ctx;
  const [p, setP] = useState(/** @type {any} */ (null));
  const [on, setOn] = useState(/** @type {Record<string, boolean[]>} */ ({}));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [gaps, setGaps] = useState(0);
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const load = () => call('bible.preview').then(r => { setP(r); setOn(Object.fromEntries(r.blocks.map((/** @type {any} */ b) => [b.key, b.changes.map((/** @type {any} */ c) => starts(b, c))]))); });
  useEffect(() => { box.current?.focus(); load().catch(e => { notify(e.message, 'error'); onClose(); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const blocks = (p?.blocks || []).filter((/** @type {any} */ b) => b.state !== 'same');
  const count = blocks.filter((/** @type {any} */ b) => on[b.key]?.some(Boolean)).length;
  const tick = (/** @type {string} */ key, /** @type {number} */ n, /** @type {boolean} */ v) => setOn({ ...on, [key]: (on[key] || []).map((x, i) => (i === n ? v : x)) });
  const run = () => {
    setBusy(true);
    call('bible.export', { stamp: p.stamp, take: Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v.flatMap((x, i) => (x ? [i] : []))])) })
      .then(r => { setGaps(r.gaps); setDone(true); refreshNovel(); })
      .catch(e => { notify(e.message, 'error'); return load().catch(() => {}); })
      .finally(() => setBusy(false));
  };
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
      <div className="modal-body bible-export" role="dialog" aria-modal="true" aria-label="Export to Story Bible" tabIndex={-1} ref={box}>
        <header><h2>Export to Story Bible</h2><button className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        {!p ? <p className="muted">Comparing with your Story Bible…</p>
          : done ? <>
            <p role="status">Your Story Bible is up to date with what you ticked. The version before is in its History.</p>
            {gaps > 0 && <p>{gaps === 1 ? 'One thing is' : `${gaps} things are`} still open, such as what a character wants. The Plan page lists them. <button className="link" onClick={() => { setView('plan'); onClose(); }}>Show the list</button></p>}
            <div className="row"><button className="primary" onClick={() => { setOpenFile('Story Bible.md'); setView('write'); onClose(); }}>Open the Story Bible</button><button onClick={onClose}>Close</button></div>
          </> : <>
            <p className="small">Your saved characters, power system and skills go under the numbered headings of {p.exists ? 'your Story Bible' : 'a new Story Bible'}. Lines you wrote yourself stay unless you tick the new one. The AI reads the Story Bible when it plans and writes, so it will know what you export.</p>
            {unsaved && <p className="warn small">{unsaved} has changes you haven’t saved. Only what is saved is exported.</p>}
            {p.problem && <p className="warn small">{p.problem}</p>}
            {p.drafts.length > 0 && <p className="small">Not included, because they are still drafts: {p.drafts.join(', ')}.</p>}
            {p.left.length > 0 && <p className="small">Lines with sexual wording are left out, because Claude reads the Story Bible: {p.left.join(', ')}.</p>}
            <BibleModules onChange={() => load().then(refreshNovel).catch(e => notify(e.message, 'error'))} />
            {p.noHero && <p className="warn small">Inkwright doesn’t know who your hero is, so some questions about people are missing. Write “protagonist” as their role in the Cast or in the Story Bible.</p>}
            {!blocks.length && <p>{p.blocks.length ? 'Your Story Bible already has everything.' : 'There is nothing to export yet. Save a character, start a power system or tick a section above.'}</p>}
            {blocks.map((/** @type {any} */ b) => (
              <fieldset key={b.key} className="bible-block">
                <legend>{b.title} <span className="tag">{STATE[b.state]}</span></legend>
                {b.changes.map((/** @type {any} */ c, /** @type {number} */ n) => (
                  <label key={n} className="setup-change">
                    <input type="checkbox" checked={!!on[b.key]?.[n]} onChange={e => tick(b.key, n, e.target.checked)} />
                    <span className="grow diff">
                      {c.del.map((/** @type {string} */ l, /** @type {number} */ i) => <del key={`d${i}`}>{show(l)}</del>)}
                      {(b.state === 'new' || b.state === 'deleted' ? c.add.slice(1) : c.add).map((/** @type {string} */ l, /** @type {number} */ i) => <ins key={`a${i}`}>{show(l)}</ins>)}
                      {c.clash && b.state === 'changed' && <span className="muted small">You changed this line in the Story Bible. Tick it to use the new one.</span>}
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
            {blocks.length > 0 && <div className="row bible-foot"><button className="primary" disabled={!count || busy} onClick={run}>Export {count === 1 ? 'one part' : `${count} parts`}</button><button onClick={onClose}>Cancel</button></div>}
          </>}
      </div>
    </div>
  );
}
