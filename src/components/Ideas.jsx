import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { useJobDone } from '../useJobDone.js';

/**
 * Story ideas for a place (ADR 085): eight patterns that can happen there, worded for it by an AI if the author likes, and
 * the ones the author keeps.
 * @param {{ node: any, ctx: any, change: (p: any) => void, save: () => Promise<void> }} props
 */
export default function Ideas({ node, ctx, change, save }) {
  const { ai, settings, job, notify } = ctx;
  const [by, setBy] = useState(ai?.claude?.loggedIn ? 'claude' : (settings.ollamaModel || ''));
  const [round, setRound] = useState(0);
  const [cards, setCards] = useState(/** @type {any[] | null} */ (null));
  const [mine, setMine] = useState(/** @type {string | null} */ (null));
  const own = mine && job?.id === mine ? job : null, running = own?.status === 'running';
  useEffect(() => { let here = true; save().then(() => call('world.ideas', node.id, round)).then(c => { if (here) setCards(c); }).catch(e => notify(e.message, 'error')); return () => { here = false; }; }, [node.id, round]);   // eslint-disable-line react-hooks/exhaustive-deps
  useJobDone(job, 'ideas', done => { if (done.status === 'done' && done.result?.place === node.id) setCards(done.result.cards); if (done.status === 'error') notify(done.error, 'error'); }, { mine });
  const kept = node.hooks || [], fresh = running && own.early?.place === node.id ? own.early.cards : cards, open = (fresh || []).filter(c => !kept.some((/** @type {any} */ k) => k.hook === c.hook));
  const keep = (/** @type {any} */ c) => change({ hooks: [...kept, { hook: c.hook, title: c.title, text: c.text, growth: c.growth, risk: c.risk }] });
  const set = (/** @type {number} */ i, /** @type {any} */ p) => change({ hooks: kept.map((/** @type {any} */ k, /** @type {number} */ j) => (j === i ? { ...k, ...p } : k)) });
  const toMap = (/** @type {number} */ i) => call('world.ideaToRoadmap', kept[i]).then(() => { set(i, { roadmap: true }); notify('It is on your roadmap now, as an open thread.'); }).catch(e => notify(e.message, 'error'));
  return (
    <div className="ideas">
      {kept.length > 0 && <section aria-label="Kept ideas"><h3>Kept for {node.name}</h3>
        {kept.map((/** @type {any} */ k, /** @type {number} */ i) => <div key={k.hook} className="card inset cast-form">
          <label>Idea<input value={k.title} onChange={e => set(i, { title: e.target.value })} /></label>
          <label>What happens<textarea rows={3} value={k.text} onChange={e => set(i, { text: e.target.value })} /></label>
          <div className="row small">{k.roadmap ? <span className="muted">On the roadmap.</span> : <button className="small" onClick={() => toMap(i)}>Put it on the roadmap</button>}<span className="grow" /><button className="link small" aria-label={`Drop ${k.title}`} onClick={() => change({ hooks: kept.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i) })}>Drop</button></div>
        </div>)}</section>}
      <h3>What could happen here</h3>
      <p className="muted small">Openings for your main character that fit this place, its laws, its states and your power system. Keep the ones you like; the rest is never saved.</p>
      <div className="row wrap">
        <button onClick={() => setRound(round + 1)} disabled={running}>Other ideas</button>
        <label className="row small">Who words them for {node.name}
          <select value={by} onChange={e => setBy(e.target.value)}>
            {!by && <option value="">Pick one…</option>}
            <option value="claude" disabled={!ai?.claude?.loggedIn}>Claude{ai?.claude?.loggedIn ? '' : ' (sign in first)'}</option>
            {(ai?.ollama?.models || []).map((/** @type {string} */ m) => <option key={m} value={m}>{m} (on this PC)</option>)}
          </select></label>
        {running ? <button onClick={() => call('job.cancel')}>Stop</button> : <button disabled={!by || job?.status === 'running' || !open.length} onClick={() => save().then(() => call('world.wordIdeas', { id: node.id, round, by })).then(j => setMine(j.id)).catch(e => notify(e.message, 'error'))}>Make them fit</button>}
        {running && <span className="muted small" role="status"><span className="spinner" /> {own.stage}</span>}
      </div>
      {!fresh ? <p className="muted">Looking around…</p> : <ul className="skill-cards">{open.map(c => <li key={c.hook} className="setup-card" aria-label={c.title}>
        <b>{c.title}</b><span className="small">{c.text}</span><span className="small"><b>Gains:</b> {c.growth}</span><span className="small"><b>Risk:</b> {c.risk}</span>
        {c.missing.length > 0 && <span className="muted small">Needs: {c.missing.join(', ')}</span>}
        <button className="small" onClick={() => keep(c)}>Keep</button></li>)}</ul>}
    </div>
  );
}
