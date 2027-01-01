import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { asButton } from '../keyboard.js';
import Resizer, { usePanelWidth } from '../components/Resizer.jsx';
import { call } from '../api.js';
import { CLAUDE_ONLY, command } from '../edition.js';
import { useJobDone } from '../useJobDone.js';
import Brainstorm from '../components/Brainstorm.jsx';
import BibleGaps from '../components/BibleGaps.jsx';
import { ModulesWaiting } from '../components/BibleModules.jsx';
import BibleExport from '../components/BibleExport.jsx';
import Reconcile from '../components/Reconcile.jsx';
import PlanWaiting from '../components/PlanWaiting.jsx';

const StorySetup = lazy(() => import('../components/StorySetup.jsx'));
const PlanCards = lazy(() => import('../components/PlanCards.jsx'));
const VoicePicker = lazy(() => import('../components/VoicePicker.jsx'));

export function FieldEditor({ field, value, onSave, onCards }) {
  const [v, setV] = useState('');   // the text in the box: what the plan says when it opens, then only what the author types
  const [edit, setEdit] = useState(false);
  return (
    <div className={`plan-field ${value ? '' : 'empty'}`}>
      <div className="label">{field.title}<small>{field.hint}</small></div>
      {edit ? (
        <div>
          <textarea rows={Math.min(10, Math.max(3, Math.ceil(v.length / 70)))} value={v} onChange={e => setV(e.target.value)} autoFocus />
          <div className="row"><button className="primary" onClick={() => { onSave(v); setEdit(false); }}>Save</button><button onClick={() => setEdit(false)}>Cancel</button></div>
        </div>
      ) : <div className="value" {...asButton} onClick={() => { setV(value || ''); setEdit(true); }}>{value || <span className="muted">Open. Click to write it yourself.</span>}</div>}
      {!edit && onCards && <button className="link small" aria-label={`Pick cards for ${field.title}`} onClick={onCards}>Pick from cards…</button>}
    </div>
  );
}

/** @param {{ list: any, entry?: any, onSave: (name: string, f: any, rename?: any) => void, onRemove: (name?: any) => void }} p */
function EntryEditor({ list, entry, onSave, onRemove }) {
  const [edit, setEdit] = useState(!entry);
  const [name, setName] = useState(entry?.name || '');
  const [fields, setFields] = useState(entry?.fields || {});
  if (!edit) return (
    <div className="plan-entry" {...asButton} onClick={() => setEdit(true)}>
      <b>{entry.name}</b>
      {list.fields.filter(f => entry.fields[f.key]).map(f => <div key={f.key}><span className="muted">{f.label}:</span> {entry.fields[f.key]}</div>)}
      {list.required.filter(k => !entry.fields[k]).length > 0 && <div className="warn small">Missing: {list.required.filter(k => !entry.fields[k]).map(k => list.fields.find(f => f.key === k)?.label).join(', ')}</div>}
    </div>
  );
  return (
    <div className="plan-entry editing">
      <label>Name<input value={name} onChange={e => setName(e.target.value)} autoFocus /></label>
      {list.fields.map(f => <label key={f.key}>{f.label}{list.required.includes(f.key) ? ' *' : ''}<textarea rows={2} value={fields[f.key] || ''} onChange={e => setFields({ ...fields, [f.key]: e.target.value })} /></label>)}
      <div className="row">
        <button className="primary" disabled={!name.trim()} onClick={() => { onSave(entry?.name || name, fields, entry && name !== entry.name ? name : undefined); setEdit(false); }}>Save</button>
        <button onClick={() => (entry ? setEdit(false) : onRemove(null))}>Cancel</button>
        {entry && <button className="danger" onClick={() => onRemove(entry.name)}>Remove</button>}
      </div>
    </div>
  );
}

