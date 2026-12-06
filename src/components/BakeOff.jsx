import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * Voice bake-off (HANDOFF 2.2b, Part 4 P2 #14; ADR 012): the same scene card on 2–4 installed models, read as blind
 * A/B pairs. Model names show only after every pair is decided, next to the local Elo and the prose-check numbers.
 * @param {{ ctx: any }} props
 */
export default function BakeOff({ ctx }) {
  const { ai, job, notify, saveSettings, settings } = ctx;
  const installed = (ai?.ollama?.details || ai?.ollama?.models || []).filter(m => m.local !== false).map(m => m.name || m);
  const [r, setR] = useState(undefined);
  const [cards, setCards] = useState([]);
  const [cardId, setCardId] = useState('lamp-quiet');
  const [custom, setCustom] = useState('');
  const [picked, setPicked] = useState(() => installed.slice(0, 2));
  const running = job?.kind === 'bakeoff' && job.status === 'running';
  const busy = job?.status === 'running';

  useEffect(() => { call('bakeoff.current').then(setR).catch(() => setR(null)); call('bakeoff.cards').then(setCards).catch(() => {}); }, []);
  useEffect(() => {
    if (job?.kind !== 'bakeoff' || job.status === 'running') return;
    if (job.status === 'error') notify(job.error, 'error');
    else if (job.result) setR({ ...job.result, standings: null });
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const idx = r?.pairs ? r.pairs.findIndex(p => !p.winner) : -1;
  const vote = pick => call('bakeoff.vote', r.id, idx, pick).then(setR).catch(e => notify(e.message, 'error'));
  useEffect(() => {
    if (!r || r.done || idx < 0) return;
    const onKey = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'b' || k === 't') { e.preventDefault(); vote(k === 't' ? 'tie' : k); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (r === undefined) return <p className="muted small">Loading…</p>;
  if (running) return <p className="muted small" data-tour="bakeoff-run"><span className="spinner" /> {job.stage}</p>;

  if (r && !r.done && idx >= 0) {
    const p = r.pairs[idx];
    return (
      <div className="bakeoff">
        <p className="small"><b>Pair {idx + 1} of {r.pairs.length}.</b> Which one reads better? The model names stay hidden until you are done. <span className="muted">Keys: A, B, T for a tie.</span></p>
        <p className="muted small">Scene: {r.card.card}</p>
        <div className="bakeoff-pair">
          <article aria-label="Sample A"><h4>A</h4>{p.a.text.split(/\n\s*\n/).map((t, i) => <p key={i}>{t}</p>)}</article>
          <article aria-label="Sample B"><h4>B</h4>{p.b.text.split(/\n\s*\n/).map((t, i) => <p key={i}>{t}</p>)}</article>
        </div>
        <div className="row">
          <button className="primary" onClick={() => vote('a')}>A reads better</button>
          <button onClick={() => vote('tie')}>About the same</button>
          <button className="primary" onClick={() => vote('b')}>B reads better</button>
        </div>
      </div>
    );
  }

  const toggle = m => setPicked(p => p.includes(m) ? p.filter(x => x !== m) : p.length < 4 ? [...p, m] : p);
  const start = () => call('bakeoff.start', { ...(cardId === 'custom' ? { card: custom } : { cardId }), models: picked, samples: 2 }).catch(e => notify(e.message, 'error'));
  const s = r?.standings;
  return (
    <div className="bakeoff">
      {s && <div className="bakeoff-result">
        <h4>Last bake-off</h4>
        <table className="small"><thead><tr><th>Model</th><th>Wins</th><th title="Local rating over all your bake-offs">Elo</th><th title="Prose check: under 8 is fine">Slop</th><th title="Repeated 4-word sequences: over 0.08 reads as looping">Repeats</th></tr></thead>
          <tbody>{s.rows.map(x => <tr key={x.model}><td>{x.model}{settings.ollamaModel === x.model && <span className="tag">writer</span>}</td><td>{x.wins}</td><td>{x.elo}</td><td>{x.slopScore}</td><td>{x.rep4}</td></tr>)}</tbody></table>
        {s.winner ? (settings.ollamaModel !== s.winner && <button className="primary" onClick={async () => { try { await saveSettings(await call('bakeoff.patch', s.winner)); notify(`${s.winner} is now your writer.`, 'ok'); } catch (e) { notify(e.message, 'error'); } }}>Use {s.winner} as the writer</button>)
          : <p className="muted small">No clear winner: read another scene.</p>}
      </div>}
      {installed.length < 2 ? <p className="muted small">Download at least two models to compare them.</p> : <>
        <p className="small">Pick 2–4 models. Each writes the same scene twice with the same seeds; you read them in pairs without knowing which is which.</p>
        <div className="row wrap">{installed.map(m => <label key={m} className="check small"><input type="checkbox" checked={picked.includes(m)} onChange={() => toggle(m)} /> {m}</label>)}</div>
        <label className="row">Scene
          <select value={cardId} onChange={e => setCardId(e.target.value)}>
            {cards.map(c => <option key={c.id} value={c.id}>{c.mood}: {c.card.length > 70 ? `${c.card.slice(0, 70)}…` : c.card}</option>)}
            <option value="custom">My own scene card…</option>
          </select>
        </label>
        {cardId === 'custom' && <textarea rows={2} placeholder="One or two sentences: who, where, what happens." value={custom} onChange={e => setCustom(e.target.value)} />}
        <button disabled={busy || picked.length < 2 || (cardId === 'custom' && !custom.trim())} onClick={start}>Start the bake-off</button>
        <p className="muted small">This loads each model in turn and takes a few minutes. Nothing leaves this PC.</p>
      </>}
    </div>
  );
}
