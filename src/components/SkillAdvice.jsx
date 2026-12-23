import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * "Suggest skills" (ADR 075): Inkwright works out which skills are possible, the AI picks up to eight and says why, when
 * and at what risk. Planning one puts it on the sheet being edited; nothing else changes.
 * @param {{ sheet: any, ctx: any, ready: boolean, onPlan: (id: string, chapter: number) => void, onClose: () => void }} props
 */
export default function SkillAdvice({ sheet, ctx, ready, onPlan, onClose }) {
  const { ai, settings, job, notify } = ctx;
  const [by, setBy] = useState(ai?.claude?.loggedIn ? 'claude' : (settings.ollamaModel || ''));
  const [mine, setMine] = useState(/** @type {string | null} */ (null));
  const own = mine && job?.id === mine ? job : null;
  const running = own?.status === 'running', result = own?.status === 'done' ? own.result : null;
  const on = new Set((sheet.skills || []).map((/** @type {any} */ s) => s.skill));
  useEffect(() => { if (own?.status === 'error') notify(own.error, 'error'); }, [own?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ask = () => call('skills.suggest', { sheet, by }).then(j => setMine(j.id)).catch(e => notify(e.message, 'error'));
  return (
    <section className="panel cast-describe" aria-label="Suggest skills">
      <header className="row"><b className="grow">Suggest skills</b><button className="icon small" aria-label="Close" onClick={onClose}>×</button></header>
      <p className="small muted">Only skills {sheet.name} could learn now: the rank, stats, traits, affinities and the skills needed first must fit.</p>
      {!ready && <p className="warn small">Choose {sheet.name}&apos;s rank above first.</p>}
      <div className="row wrap">
        <label>Who chooses
          <select value={by} onChange={e => setBy(e.target.value)}>
            {!by && <option value="">Pick one…</option>}
            <option value="claude" disabled={!ai?.claude?.loggedIn}>Claude{ai?.claude?.loggedIn ? '' : ' (sign in first)'}</option>
            {(ai?.ollama?.models || []).map((/** @type {string} */ m) => <option key={m} value={m}>{m} (on this PC)</option>)}
          </select>
        </label>
        {running ? <button onClick={() => call('job.cancel')}>Stop</button>
          : <button className={result ? '' : 'primary'} disabled={!ready || !by || job?.status === 'running'} onClick={ask}>{result ? 'Suggest others' : 'Suggest'}</button>}
        {running && <span className="muted small" role="status"><span className="spinner" /> {own.stage}</span>}
        {!running && job?.status === 'running' && <span className="small warn" role="status">Waiting for another task to finish.</span>}
      </div>
      {result && <><p className="small muted">Chosen from {result.possible} that fit.</p>
        <ul className="skill-cards">{result.cards.map((/** @type {any} */ c) => <li key={c.skill} className="setup-card" aria-label={c.name}>
          <b>{c.name}</b><span className="small">{c.effect}</span><span className="small"><b>Why:</b> {c.why}</span>{c.risk && <span className="small"><b>Risk:</b> {c.risk}</span>}
          {on.has(c.skill) ? <span className="tag">on the sheet</span> : <button className="small" onClick={() => onPlan(c.skill, c.chapter)}>Plan it for chapter {c.chapter}</button>}
        </li>)}</ul></>}
    </section>
  );
}
