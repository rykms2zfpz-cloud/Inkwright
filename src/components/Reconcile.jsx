import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { ofNovel } from '../jobResult.js';
import { useJobDone } from '../useJobDone.js';

/** What was checked when nothing was wrong: 'all' or 'new'; else null. @param {any} job */
const fits = job => (job?.kind === 'reconcile' && job.status !== 'running' && job.result && !job.result.conflicts.length ? job.result.scope : null);

/**
 * "Check against my rules" (HANDOFF 2.2c, ADR 010): brainstorm ideas are made without the rules; this checks them
 * afterwards. Every conflict offers two fixes and "keep as an exception"; nothing changes until the author picks.
 * @param {{ ctx: any, onPlan: (plan: any) => void }} props
 */
export default function Reconcile({ ctx, onPlan }) {
  const { job, notify } = ctx;
  const [st, setSt] = useState(null);
  const [notes, setNotes] = useState({});
  const [clean, setClean] = useState(() => (ofNovel(job, ctx.novel.root) ? fits(job) : null));
  const running = job?.kind === 'reconcile' && job.status === 'running';
  const busy = job?.status === 'running';
  const load = () => call('reconcile.state').then(setSt).catch(() => setSt(null));
  useEffect(() => { load(); }, [ctx.novel.root]);
  // a plan turn may have put a brainstorm entry into the plan
  useJobDone(job, ['reconcile', 'plan'], done => {
    if (done.kind === 'reconcile') {
      if (done.status === 'error') notify(done.error, 'error');
      else if (done.result) setClean(fits(done));
    }
    load();
  }, { where: ctx.novel.root });

  if (!st) return null;
  const run = st.open;
  const pick = (c, choice) => call('reconcile.resolve', run.id, c.id, choice, notes[c.id] || '')
    .then(r => { setSt({ pending: r.pending, open: r.run }); onPlan(r.plan); })   // a settled run stays visible until the next check
    .catch(e => notify(e.message, 'error'));
  const start = all => { setClean(null); call('reconcile.check', all).catch(e => notify(e.message, 'error')); };

  return (
    <div className="card reconcile" data-tour="reconcile">
      <div className="row wrap">
        <h3 className="grow">Your rules</h3>
        <button disabled={busy || !st.pending} onClick={() => start(false)} title="Checks the brainstorm entries you put into the plan against your rules">Check against my rules{st.pending ? ` (${st.pending} new)` : ''}</button>
        <button className="link" disabled={busy} onClick={() => start(true)} title="Checks every entry of the Story Bible, old ones too">Check the whole bible</button>
      </div>
      {running && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
      {!running && !run && <p className="muted small">{clean ? (clean === 'all' ? 'The whole bible fits your rules.' : 'The new entries fit your rules.') : st.pending ? `${st.pending} brainstorm ${st.pending === 1 ? 'entry was' : 'entries were'} made without your rules (creativity first). Check them before you write with them.` : 'Brainstorm ideas are made without your rules; they are checked here afterwards.'}</p>}
      {run && !running && <div className="conflicts">
        <p className="small">{run.conflicts.some(c => !c.choice) ? `${run.conflicts.filter(c => !c.choice).length} conflict(s). Pick a fix for each; nothing changes until you do.` : 'All settled.'}</p>
        {run.conflicts.map(c => (
          <div key={c.id} className={`conflict${c.choice ? ' settled' : ''}`}>
            <p><b>{c.entryLabel || c.entry}</b> vs. <b>{c.ruleLabel || c.rule}</b></p>
            <p className="small">{c.evidence}</p>
            {c.choice ? <p className="muted small">✓ {c.choice === 'idea' ? 'The new idea was changed.' : c.choice === 'rule' ? 'The rule was changed.' : `Kept as an exception${c.note ? `: ${c.note}` : ''}.`}</p> : <>
              <div className="fixes">
                {c.fixIdea && <div className="fix"><b>Change the new idea</b><p className="small">{c.fixIdea.summary}</p><blockquote className="small">{c.fixIdea.value}</blockquote><button className="primary small" onClick={() => pick(c, 'idea')}>Use this fix</button></div>}
                {c.fixRule && <div className="fix"><b>Change the rule</b><p className="small">{c.fixRule.summary}</p><blockquote className="small">{c.fixRule.value}</blockquote>
                  {c.fixRule.knockOn?.length > 0 && <div className="small">Also touches:<ul>{c.fixRule.knockOn.map((k, i) => <li key={i}>{k}</li>)}</ul></div>}
                  <button className="primary small" onClick={() => pick(c, 'rule')}>Use this fix</button></div>}
              </div>
              <div className="row"><input className="grow" placeholder="Why you keep it (optional)" value={notes[c.id] || ''} onChange={e => setNotes({ ...notes, [c.id]: e.target.value })} aria-label="Note for the exception" /><button className="small" onClick={() => pick(c, 'keep')}>Keep as an exception</button></div>
            </>}
          </div>
        ))}
      </div>}
    </div>
  );
}
