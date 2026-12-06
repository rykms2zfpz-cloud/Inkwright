import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * Image bake-off (HANDOFF Part 5.3; ADR 027): the same picture from 2–4 installed image models, judged as blind A/B
 * pairs. Model names show only when every pair is decided, with the local Elo, seconds per picture and the license.
 * The winner can go first for its style.
 */
export default function ImageBakeOff({ ctx, style, styleName, canStart, onPick }) {
  const { job, notify, settings, saveSettings } = ctx;
  const [r, setR] = useState(undefined);
  const [subjects, setSubjects] = useState([]);
  const [choices, setChoices] = useState(null);
  const [picked, setPicked] = useState([]);
  const [subjectId, setSubjectId] = useState('warrior');
  const [custom, setCustom] = useState('');
  const [pics, setPics] = useState({});
  const running = job?.kind === 'imagebake' && job.status === 'running';
  const busy = job?.status === 'running';

  useEffect(() => { call('imagebake.current').then(setR).catch(() => setR(null)); call('imagebake.subjects').then(setSubjects).catch(() => {}); }, []);
  useEffect(() => {
    if (!canStart) return;
    call('imagebake.choices', style).then(c => { setChoices(c); setPicked((c || []).slice(0, 2).map(m => m.id)); }).catch(() => setChoices(null));
  }, [style, canStart]);
  useEffect(() => {
    if (job?.kind !== 'imagebake' || job.status === 'running') return;
    if (job.status === 'error') notify(job.error, 'error');
    else if (job.result) setR(job.result);
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const idx = r?.pairs ? r.pairs.findIndex(p => !p.winner) : -1;
  const pair = r && !r.done && idx >= 0 ? r.pairs[idx] : null;
  useEffect(() => {
    if (!pair) return;
    // keyed by run and picture: every run numbers its pictures e1, e2, …
    for (const e of [pair.a, pair.b]) if (!pics[`${r.id}/${e}`]) call('imagebake.image', r.id, e).then(src => setPics(p => ({ ...p, [`${r.id}/${e}`]: src }))).catch(err => notify(err.message, 'error'));
  }, [r?.id, idx]);   // eslint-disable-line react-hooks/exhaustive-deps
  const vote = pick => call('imagebake.vote', r.id, idx, pick).then(setR).catch(e => notify(e.message, 'error'));
  useEffect(() => {
    if (!pair) return;
    const onKey = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'b' || k === 't') { e.preventDefault(); vote(k === 't' ? 'tie' : k); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (r === undefined) return <p className="muted small">Loading…</p>;
  if (running) return <p className="muted small"><span className="spinner" /> {job.stage}</p>;

  if (pair) {
    return (
      <div className="bakeoff">
        <p className="small"><b>Pair {idx + 1} of {r.pairs.length}.</b> Which picture is better? The model names stay hidden until you are done. <span className="muted">Keys: A, B, T for a tie.</span></p>
        <p className="muted small">Picture: {r.subject}</p>
        <div className="bakeoff-pair image-pair">
          {['a', 'b'].map(side => (
            <figure key={side} aria-label={`Picture ${side.toUpperCase()}`}>
              <h4>{side.toUpperCase()}</h4>
              {pics[`${r.id}/${pair[side]}`] ? <img src={pics[`${r.id}/${pair[side]}`]} alt={`Picture ${side.toUpperCase()}`} /> : <div className="art-placeholder" />}
            </figure>
          ))}
        </div>
        <div className="row">
          <button className="primary" onClick={() => vote('a')}>A is better</button>
          <button onClick={() => vote('tie')}>About the same</button>
          <button className="primary" onClick={() => vote('b')}>B is better</button>
        </div>
      </div>
    );
  }

  const s = r?.standings;
  const shown = canStart ? choices : null;
  const preferred = settings.imageModels?.[r?.style];
  const toggle = m => setPicked(p => p.includes(m) ? p.filter(x => x !== m) : p.length < 4 ? [...p, m] : p);
  const start = () => call('imagebake.start', { style, models: picked, samples: 2, ...(subjectId === 'custom' ? { subject: custom } : { subjectId }) }).catch(e => notify(e.message, 'error'));
  const use = async (id, title) => {
    try { await saveSettings({ imageModels: { ...(settings.imageModels || {}), [r.style]: id } }); notify(`${title} now goes first for this style.`, 'ok'); onPick?.(); } catch (e) { notify(e.message, 'error'); }
  };
  return (
    <div className="bakeoff">
      {s && <div className="bakeoff-result">
        <h4>Last bake-off</h4>
        <table className="small"><thead><tr><th>Model</th><th>Wins</th><th title="Local rating over all your image bake-offs">Elo</th><th>Seconds per picture</th><th>License</th></tr></thead>
          <tbody>{s.rows.map(x => <tr key={x.model}><td>{x.title}{preferred === x.model && <span className="tag">goes first</span>}</td><td>{x.wins}</td><td>{x.elo}</td><td>{x.seconds}</td><td>{x.license === 'check' ? 'check before publishing' : x.license}</td></tr>)}</tbody></table>
        {s.winner ? (preferred !== s.winner && <button className="primary" onClick={() => use(s.winner, s.rows[0].title)}>Use {s.rows[0].title} first for this style</button>)
          : <p className="muted small">No clear winner: try another picture.</p>}
      </div>}
      {!canStart ? <p className="muted small">Start ComfyUI above to compare your image models.</p>
        : !shown ? <p className="muted small">Looking for models…</p>
          : shown.length < 2 ? <p className="muted small">{styleName} needs at least two installed models to compare. The list of models for this style shows what you can add.</p> : <>
            <p className="small">Pick 2–4 models. Each paints the same picture twice with the same seeds; you compare them in pairs without knowing which is which.</p>
            <div className="row wrap">{shown.map(m => <label key={m.id} className="check small"><input type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} /> {m.title}</label>)}</div>
            <label className="row">Picture
              <select value={subjectId} onChange={e => setSubjectId(e.target.value)} aria-label="Bake-off picture">
                {subjects.map(x => <option key={x.id} value={x.id}>{x.title}: {x.text.length > 70 ? `${x.text.slice(0, 70)}…` : x.text}</option>)}
                <option value="custom">My own description…</option>
              </select>
            </label>
            {subjectId === 'custom' && <textarea rows={2} aria-label="Your picture description" placeholder="What the picture shows. No names; adults only." value={custom} onChange={e => setCustom(e.target.value)} />}
            <button disabled={busy || picked.length < 2 || (subjectId === 'custom' && !custom.trim())} onClick={start}>Start the image bake-off</button>
            <p className="muted small">Paints {picked.length * 2} pictures, one model after the other; that takes a few minutes. The test pictures stay in Inkwright’s own folder, not in your novel.</p>
          </>}
    </div>
  );
}
