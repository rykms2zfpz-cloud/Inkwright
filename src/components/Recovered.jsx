import { useState } from 'react';

/** The paragraphs of the recovered text that the page doesn't have; all of it when only something was deleted. */
export function newParagraphs(recovered, current) {
  const split = t => String(t).split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const have = new Set(split(current));
  const fresh = split(recovered).filter(p => !have.has(p));
  return fresh.length ? fresh : split(recovered);
}

/** Text that was typed but not saved when Inkwright stopped (ADR 064). Nothing is written until the author picks. */
export default function Recovered({ offer, current, onRestore, onDelete }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="md-kept recovered" role="status">
      <div className="grow">
        <p className="small"><b>Inkwright found text that was not saved in this page.</b> You typed it on {new Date(offer.at).toLocaleString()}, just before Inkwright stopped or a save failed.</p>
        {shown && <div className="recovered-text">{newParagraphs(offer.text, current).map((p, i) => <p key={i}>{p}</p>)}</div>}
      </div>
      <button className="small" aria-expanded={shown} onClick={() => setShown(v => !v)}>{shown ? 'Hide it' : 'Show it'}</button>
      <button className="small primary" onClick={onRestore}>Put it back</button>
      <button className="small" onClick={onDelete}>Delete it</button>
    </div>
  );
}
