import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { flushAll } from '../flush.js';
import { changesOf, withChanges } from '../diff.js';
import ChangeList, { taken } from './ChangeList.jsx';

/** What the author left out so far, by revision and text: closing the window forgets nothing until Inkwright is closed. @type {Map<string, Set<number>>} */
const choices = new Map();
const NONE = /** @type {Set<number>} */ (new Set());

/**
 * The revision of a chapter, one change at a time (ADR 168). Nothing is in the chapter before "Accept".
 * @param {{ ctx: any, rel: string, title: string, onClose: () => void }} props
 */
export default function ChapterRevision({ ctx, rel, title, onClose }) {
  const { notify } = ctx;
  const [r, setR] = useState(/** @type {any} */ (null));
  const [left, setLeft] = useState(NONE);
  const [busy, setBusy] = useState(false);   // the age check can ask the local model, which takes a few seconds
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  // the changes are shown against what the author typed last
  const load = () => flushAll().then(() => call('revise.get', rel)).then(s => { if (!s) { onClose(); return; } setLeft(choices.get(s.id + s.base) || NONE); setR(s); });
  useEffect(() => { load().catch(e => { notify(e.message, 'error'); onClose(); }); }, [rel]);   // eslint-disable-line react-hooks/exhaustive-deps
  // blank lines alone are no change to decide about: they stay as they are
  const list = useMemo(() => (r ? changesOf(r.now, r.after).map(s => (s.change && s.before.trim() === s.after.trim() ? { change: false, before: s.before, after: s.before } : s)) : []), [r]);
  const all = useMemo(() => list.flatMap((s, i) => (s.change ? [i] : [])), [list]);
  useEffect(() => { if (r && !all.length) box.current?.focus(); }, [r, all.length]);
  if (!r) return null;

  const pick = (/** @type {Set<number>} */ s) => { choices.set(r.id + r.base, s); setLeft(s); };
  const decide = async (/** @type {boolean} */ take) => {
    setBusy(true);
    try {
      await call('revise.decide', rel, { id: r.id, take, ...(take ? { base: r.base, text: withChanges(list, left) } : {}) });
      choices.delete(r.id + r.base);
      await ctx.refreshNovel();
      if (take) notify(`${some || (all.length === 1 ? 'The change' : `All ${all.length} changes`)} went into “${title}”. The text before is in History.`, 'ok');
      onClose();
    } catch (e) {
      notify(/** @type {Error} */ (e).message, 'error');
      await load().catch(() => onClose());
    } finally { setBusy(false); }
  };
  const drop = () => { if (!all.length || window.confirm('Throw this revision away? Your chapter stays as it is.')) decide(false); };
  const some = taken(list, left), none = left.size >= all.length;
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="modal-body wide chapter-revision" role="dialog" aria-modal="true" aria-label={`Revision of ${title}`} tabIndex={-1} ref={box}>
        <header>
          <h2>Revision of “{title}”</h2>
          <span className="muted small">{r.by} · {all.length} change{all.length === 1 ? '' : 's'}</span>
          <button className="icon" title="Close (the revision keeps waiting)" onClick={onClose}>×</button>
        </header>
        {all.length > 0 ? <>
          <p className="muted small">Your chapter has not changed yet. Every marked change goes in unless you leave it out: click it, or use the keys. <kbd>J</kbd> next, <kbd>K</kbd> the one before, <kbd>A</kbd> yes, <kbd>R</kbd> no.</p>
          {r.yours > 0 && <p className="small">You changed {r.yours === 1 ? 'one place' : `${r.yours} places`} yourself since the revision began. Your words stay there.</p>}
          <div className="diff prose revision-text"><ChangeList list={list} left={left} onLeft={pick} old fold focus disabled={busy} /></div>
        </> : <p>Nothing is left to change: your chapter already says all of this, or you changed those places yourself.</p>}
        <div className="row">
          {all.length > 1 && <><button disabled={busy || !left.size} onClick={() => pick(NONE)}>Yes to all</button><button disabled={busy || none} onClick={() => pick(new Set(all))}>No to all</button></>}
          <span className="grow" />
          <button className={all.length ? 'danger' : 'primary'} disabled={busy} onClick={drop}>{all.length ? 'Throw away' : 'Done'}</button>
          {all.length > 0 && <button className="primary" disabled={busy || none} title={none ? 'No change is taken. Take one, or throw the revision away.' : undefined} onClick={() => decide(true)}>{busy ? 'Checking…' : some ? `Accept ${some}` : all.length === 1 ? 'Accept the change' : `Accept all ${all.length} changes`}</button>}
        </div>
      </div>
    </div>
  );
}
