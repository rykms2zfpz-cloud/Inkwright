// Voice Lab side-by-side review (ADR 060, C6): for each scene kept aside, the book's own scene on the left and the
// trained voice's scene on the right (the writer without the voice can be shown instead); the author marks each pair
// and accepts or rejects the voice as a whole.
import { useEffect, useState } from 'react';
import { call } from '../api.js';

export default function VoiceReview({ runId, typeName, notify, onClose }) {
  const [d, setD] = useState(null);
  const [other, setOther] = useState('voice');
  useEffect(() => { call('voiceLab.evaluation', runId).then(setD).catch(e => notify(e.message, 'error')); }, [runId]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const ev = d.evaluation;
  if (!ev) return <p className="muted small">Test the voice first.</p>;
  const byId = new Map(ev.voice.scenes.map(s => [s.id, s]));
  const baseById = new Map((d.baseline?.scenes || []).map(s => [s.id, s]));
  const mark = (id, m) => call('voiceLab.review', runId, { id, mark: d.review.marks[id] === m ? null : m }).then(review => setD({ ...d, review })).catch(e => notify(e.message, 'error'));
  const decide = accepted => call('voiceLab.review', runId, { accepted }).then(review => setD({ ...d, review })).catch(e => notify(e.message, 'error'));
  const kinds = [...new Set(d.rows.map(r => r.type))];
  const marks = Object.values(d.review.marks);
  return (
    <div className="vl-review" aria-label="Side-by-side review">
      <div className="row">
        <h3>Side by side</h3><span className="grow" />
        <label className="check"><input type="radio" checked={other === 'voice'} onChange={() => setOther('voice')} /> With the voice</label>
        <label className="check"><input type="radio" checked={other === 'base'} onChange={() => setOther('base')} disabled={!d.baseline} /> Without the voice</label>
        <button onClick={onClose}>Close</button>
      </div>
      {kinds.map(k => (
        <section key={k} aria-label={typeName(k)}>
          <h4>{typeName(k)}</h4>
          {d.rows.filter(r => r.type === k).map(r => {
            const s = (other === 'voice' ? byId : baseById).get(r.id);
            return (
              <div key={r.id} className="vl-pair">
                <details className="small"><summary>The scene plan both were written from</summary><pre>{r.card}</pre></details>
                <div className="vl-cols">
                  <div><b className="small">The book</b><div className="vl-prose">{r.original}</div></div>
                  <div><b className="small">{other === 'voice' ? 'Your writer with the voice' : 'Your writer without the voice'}</b><div className="vl-prose">{s?.text || '–'}</div>
                    {s?.overlap?.fail && <p className="warn small">Copies the book word for word: “{s.overlap.example}…”</p>}</div>
                </div>
                {other === 'voice' && <div className="row small">
                  <button aria-pressed={d.review.marks[r.id] === 'good'} onClick={() => mark(r.id, 'good')}>Good</button>
                  <button aria-pressed={d.review.marks[r.id] === 'not-yet'} onClick={() => mark(r.id, 'not-yet')}>Not yet</button>
                </div>}
              </div>
            );
          })}
        </section>
      ))}
      <div className="row">
        <span className="small muted">{marks.filter(m => m === 'good').length} good, {marks.filter(m => m === 'not-yet').length} not yet, of {d.rows.length}.</span>
        <span className="grow" />
        {d.review.accepted === true && <b className="small">You accepted this voice.</b>}
        {d.review.accepted === false && <b className="small">You rejected this voice.</b>}
        <button className="primary" onClick={() => decide(true)}>Accept this voice</button>
        <button onClick={() => decide(false)}>Reject</button>
      </div>
    </div>
  );
}