export default function Planner({ ctx }) {
  const panel = usePanelWidth('plan', !ctx.ultrawide);
  const { novel, job, notify, setView, refreshNovel } = ctx;
  const [st, setSt] = useState(undefined);
  const [picked, setPicked] = useState([]);
  const [comment, setComment] = useState('');
  const [topicView, setTopicView] = useState(null);
  const [adding, setAdding] = useState(null);
  const [doc, setDoc] = useState(null);
  const [spark, setSpark] = useState('');
  const [deep, setDeep] = useState(false);
  const [bsActive, setBsActive] = useState(false);
  // a novel just created with "Create and set up my story" opens the setup right away (Home, A16)
  const [cardsFor, setCardsFor] = useState(/** @type {any} */ (null));
  const [setupOpen, setSetupOpen] = useState(/** @returns {boolean | string} */ () => { const o = sessionStorage.getItem('plan.setup') === '1'; sessionStorage.removeItem('plan.setup'); return o; });
  const [draft, setDraft] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [gapCards, setGapCards] = useState(false);   // a brainstorm is open in the gaps list

  const load = useCallback(() => call('plan.state').then(setSt).catch(e => notify(e.message, 'error')), [notify]);
  useEffect(() => { load(); }, [load, novel.root]);
  // Story Setup Wizard (ADR 057): before planning starts; a draft Blueprint offers Resume
  const loadDraft = () => call('blueprint.get').then(g => setDraft(g.blueprint?.status === 'draft' && g.blueprint.step !== 'step.start' ? g.blueprint : null)).catch(() => setDraft(null));
  useEffect(() => { if (st === null) loadDraft(); }, [st, novel.root]);
  useJobDone(job, 'plan', done => { if (done.result) setSt(done.result); else load(); if (done.status === 'error') notify(done.error, 'error'); }, { where: novel.root });
  // the first card starts with the idea given before planning (setup wizard or form), so answering keeps it
  const question = st?.setup?.card?.question, [asked, setAsked] = useState(question);
  if (asked !== question) { setAsked(question); setPicked([]); setComment(st?.setup?.card?.first ? (st.setup.spark || '') : ''); }

  const thinking = job?.kind === 'plan' && job.status === 'running';
  const busyElsewhere = job?.status === 'running' && job.kind !== 'plan';
  const run = p => p.catch(e => notify(e.message, 'error'));

  if (st === undefined) return <div className="page">Loading…</div>;

  if (!st) {
    const hasChapters = novel.chapters.length > 0;
    const setupSheet = setupOpen && <Suspense fallback={null}><StorySetup ctx={ctx} onClose={() => { setSetupOpen(false); loadDraft(); }}
      onStart={bp => { setSetupOpen(false); const o = { spark: bp.spark, deep: !!bp.deep, blueprint: true }; run(hasChapters ? call('plan.start', { ...o, adopt: true }) : call('plan.start', o).then(setSt)); }} /></Suspense>;
    return (
      <div className="page narrow">
        <h1>Plan {novel.title}</h1>
        <BibleGaps ctx={ctx} />
        {hasChapters ? <>
          <p>This novel already has {novel.chapters.length} chapter{novel.chapters.length === 1 ? '' : 's'}{novel.hasBible ? ' and a story bible' : ''}. The planning session can read them and your documents, fill in what they settle, and ask you only about the gaps and contradictions. Your own documents stay untouched until you finish (then they move to Reference Material/Before Inkwright).</p>
          <div className="row"><button className="primary" disabled={busyElsewhere} onClick={() => run(call('plan.start', { adopt: true }))}>Read my novel and start planning</button>
          <button disabled={busyElsewhere} onClick={() => setSetupOpen(true)}>{draft ? 'Resume story setup' : 'Choose genre, size and power system first'}</button>
          <button onClick={() => setView('write')}>Skip: just write</button></div>
          <p className="small muted">The story setup is optional here. What your chapters and documents say wins over it.</p>
          {setupSheet}
        </> : <>
          <div className="card inset">
            <p>Answer a few big questions first (genre, size, System, power ladder, universe) and the planning session starts with them already settled.</p>
            <div className="row wrap">
              <button className="primary" onClick={() => setSetupOpen(true)}>{draft ? 'Resume story setup' : 'Set up my story (recommended)'}</button>
            </div>
          </div>
          {setupSheet}
          <p>Or skip the setup: a brainstorming partner asks one decision at a time, offers ideas, and writes everything into your Story Bible, Style Guide and Series Planning as you go. At the end the plan is checked against a craft reference.</p>
          <label>Your idea (optional)<textarea rows={6} value={spark} onChange={e => setSpark(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={deep} onChange={e => setDeep(e.target.checked)} /> Plan the complete series up front</label>
          <button onClick={() => run(call('plan.start', { spark, deep }).then(setSt))}>Skip setup and start planning</button>
        </>}
      </div>
    );
  }

  const { setup: s, summary, catalog } = st;
  const card = s.card;
  const topics = summary.topics;
  const curTopic = topicView || s.topic || topics[0]?.id;
  const topic = catalog.topics.find(t => t.id === curTopic) || catalog.topics[0];
  const fieldOf = k => catalog.fields.find(f => f.key === k);
  const listOf = id => catalog.lists.find(l => l.id === id);

  const answer = () => run(call('plan.answer', picked, comment));
  const action = a => run(call('plan.action', a));

  return (
    <div className={`planner${panel.sized ? ' sized' : ''}`} style={panel.style}>
      <aside className="topics">
        <h3>Topics</h3>
        {topics.map(t => (
          <div key={t.id} className={`topic ${t.id === curTopic ? 'on' : ''} ${t.id === s.topic ? 'current' : ''}`} {...asButton} onClick={() => setTopicView(t.id)}>
            <div className="t">{t.title}</div>
            <div className="bar"><i style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>
            {t.open.length > 0 && t.id !== s.topic && !s.done && <button className="link small" disabled={thinking} onClick={e => { e.stopPropagation(); action(`[JUMP] topic ${t.id}`); }}>Go here next</button>}
          </div>
        ))}
        <button className="link" data-tour="story-cards" onClick={() => setSetupOpen('step.cards')}>Story cards…</button>
        <button className="link" onClick={() => setSetupOpen(true)}>Edit story setup</button>
        <div className="docs">
          <h3>Documents</h3>
          {['Story Bible', 'Style Guide', 'Series Planning'].map(d => <button key={d} className="link" onClick={() => call('plan.preview', d).then(t => setDoc({ name: d, text: t }))}>{d}</button>)}
          <button className="link" onClick={() => setExporting(true)}>Export to Story Bible…</button>
        </div>
      </aside>

      <section className="conversation">
        {!exporting && <ModulesWaiting key={novel.root} onExport={() => setExporting(true)} />}
        <BibleGaps ctx={ctx} onCards={setGapCards} />
        {s.done ? (
          <div className="card done">
            <h2>Planning is finished</h2>
            <p>Your Story Bible, Style Guide, Series Planning, writing brief and negative prompt sheet are written. Chapter cards are on the roadmap.</p>
            {s.refWorks?.length > 0 && <ul>{s.refWorks.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            <div className="row"><button className="primary" onClick={() => setView('write')}>Start writing</button><button onClick={() => run(call('plan.reopen').then(setSt))}>Keep planning</button></div>
          </div>
        ) : <>
          {s.react && <div className="bubble">{s.react}</div>}
          {thinking && <div className="card thinking"><span className="spinner" /> {job.stage}{job.text && <pre className="live small">{job.text.slice(-400)}</pre>}<button onClick={() => call('job.cancel')}>Stop</button></div>}
          <PlanWaiting waiting={st.waiting} catalog={catalog} disabled={thinking} run={run} onPlan={setSt} />
          {!thinking && card && (
            <div className="card decision">
              <div className="muted small">{catalog.topics.find(t => t.id === card.topic)?.title || card.topic}</div>
              {card.problem && <p className="problem">{card.problem}</p>}
              <h2>{card.question}</h2>
              {!card.first && !gapCards && <Brainstorm ctx={ctx} card={card} onActive={setBsActive} />}
              {(!bsActive || gapCards) && <>
              <div className="options">
                {(card.options || []).map((o, i) => (
                  <div key={i} className={`option ${picked.includes(i) ? 'on' : ''}`} {...asButton} onClick={() => setPicked(p => (card.multi ? (p.includes(i) ? p.filter(x => x !== i) : [...p, i]) : (p.includes(i) ? [] : [i])))}>
                    <b>{o.title}</b>{o.recommended && <span className="tag">recommended</span>}
                    <p>{o.detail}</p>
                  </div>
                ))}
              </div>
              <textarea rows={3} placeholder={card.first ? 'Your idea, in your own words…' : 'Your own answer, or a comment on what you picked (optional)'} value={comment} onChange={e => setComment(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && command(e) && (picked.length || comment.trim())) answer(); }} />
              <div className="row">
                <button className="primary" disabled={busyElsewhere || (!picked.length && !comment.trim() && !card.first)} onClick={answer}>{card.first && !picked.length && !comment.trim() ? 'Pitch me ideas' : 'Answer'}</button>
                {!card.first && <>
                  <button disabled={busyElsewhere} onClick={() => action('[MORE] Fresh, different options for the same question.')} title="Same question, new options">Other ideas</button>
                  <button disabled={busyElsewhere} onClick={() => action('[YOU DECIDE]')} title="Claude picks the best option and explains">You decide</button>
                  <button disabled={busyElsewhere} onClick={() => action('[FILL]')} title="Draft every open item of this topic at once">Fill this topic</button>
                </>}
              </div>
              {busyElsewhere && <p className="small warn" role="status">Waiting for another task to finish: {job.stage || job.kind}. You can stop it in the task panel at the bottom.</p>}
              <p className="muted small">Ctrl+Enter to answer. What you say or pick lands in the documents right away; what the AI adds waits for your yes. Click any field on the right to edit it yourself.</p>
              </>}
            </div>
          )}
          {!thinking && !card && !s.done && (
            <div className="card">
              {summary.canFinish ? <>
                <h2>The plan holds together</h2>
                <p>Everything is decided, the review came back clean and the final check against the writer’s reference is done.</p>
                <button className="primary" onClick={() => run(call('plan.finish').then(x => { setSt(x); refreshNovel(); }))}>Finish planning</button>
              </> : <>
                <p>{summary.complete ? 'Everything required is decided.' : st.waiting?.length ? 'Accept or reject the ideas above first, or continue.' : 'Continue where you left off.'}</p>
                <button className="primary" disabled={busyElsewhere} onClick={() => action(summary.complete ? '[REVIEW]' : '[ANSWER] Continue.')}>{summary.complete ? 'Review the whole plan' : 'Continue'}</button>
              </>}
            </div>
          )}

          {summary.issues.length > 0 && (
            <div className="card issues">
              <h3>To settle before writing ({summary.issues.length})</h3>
              {summary.issues.map(i => (
                <div key={i.id} className={`issue ${i.severity}`}>
                  <span>{i.severity === 'error' ? '⛔' : '⚠'} {i.text}</span>
                  {/^(cf|rf)-/.test(i.id) ? <button className="link small" onClick={() => run(call('plan.dismissFlag', i.id).then(setSt))}>Keep as is</button>
                    : i.severity === 'warning' && <button className="link small" onClick={() => run(call('plan.acceptIssue', i.id).then(setSt))}>Keep knowingly</button>}
                </div>
              ))}
            </div>
          )}
          <Reconcile ctx={ctx} onPlan={setSt} />
          {s.history?.length > 0 && <details className="history"><summary>Your answers so far ({s.history.length})</summary>{s.history.slice().reverse().map((h, i) => <div key={i}><div className="muted small">{h.question}</div><div>{h.answer}</div></div>)}</details>}
        </>}
      </section>

      <aside className="plan-sheet" data-region="inspector">
        <Resizer panel={panel} />
        <h2>{topic.title}</h2>
        <p className="muted">{topic.blurb}</p>
        {topic.id === 'voice' && !CLAUDE_ONLY && <Suspense fallback={null}><VoicePicker onPlan={() => call('plan.state').then(setSt)} /></Suspense>}
        {topic.keys.map(k => fieldOf(k) && <FieldEditor key={k} field={fieldOf(k)} value={s.values[k]} onSave={v => run(call('plan.setField', k, v).then(setSt))}
          onCards={catalog.cards.includes(k) ? () => setCardsFor({ key: k, title: fieldOf(k).title, value: s.values[k] }) : undefined} />)}
        {topic.lists.map(id => {
          const l = listOf(id); if (!l) return null;
          const es = s.lists[id] || [];
          return (
            <div key={id} className="plan-list">
              <h3>{l.title} <small className="muted">{l.hint}</small></h3>
              {es.map(e => <EntryEditor key={e.name} list={l} entry={e} onSave={(name, f, rename) => run(call('plan.setEntry', id, name, f, rename).then(setSt))} onRemove={n => n && run(call('plan.removeEntry', id, n).then(setSt))} />)}
              {adding === id ? <EntryEditor list={l} onSave={(name, f) => { setAdding(null); run(call('plan.setEntry', id, name, f).then(setSt)); }} onRemove={() => setAdding(null)} />
                : <div className="row"><button className="link" onClick={() => setAdding(id)}>+ Add {l.singular}</button>
                  {catalog.cards.includes(id) && <button className="link" aria-label={`Pick cards for ${l.title}`} onClick={() => setCardsFor({ key: id, title: l.title, list: true })}>Pick from cards…</button>}</div>}
            </div>
          );
        })}
      </aside>

      {setupOpen && <Suspense fallback={null}><StorySetup ctx={ctx} editing at={setupOpen === 'step.cards' ? setupOpen : undefined} onClose={() => setSetupOpen(false)} onStart={() => {}} onApplied={p => { setSetupOpen(false); setSt(p); refreshNovel(); }} /></Suspense>}
      {cardsFor && <Suspense fallback={null}><PlanCards ctx={ctx} target={cardsFor} onPlan={setSt} onClose={() => setCardsFor(null)} /></Suspense>}
      {exporting && <BibleExport ctx={ctx} onClose={() => { setExporting(false); refreshNovel(); }} />}
      {doc && <div className="modal" onClick={() => setDoc(null)}><div className="modal-body doc" onClick={e => e.stopPropagation()}><header><h2>{doc.name}</h2><button className="icon" aria-label="Close" onClick={() => setDoc(null)}>×</button></header><pre>{doc.text}</pre></div></div>}
    </div>
  );
}
