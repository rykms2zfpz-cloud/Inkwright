import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import PairReader from './PairReader.jsx';

const INFO = {
  words: 'KoboldCpp writes each scene twice, once with each word choice. Making 20 pairs takes roughly 10 minutes, depending on your model.',
  notes: 'Each planning question gets four ideas with scene notes from your books and four without. Questions that no note fits are left out.',
  rare: 'Shows which passages from your books the writer would get for a scene. No AI is needed, so it is ready at once. The passages stay on this PC and are not kept after your last answer.',
};
/** What the score means, in plain words. @param {any} r */
function meaning(r) {
  if (r.verdict === 'few') return 'Too few answers to say anything yet.';
  if (r.verdict === 'clear') return `${r.ahead} is ahead. A score like this would be rare by luck (about ${Math.max(1, Math.round(r.chance * 100))} in 100).`;
  if (r.verdict === 'leaning') return `${r.ahead} is a little ahead, but this can still be luck (about ${Math.round(r.chance * 100)} in 100). Another round would help.`;
  return 'No difference shown.';
}

/** Blind comparison of settings (ADR 068). @param {{ ctx: any }} props */
export default function Compare({ ctx }) {
  const { job, notify, settings } = ctx;
  const [state, setState] = useState(/** @type {any} */ (undefined));
  const [topic, setTopic] = useState('words');
  const [pairs, setPairs] = useState(20);
  const [claude, setClaude] = useState(false);
  const voting = useRef(false);
  const mine = job?.kind === 'compare';
  const running = mine && job.status === 'running';

  useEffect(() => {
    if (running) return;
    if (mine && job.status === 'error') notify(job.error, 'error');
    call('compare.current').then(setState).catch(e => { setState({ open: null, results: [], topics: [] }); notify(e.message, 'error'); });
  }, [running, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (running) return <p className="muted small"><span className="spinner" /> {job.stage || 'Getting ready'}</p>;
  if (!state) return <p className="muted small">Loading…</p>;

  const r = state.open;
  const idx = r ? r.pairs.findIndex(p => !p.winner) : -1;
  if (r && idx >= 0) {
    const vote = async pick => {
      if (voting.current) return;   // a fast second key press must not judge the next pair unread
      voting.current = true;
      try { setState(await call('compare.vote', r.id, idx, pick)); } catch (e) { notify(e.message, 'error'); } finally { voting.current = false; }
    };
    const drop = () => { if (window.confirm('Throw this comparison away? Its answers are lost and do not count.')) call('compare.drop', r.id).then(setState).catch(e => notify(e.message, 'error')); };
    return <>
      <PairReader pair={r.pairs[idx]} index={idx} total={r.pairs.length} ask={r.ask} hidden="The setting names show at the end." card={r.pairs[idx].card} better={r.topic === 'words' ? 'reads better' : 'is better'} onVote={vote} />
      <p className="muted small">You can stop and go on another day. <button className="link" onClick={drop}>Throw this comparison away</button></p>
    </>;
  }

  const start = () => call('compare.start', { topic, pairs, claude: topic === 'notes' && claude }).catch(e => notify(e.message, 'error'));
  return (
    <div className="bakeoff">
      {state.results.map(x => <div key={`${x.topic}${x.by}`} className="bakeoff-result">
        <h4>{x.title}</h4>
        <p className="small">{x.by && <span className="muted">Written by {x.by}. </span>}{x.sides.map(s => `${s.label}: ${s.wins}`).join(' · ')} · About the same: {x.ties}{x.identical > 0 && ` · Same text on both sides: ${x.identical}`}{x.skipped > 0 && ` · Left out: ${x.skipped}`}</p>
        <p className="small"><b>{meaning(x)}</b></p>
      </div>)}
      <p className="small">Does a setting really make the text better? Read pairs without knowing which setting made which, and find out.</p>
      <label className="row">Compare
        <select value={topic} onChange={e => setTopic(e.target.value)}>{state.topics.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
      </label>
      <label className="row">Pairs to read
        <select value={pairs} onChange={e => setPairs(Number(e.target.value))}>{[10, 20, 30].filter(n => topic !== 'rare' || n <= 20).map(n => <option key={n} value={n}>{n}</option>)}</select>
      </label>
      {topic === 'notes' && settings.backend !== 'ollama' && <label className="check small"><input type="checkbox" checked={claude} onChange={e => setClaude(e.target.checked)} /> Let Claude write the ideas (two calls per pair from your plan)</label>}
      <p className="muted small">{INFO[topic]}</p>
      <button disabled={job?.status === 'running'} onClick={start}>Start the comparison</button>
    </div>
  );
}
