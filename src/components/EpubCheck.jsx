import { ChapterDoor } from './Door.jsx';
import LongList from './LongList.jsx';

const some = (/** @type {number} */ n, /** @type {string} */ what) => `${n} ${what}${n === 1 ? '' : 's'}`;

/**
 * What our own check found in the e-book that was just saved (ADR 157). A finding in a chapter opens it.
 * @param {{ check: { file: string, found: { severity: 'mistake' | 'hint', text: string, where: string, chapter?: string }[] } }} props
 */
export default function EpubCheck({ check }) {
  const { found } = check, bad = found.filter(f => f.severity === 'mistake'), hints = found.filter(f => f.severity !== 'mistake'), name = check.file.split(/[\\/]/).pop();
  return (
    <section className="epub-check" aria-label="Check of the e-book" role="status">
      <b>{bad.length ? some(bad.length, 'mistake') : 'No mistakes found'}{hints.length ? `, ${some(hints.length, 'hint')}` : ''}</b> <span className="muted small">in {name}</span>
      {found.length > 0 && <ul><LongList items={[...bad, ...hints]} first={20}>{(f, i) => (
        <li key={i}><span className={`tag ${f.severity}`}>{f.severity}</span> {f.where && <><ChapterDoor path={f.chapter}>{f.where}</ChapterDoor>: </>}{f.text}</li>
      )}</LongList></ul>}
    </section>
  );
}
