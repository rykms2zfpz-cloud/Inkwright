import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { askFor } from '../jump.js';
import Brainstorm from './Brainstorm.jsx';

/**
 * "To fill in your Story Bible" (ADR 077): what the export could not know. Each gap can be answered here, brainstormed
 * with 8 cards, or shown in the file. Shows nothing when there is no gap.
 * @param {{ ctx: any, onCards?: (open: boolean) => void }} props `onCards`: a brainstorm is open here, so another one on the page should step aside
 */
export default function BibleGaps({ ctx, onCards }) {
  const { novel, notify, setOpenFile, setView } = ctx;
  const [gaps, setGaps] = useState(/** @type {any[]} */ ([]));
  const [at, setAt] = useState(/** @type {{ raw: string, line: number, how: 'write' | 'cards', card?: any } | null} */ (null));
  const [value, setValue] = useState('');
  const load = () => call('bible.gaps').then(setGaps).catch(() => setGaps([]));
  useEffect(() => { load(); }, [novel.root]);
  const cardsOpen = at?.how === 'cards';
  useEffect(() => { onCards?.(cardsOpen); }, [cardsOpen]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fill = (/** @type {any} */ g, /** @type {string} */ v, again = false) => call('bible.fill', g, v, again).then(r => { setGaps(r); setAt(again ? { raw: g.raw, line: g.line + 1, how: 'write' } : null); setValue(''); notify('Written into your Story Bible.'); })
    .catch(e => { notify(e.message, 'error'); setValue(v); if (e.code === 'BIBLE_STALE') { setAt(null); load(); } });
  const open = (/** @type {any} */ g) => { askFor('Story Bible.md', g.raw, gaps.filter(x => x.raw === g.raw).indexOf(g)); setOpenFile('Story Bible.md'); setView('write'); };
  const cards = (/** @type {any} */ g) => call('bible.gapCard', g).then(card => setAt({ raw: g.raw, line: g.line, how: 'cards', card })).catch(e => notify(e.message, 'error'));
  if (!gaps.length) return null;
  return (
    <details className="card inset bible-gaps" open>
      <summary><b>To fill in your Story Bible ({gaps.length})</b></summary>
      <p className="small muted">Your characters and your power system can’t answer these. What you don’t need, delete in the Story Bible.</p>
      <ul>{gaps.map(g => {
        const on = at?.line === g.line && at.raw === g.raw ? at : null, name = [g.title, g.label].filter(Boolean).join(': ');
        return (
          <li key={`${g.line} ${g.raw}`}>
            <div className="row wrap">
              <span className="grow"><b>{g.title}</b>{g.label ? ` · ${g.label}` : ''}{g.secret && <span className="tag">secret: not told to the writer</span>}{g.text ? <span className="muted small"> {g.text}</span> : null}</span>
              <button className="link small" aria-label={`Write it: ${name}`} aria-expanded={on?.how === 'write'} onClick={() => { setValue(''); setAt(on?.how === 'write' ? null : { raw: g.raw, line: g.line, how: 'write' }); }}>Write it</button>
              <button className="link small" aria-label={`Brainstorm: ${name}`} aria-expanded={on?.how === 'cards'} onClick={() => (on?.how === 'cards' ? setAt(null) : cards(g))}>Brainstorm</button>
              <button className="link small" aria-label={`Show in the Story Bible: ${name}`} onClick={() => open(g)}>Show</button>
            </div>
            {on?.how === 'write' && <div>
              <textarea rows={3} autoFocus aria-label={`Your answer: ${name}`} value={value} onChange={e => setValue(e.target.value)} />
              <div className="row"><button className="primary small" disabled={!value.trim()} onClick={() => fill(g, value)}>Put it in the Story Bible</button>{g.more && <button className="small" disabled={!value.trim()} onClick={() => fill(g, value, true)}>Put it in and write another</button>}<button className="small" onClick={() => setAt(null)}>Cancel</button></div>
            </div>}
            {on?.how === 'cards' && <Brainstorm ctx={ctx} card={on.card} onActive={() => {}} onApply={v => fill(g, v)} />}
          </li>
        );
      })}</ul>
    </details>
  );
}
