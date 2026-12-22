// "Why this example?" (ADR 063): the passages from the author's books the local writer saw for one scene of a draft.
// The draft only remembers which they were; the text is read from the library when this is opened.
import { useState } from 'react';
import { call } from '../api.js';

export default function WriterExamples({ refs, onError }) {
  const [got, setGot] = useState(null);
  const load = () => call('refs.seen', refs).then(setGot).catch(onError);
  const n = refs.length;
  return (
    <details className="writer-examples" onToggle={e => { if (e.currentTarget.open && !got) load(); }}>
      <summary>Why this example? The writer saw {n} {n === 1 ? 'passage' : 'passages'} from your books</summary>
      {got && refs.map((r, i) => {
        const g = got[i];
        return (
          <article key={r.id} aria-label={`Example from ${r.title}`}>
            <div className="row"><b>{r.title}</b><span className="muted small">{r.author} · {r.tokens} tokens · matches: {r.why}</span><span className="grow" />
              {g.text && <button className="small" onClick={() => call('refs.block', r.id, !g.hidden).then(load).catch(onError)}>{g.hidden ? 'Use it again' : 'Never use this passage'}</button>}</div>
            {g.hidden && <p className="small muted" role="status">Hidden: later scenes won’t get it. This draft stays as it is.</p>}
            {g.text ? <div className="ref-prose" tabIndex={0} role="group" aria-label="Text of the example">{g.text}</div>
              : <p className="small muted">This passage is no longer in your reference books, so its text can’t be shown.</p>}
          </article>
        );
      })}
    </details>
  );
}
