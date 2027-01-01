import { useContext, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { call } from '../api.js';
import { notMine } from '../keys.js';
import { Pane } from '../pane.js';
import { useJobDone } from '../useJobDone.js';

const WILD = [['grounded', 'Grounded'], ['bold', 'Bold'], ['wild', 'Wild']];

/** What was brainstormed on this topic before: read it and copy ideas; nothing here changes the plan. @param {{ topic: string, notify: any }} props */
function Earlier({ topic, notify }) {
  const [list, setList] = useState(/** @type {any[]} */ ([]));
  useEffect(() => { let live = true; call('brainstorm.history', topic).then(l => { if (live) setList(l); }).catch(() => {}); return () => { live = false; }; }, [topic]);
  if (!list.length) return null;
  const copy = (/** @type {string} */ t) => call('clipboard.write', t).then(() => notify('Copied.')).catch(e => notify(e.message, 'error'));
  return (
    <details className="bs-earlier">
      <summary>Earlier brainstorms on this topic ({list.length})</summary>
      {list.map(d => <details key={d.id}>
        <summary>{d.question}</summary>
        {d.merged && <p><b>You kept:</b> {d.merged.value} <button className="link small" onClick={() => copy(d.merged.value)}>Copy</button></p>}
        <ul>{d.cards.map((/** @type {any} */ c) => <li key={c.id}><b>{c.title}</b>{d.picked.includes(c.id) ? ' (picked)' : ''}: {c.pitch} <button className="link small" onClick={() => copy(`${c.title}: ${c.pitch}`)}>Copy</button></li>)}</ul>
      </details>)}
    </details>
  );
}

/**
 * Brainstorm with ~8 cards for the current planning question (HANDOFF 2.2, 2.2c; ADR 009): Claude's 4 and the local
 * model's 4, picked with the mouse or the number keys 1–8, merged by Claude (Enter), then put into the plan.
 * Outside the planner (Cast psychology), `onApply` receives the merged text instead of the planner.
 * @param {{ ctx: any, card: { topic: string, question: string, problem?: string }, onActive: (on: boolean) => void, onApply?: (value: string) => void }} props
 */
export default function Brainstorm({ ctx, card, onActive, onApply }) {
  const here = useContext(Pane);
  const { job, notify, settings, saveSettings } = ctx;
  const [d, setD] = useState(null);
  const [wild, setWild] = useState('bold');
  const [comment, setComment] = useState('');
  const [value, setValue] = useState('');
  const [edit, setEdit] = useState(null);
  const [direction, setDirection] = useState('');
  const [stats, setStats] = useState(null);
  // shown at once, saved in the background (a controlled checkbox that waits for the save feels stuck)
  const [blind, setBlind] = useState(!!settings.brainstormBlind);
  const running = job?.kind === 'brainstorm' && job.status === 'running';
  const busy = job?.status === 'running';
  // to read already, while the others are still being written; picking starts when the round is complete (ADR 177)
  const early = running && job.early?.question === card.question ? job.early.cards : [];
  const dRef = useRef(d);
  useEffect(() => { dRef.current = d; }, [d]);

  useEffect(() => { call('brainstorm.current', card.topic, card.question).then(setD).catch(() => setD(null)); }, [card.topic, card.question]);
  useJobDone(job, 'brainstorm', done => {
    if (done.status === 'error') notify(done.error, 'error');
    else if (done.result && done.result.question === card.question) setD(done.result);
  }, { where: ctx.novel?.root });
  useEffect(() => { onActive(!!d || running); }, [!!d, running]);   // eslint-disable-line react-hooks/exhaustive-deps
  // other cards, or merged just now: the two boxes start with what is saved for them
  const [filled, setFilled] = useState({ id: d?.id, merged: d?.merged?.value });
  if (filled.id !== d?.id || filled.merged !== d?.merged?.value) { setFilled({ id: d?.id, merged: d?.merged?.value }); setComment(d?.comment || ''); setValue(d?.merged?.value || ''); }
  useEffect(() => { if (d?.merged) call('brainstorm.stats').then(setStats).catch(() => {}); }, [d?.merged]);
  // the tour moves on when the cards are there, and when they are merged
  useEffect(() => { if (d && !d.merged) window.dispatchEvent(new Event('tour:brainstorm-ready')); }, [d?.id, d?.round]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d?.merged) window.dispatchEvent(new Event('tour:brainstorm-merged')); }, [!!d?.merged]);   // eslint-disable-line react-hooks/exhaustive-deps

  const run = p => p.catch(e => notify(e.message, 'error'));
  const patch = p => run(call('brainstorm.update', card.topic, dRef.current.id, p).then(setD));
  const shown = d ? d.cards.filter(c => c.round === d.round || d.picked.includes(c.id) || d.starred.includes(c.id)) : [];
  // Picks change on screen at once and in order (fast key presses must not overwrite each other); the server's
  // reply is not applied, so an older reply can't undo a newer pick.
  const toggle = id => {
    const cur = dRef.current; if (!cur || cur.merged) return;
    const next = { ...cur, picked: cur.picked.includes(id) ? cur.picked.filter(x => x !== id) : [...cur.picked, id] };
    dRef.current = next; setD(next);
    run(call('brainstorm.update', card.topic, cur.id, { picked: next.picked }));
  };
  const saveComment = () => d && comment !== d.comment ? call('brainstorm.update', card.topic, d.id, { comment }).then(setD) : Promise.resolve(d);
  const merge = () => run(saveComment().then(() => call('brainstorm.merge', card.topic, dRef.current.id)));
  const more = dir => run(saveComment().then(() => call('brainstorm.more', card.topic, dRef.current.id, dir)).then(() => setDirection('')));

  // number keys 1–8 pick, Enter merges (not while typing)
  useEffect(() => {
    if (!d || d.merged || running) return;
    const onKey = e => {
      if (notMine(e, here)) return;
      if (/^[1-9]$/.test(e.key)) { const c = shown[Number(e.key) - 1]; if (c) { e.preventDefault(); toggle(c.id); } }
      else if (e.key === 'Enter' && dRef.current?.picked.length) { e.preventDefault(); merge(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (running && !d?.merged) return (
    <div className="bs" data-tour="brainstorm">
      <p className="muted small"><span className="spinner" /> {job.stage}</p>
      <div className="bs-grid">
        {early.map((/** @type {any} */ c) => <div key={c.id} className="bs-card early">
          {!blind && !job.early.blind && <div className="bs-head"><span className={`badge ${c.source}`}>{c.source === 'claude' ? 'Claude' : c.model}</span></div>}
          <b>{c.title}</b><p>{c.pitch}</p>{(c.implications || c.risks) && <p className="muted small">{c.implications}{c.risks ? ` Risk: ${c.risks}` : ''}</p>}
        </div>)}
        {Array.from({ length: Math.max(0, 8 - early.length) }, (_, i) => <div key={i} className="bs-card skeleton"><i /><i /><i /></div>)}
      </div>
      <button onClick={() => call('job.cancel')}>Stop</button>
    </div>
  );

  if (!d) return (<>
    <div className="bs start" data-tour="brainstorm">
      <button disabled={busy} onClick={() => run(call('brainstorm.start', { topic: card.topic, question: card.question, problem: card.problem, wildness: wild, blind, direction: direction.trim() }).then(() => setDirection('')))}>Brainstorm 8 ideas</button>
      <input className="grow" value={direction} onChange={e => setDirection(e.target.value)} maxLength={600} placeholder="Optional: a direction, e.g. “dark and political”" aria-label="Direction for the ideas" />
      <label className="row small">Wildness<select value={wild} onChange={e => setWild(e.target.value)}>{WILD.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="check small" title="Hide which model wrote each card, so you pick by the idea alone"><input type="checkbox" checked={blind} onChange={e => { setBlind(e.target.checked); saveSettings({ brainstormBlind: e.target.checked }); }} /> Blind</label>
    </div>
    <Earlier topic={card.topic} notify={notify} />
  </>);

  const num = id => shown.findIndex(c => c.id === id) + 1;
  const reveal = !blind || !!d.merged;
  return (
    <div className="bs" data-tour="brainstorm">
      {d.warnings?.length > 0 && <p className="warn small">{d.warnings.join(' ')}</p>}
      {!d.merged ? <>
        <div className="bs-grid" role="group" aria-label="Brainstorm cards. Number keys 1 to 8 pick, Enter merges.">
          {shown.map((c, i) => {
            const on = d.picked.includes(c.id);
            return (
              <div key={c.id} className={`bs-card${on ? ' on' : ''}`} role="checkbox" aria-checked={on} tabIndex={0}
                onClick={e => { if (!(/** @type {HTMLElement} */ (e.target)).closest('button,textarea,input')) toggle(c.id); }}
                onKeyDown={e => { if (e.key === ' ' && e.target === e.currentTarget) { e.preventDefault(); toggle(c.id); } }}>
                <div className="bs-head">
                  <kbd>{i + 1}</kbd>
                  {reveal && <span className={`badge ${c.source}`}>{c.source === 'claude' ? 'Claude' : c.model}</span>}
                  {c.breaks?.length > 0 && <span className="badge breaks" title="Breaks something already decided. You can still pick it on purpose.">breaks: {c.breaks.join(', ')}</span>}
                  <span className="grow" />
                  <button className={`icon small${d.starred.includes(c.id) ? ' on' : ''}`} title="Star: keep this card when you ask for 8 more" aria-label={`Star card ${i + 1}`} onClick={() => patch({ starred: d.starred.includes(c.id) ? d.starred.filter(x => x !== c.id) : [...d.starred, c.id] })}>{d.starred.includes(c.id) ? '★' : '☆'}</button>
                  <button className="icon small" title="Edit this card" aria-label={`Edit card ${i + 1}`} onClick={() => setEdit({ id: c.id, title: c.title, pitch: c.pitch })}><Icon name="edit" /></button>
                </div>
                {edit?.id === c.id ? <div className="bs-edit">
                  <input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} aria-label="Card title" />
                  <textarea rows={4} value={edit.pitch} onChange={e => setEdit({ ...edit, pitch: e.target.value })} aria-label="Card text" />
                  <div className="row"><button className="primary small" onClick={() => { patch({ edit }); setEdit(null); }}>Save</button><button className="small" onClick={() => setEdit(null)}>Cancel</button></div>
                </div> : <>
                  <b>{c.title}</b>
                  <p>{c.pitch}</p>
                  {(c.implications || c.risks) && <p className="muted small">{c.implications}{c.risks ? ` Risk: ${c.risks}` : ''}</p>}
                </>}
              </div>
            );
          })}
        </div>
        {d.reason && <p className="small"><b>Picked for you:</b> {d.reason}</p>}
        <textarea rows={2} placeholder="A comment for the merge, e.g. “combine 2 and 5, but darker” (optional)" value={comment} onChange={e => setComment(e.target.value)} onBlur={() => run(saveComment().then(setD))} />
        {d.directions?.[d.round] && <p className="muted small">These ideas went in your direction: “{d.directions[d.round]}”</p>}
        <div className="row bs-steer" data-tour="brainstorm-steer">
          <input className="grow" value={direction} onChange={e => setDirection(e.target.value)} maxLength={600}
            placeholder="Not quite it? Say where to go, e.g. “more political, less magic”, “smaller and personal”, “like a heist”"
            aria-label="Direction for the next ideas"
            onKeyDown={e => { if (e.key === 'Enter' && direction.trim() && !busy) { e.preventDefault(); e.stopPropagation(); more(direction.trim()); } }} />
          <button disabled={busy || !direction.trim()} title="8 new ideas that go the way you described; the ones you passed over are not repeated" onClick={() => more(direction.trim())}>8 more this way</button>
        </div>
        <div className="row wrap">
          <button className="primary" disabled={busy || !d.picked.length} onClick={merge}>Merge {d.picked.length ? `${d.picked.length} picked` : 'picked'}</button>
          <button disabled={busy} title="New ideas; the ones you passed over are not repeated" onClick={() => more('')}>8 more</button>
          <button disabled={busy} title="Claude picks the strongest card(s) and says why" onClick={() => run(saveComment().then(() => call('brainstorm.decide', card.topic, d.id)))}>You decide</button>
          <span className="grow" />
          <span className="muted small">Keys 1–8 pick · Enter merges</span>
        </div>
      </> : <div className="bs-merged">
        <h3>Merged entry{d.merged.field ? <span className="muted small"> · {d.merged.field}</span> : ''}</h3>
        <textarea rows={Math.min(12, Math.max(4, Math.ceil(value.length / 80)))} value={value} onChange={e => setValue(e.target.value)} aria-label="Merged entry" />
        {d.merged.rationale && <p className="muted small">{d.merged.rationale}</p>}
        {(() => {
          // which card each paragraph draws on (paragraphs without a known card get no chip)
          const chips = Object.entries(d.merged.keptFrom || {}).map(([p, ids]) => [p, ids.map(num).filter(Boolean)]).filter(([, ns]) => ns.length);
          return chips.length > 0 && <p className="small">{chips.map(([p, ns]) => <span key={p} className="tag">¶{p} from {ns.map(n => `card ${n}`).join(', ')}</span>)}</p>;
        })()}
        {d.merged.droppedDetails?.length > 0 && <div className="small"><b>Left out</b> (restore any of them):
          <ul>{d.merged.droppedDetails.map((x, i) => <li key={i}>{x} <button className="link small" disabled={busy} onClick={() => run(call('brainstorm.update', card.topic, d.id, { comment: `${comment ? comment + '\n' : ''}Keep: ${x}`, merged: null }).then(() => call('brainstorm.merge', card.topic, d.id)))}>Restore</button></li>)}</ul></div>}
        {d.merged.added?.some(x => value.includes(x)) && <div className="warn small"><b>Not in your cards</b> (the AI added this; take it out if it isn’t true in your story):
          <ul>{d.merged.added.filter(x => value.includes(x)).map((x, i) => <li key={i}>{x} <button className="link small" onClick={() => setValue(v => v.replace(x, '').replace(/[ \t]{2,}/g, ' ').trim())}>Take out</button></li>)}</ul></div>}
        {d.merged.contradictions?.length > 0 && <div className="warn small"><b>Contradicts what is already decided</b> (kept on purpose; settle it later with “Check against my rules”):<ul>{d.merged.contradictions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        {d.blind && <p className="small">You picked blind: {d.cards.filter(c => d.picked.includes(c.id)).map(c => `card ${num(c.id)} by ${c.source === 'claude' ? 'Claude' : c.model}`).join(', ')}.{stats && ` So far you picked Claude’s ideas ${stats.claude.picked}× and the local model’s ${stats.local.picked}×.`}</p>}
        <div className="row wrap">
          <button className="primary" disabled={busy || !value.trim()} onClick={() => run(onApply ? call('brainstorm.done', card.topic, d.id, value).then(v => { setD(null); onApply(v); }) : call('brainstorm.apply', card.topic, d.id, value).then(() => { setD(null); }))}>Use this</button>
          <button disabled={busy} onClick={merge}>Merge again</button>
          <button disabled={busy} onClick={() => patch({ merged: null })}>Change picks</button>
        </div>
      </div>}
    </div>
  );
}
