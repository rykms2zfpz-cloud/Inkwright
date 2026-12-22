import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { timeline } from '../skillTree.js';

/**
 * When this character has which skill, against the arcs of the story outline.
 * @param {{ mine: any[], nameOf: (id: string) => string, labels: Record<string, string>, chapters: number }} props
 */
export default function SkillTimeline({ mine, nameOf, labels, chapters }) {
  const [arcs, setArcs] = useState(/** @type {any[]} */ ([]));
  useEffect(() => { call('outline.state').then(s => setArcs(s.outline?.arcs || [])).catch(() => {}); }, []);   // no outline: the bars alone
  if (!mine.length) return <p className="muted">Give this character a skill first.</p>;
  const t = timeline(mine, nameOf, arcs, chapters);
  const words = (/** @type {any} */ r) => `${labels[r.status]}, ${r.undated ? 'no chapter yet' : r.open ? `from chapter ${r.from}` : r.from === r.to ? `chapter ${r.from}` : `chapters ${r.from} to ${r.to}`}`;
  return (
    <div className="skill-timeline">
      <p className="muted small">Chapters 1 to {t.end}. The shaded part is written.{!arcs.length && ' With arcs in your story outline, they show here too.'}</p>
      {t.arcs.length > 0 && <div className="strip arcs" aria-hidden="true"><span /><div>{t.arcs.map((a, i) => <span key={i} title={a.title} style={{ left: `${a.left}%`, width: `${a.width}%` }}>{a.title}</span>)}</div></div>}
      <ul>{t.rows.map(r => <li key={r.id} className="strip"><span className="small">{r.name}<span className="muted"> {words(r)}</span></span>
        <div aria-hidden="true"><i style={{ width: `${t.written}%` }} />{!r.undated && <b className={`s-${r.status}`} style={{ left: `${r.left}%`, width: `${r.width}%` }} />}</div></li>)}</ul>
      {t.arcs.length > 0 && <section aria-label="Growth by arc"><h4>What each arc brings</h4>
        <ul>{t.arcs.map((a, i) => <li key={i} className="small"><b>{a.title}</b> <span className="muted">(chapters {a.from} to {a.to})</span>: {a.gains.length ? a.gains.join(', ') : 'nothing new'}</li>)}</ul></section>}
    </div>
  );
}
