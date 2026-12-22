import { useEffect, useRef } from 'react';

const paragraphs = t => t.split(/\n\s*\n/).map((x, i) => <p key={i}>{x}</p>);

/**
 * Two texts side by side, judged without knowing where they come from (ADR 012, 068). Keys: A, B, T for a tie.
 * @param {{ pair: { a: { text: string }, b: { text: string } }, index: number, total: number, ask: string, hidden: string, card: string, better?: string, onVote: (pick: 'a' | 'b' | 'tie') => void }} props
 */
export default function PairReader({ pair, index, total, ask, hidden, card, better = 'reads better', onVote }) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEffect(() => {
    const onKey = e => {
      // never judge a pair that is folded away, and one key is one answer when two readers are open
      if (e.defaultPrevented || !box.current?.checkVisibility()) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'b' || k === 't') { e.preventDefault(); onVote(k === 't' ? 'tie' : k); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="bakeoff" ref={box}>
      <p className="small"><b>Pair {index + 1} of {total}.</b> {ask} {hidden} <span className="muted">Keys: A, B, T for a tie.</span></p>
      <p className="muted small">{card}</p>
      <div className="bakeoff-pair">
        <article key={`a${index}`} aria-label="Sample A"><h4>A</h4>{paragraphs(pair.a.text)}</article>
        <article key={`b${index}`} aria-label="Sample B"><h4>B</h4>{paragraphs(pair.b.text)}</article>
      </div>
      <div className="row">
        <button className="primary" onClick={() => onVote('a')}>A {better}</button>
        <button onClick={() => onVote('tie')}>About the same</button>
        <button className="primary" onClick={() => onVote('b')}>B {better}</button>
      </div>
    </div>
  );
}
