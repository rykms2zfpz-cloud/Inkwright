import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { command } from '../edition.js';
import SetupCards, { CardPreview } from './SetupCards.jsx';
import SetupReview, { Warnings } from './SetupReview.jsx';
import SetupSlots from './SetupSlots.jsx';
import SetupLadder from './SetupLadder.jsx';
import SetupArcs from './SetupArcs.jsx';
import SetupPeople from './SetupPeople.jsx';
import SetupTemplate from './SetupTemplate.jsx';
import SetupChanges from './SetupChanges.jsx';
import StoryCards, { StorySoFar } from './StoryCards.jsx';
import SetupCast from './SetupCast.jsx';
import IdeaBoard, { SuggestBar } from './IdeaBoard.jsx';
import { suggestStep } from '../suggest.js';
import { LengthDetails, UniverseDetails } from './SetupScale.jsx';
import { SLOT_OF, bestCards, backLabel, chosen, deepOf, genreGroups, inGroup, setSlot, slotValue, debounce, history, leaveOpen, nav, nextLabel, pick, preselect, toggleGenre, TEMPLATE_KINDS, acceptUpdates } from '../storySetup.js';

const QUICK = ['step.start', 'step.genre', 'step.review'], CARDS = [...QUICK, 'step.cards'];
/** Its content behind a line to open, when there is something more important on the page. @param {{ when: boolean, title: string, children: any }} props */
const Fold = ({ when, title, children }) => (when ? <details className="setup-fold"><summary>{title}</summary>{children}</details> : children);
const guided = (/** @type {any} */ bp) => !bp.quick && bp.path !== 'cards';
/** Pages the wizard has suggestions for. */
const suggests = (/** @type {any} */ step) => step.decks.length > 0 || ['step.ladder', 'step.arcs', 'step.people', 'step.cast'].includes(step.id);

/** Goes through every page that applies and fills it, asking the rules again after each: a System chosen on one page decides which pages follow. @param {any} bp @param {{ lib: any, byId: Map<string, any>, rnd: () => number, on: (title: string) => void }} o */
async function fillAll(bp, { lib, byId, rnd, on }) {
  let next = bp;
  for (const step of lib.steps) {
    const c = await call('blueprint.check', next, []);
    if (['step.start', 'step.genre', 'step.cards', 'step.review'].includes(step.id) || !c.visibleSteps.includes(step.id) || next.unresolved.includes(step.id)) continue;
    on(step.title);
    next = preselect(next, step, c.scores, byId);
    if (suggests(step)) next = suggestStep(next, step, { lib, byId, scores: c.scores, tags: c.facts.tags, rnd });
  }
  return next;
}
const typing = (/** @type {any} */ el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable);

/**
 * The Story Setup Wizard (ADR 057): a large sheet over the Planner. Left the steps, centre the step, right the preview
 * and the advice. Everything is saved as you go (about 400 ms after the last change); Esc closes without losing anything.
 * With `editing` it changes a setup after planning has started (ADR 070): on a draft, and the last step shows what would change.
 * `at` opens it on that step.
 * @param {{ ctx: any, onClose: () => void, onStart: (bp: any) => void, editing?: boolean, at?: string, onApplied?: (plan: any) => void }} props
 */
export default function StorySetup({ ctx, onClose, onStart, editing = false, at, onApplied }) {
  const { notify } = ctx;
  const [lib, setLib] = useState(/** @type {any} */ (null));
  const [bp, setBp] = useState(/** @type {any} */ (null));
  const [chk, setChk] = useState(/** @type {any} */ (null));
  const [focus, setFocus] = useState(/** @type {any} */ (null));
  const [base, setBase] = useState(/** @type {any} */ (null));   // editing: the setup in use
  const [group, setGroup] = useState('');   // the genre step shows one group of genres, or all
  const [all, setAll] = useState('');       // the step whose cards are all shown, not only those that fit
  const [filling, setFilling] = useState('');   // "Suggest the whole story": the page it is on
  const undo = useRef(history());
  const heading = useRef(/** @type {HTMLHeadingElement | null} */ (null));
  const save = useMemo(() => debounce((/** @type {any} */ b) => call(editing ? 'blueprint.editSave' : 'blueprint.save', b).catch(e => notify(e.message, 'error')), 400), [notify, editing]);
  const byId = useMemo(() => new Map((lib?.items || []).map((/** @type {any} */ it) => [it.id, it])), [lib]);
  const kind = (/** @type {string} */ k) => (lib?.items || []).filter((/** @type {any} */ it) => it.kind === k);
  // after saving or deleting a template of the author's: the cards again, and the ids for picking the new one
  const reloadLibrary = () => call('blueprint.library').then(l => { setLib(l); return new Map(l.items.map((/** @type {any} */ it) => [it.id, it])); });

  useEffect(() => {
    Promise.all([call('blueprint.library'), call(editing ? 'blueprint.editOpen' : 'blueprint.get')]).then(([l, g]) => {
      if (g.problem) notify(g.problem, 'error');
      setLib(l); setBase(g.base || null); const b = g.blueprint || g.fresh;
      setBp(at ? { ...b, step: at, quick: false } : b);
    }).catch(e => { notify(e.message, 'error'); onClose(); });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // the advice and scores follow every change; a step then opens with its best card already chosen (never genres)
  useEffect(() => {
    if (!bp || !lib) return;
    let live = true;
    call('blueprint.check', bp, typeof bp.deep === 'boolean' ? ['deep'] : []).then(c => {
      if (!live) return;
      setChk(c);
      const at = lib.steps.find((/** @type {any} */ s) => s.id === bp.step);
      let next = at ? preselect(bp, at, c.scores, byId) : bp;
      // the guided pages open with suggestions, once (ADR 122); a setup in use is only changed by the author
      if (at && guided(bp) && !editing && !filling && suggests(at) && !bp.suggested?.includes(at.id) && !bp.unresolved.includes(at.id)) next = suggestStep(next, at, { lib, byId, scores: c.scores, tags: c.facts.tags, rnd: Math.random });
      if (next !== bp) { setBp(next); save(next); }
    }).catch(() => {});
    return () => { live = false; };
  }, [bp]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => save.flush(), [save]);

  /** Every change goes through here: undo, save, and the advice refresh. */
  const change = (/** @type {any} */ next, /** @type {boolean} */ remember = true) => {
    if (next === bp) return;
    if (remember) undo.current.push(bp);
    setBp(next); save(next);
  };

  const steps = lib?.steps || [];
  const visible = (chk?.visibleSteps || steps.filter((/** @type {any} */ s) => !s.showIf).map((/** @type {any} */ s) => s.id)).filter((/** @type {string} */ id) => (bp?.path === 'cards' ? CARDS.includes(id) : bp?.quick ? QUICK.includes(id) : id !== 'step.cards'));
  const step = steps.find((/** @type {any} */ s) => s.id === bp?.step) || steps[0];
  const where = nav(visible, step?.id);
  const stepOf = (/** @type {string | null} */ id) => steps.find((/** @type {any} */ s) => s.id === id) || null;
  const go = (/** @type {string | null} */ id) => { if (id) { change({ ...bp, step: id }, false); setFocus(null); } };

  const back = () => { const prev = undo.current.undo(); if (prev) { setBp(prev); save(prev); } };

  useEffect(() => { heading.current?.focus(); }, [step?.id]);

  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape') { e.preventDefault(); save.flush(); onClose(); }
      else if (e.key === 'z' && command(e) && !typing(e.target)) { e.preventDefault(); back(); }
      else if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target)?.dataset?.card !== undefined && where.next) { e.preventDefault(); go(where.next); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!lib || !bp || !step) return <div className="setup-sheet" role="dialog" aria-label="Story setup"><p className="muted">Loading the story setup…</p></div>;

  const scores = chk?.scores || {}, tags = chk?.facts?.tags || [];
  const genreIds = bp.genres.map((/** @type {any} */ g) => g.fromTemplate.id);
  const surprise = (/** @type {string} */ k) => {
    const pool = (scores[k] || []).filter((/** @type {any} */ s) => !s.conflicts.length && s.id !== chosen(bp, k, step.id));
    const weights = pool.map((/** @type {any} */ s) => Math.max(1, s.score + 3));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const hit = pool.find((/** @type {any} */ _s, /** @type {number} */ i) => (r -= weights[i]) < 0);
    if (hit) change(pick(bp, step.id, byId.get(hit.id)));
  };
  const cardKind = step.pick.find((/** @type {string} */ k) => k in SLOT_OF);
  const chosenItem = cardKind ? byId.get(chosen(bp, cardKind, step.id)) : null;
  const cards = cardKind ? kind(cardKind) : [], fits = cardKind ? bestCards(cards, scores[cardKind], [chosen(bp, cardKind, step.id)].filter(Boolean)) : [];
  const decks = (lib.acts || []).flatMap((/** @type {any} */ a) => a.decks).filter((/** @type {any} */ d) => step.decks.includes(d.id)).sort((/** @type {any} */ a, /** @type {any} */ b) => step.decks.indexOf(a.id) - step.decks.indexOf(b.id));
  const again = () => change(suggestStep(bp, step, { lib, byId, scores, tags, rnd: Math.random }, true));
  const suggestAll = () => {
    setFilling('…');
    fillAll(bp, { lib, byId, rnd: Math.random, on: setFilling }).then(next => { change({ ...next, step: 'step.review' }); }).catch(e => notify(e.message, 'error')).finally(() => setFilling(''));
  };
  const start = () => { save.flush(); onStart({ ...bp, deep: deepOf(bp, chk?.warnings || []) }); };

  const apply = (/** @type {string[]} */ approved) => {
    save.flush();
    call('blueprint.editApply', bp, approved).then(p => { notify('Your story setup is updated.', 'info'); onApplied?.(p); }).catch(e => notify(e.message, 'error'));
  };
  const discard = () => { save.cancel(); call('blueprint.editDiscard').then(onClose).catch(e => notify(e.message, 'error')); };

  return (
    <div className="setup-sheet" role="dialog" aria-label="Story setup">
      <nav className="setup-rail" aria-label="Setup steps">
        <p className="muted small">Step {where.index + 1} of {where.count}</p>
        <ol>
          {visible.map((/** @type {string} */ id, /** @type {number} */ i) => {
            const s = stepOf(id);
            const before = i ? stepOf(visible[i - 1])?.group : '';
            return <li key={id}>{s?.group && s.group !== before && <span className="setup-group">{s.group}</span>}<button className={`link${id === step.id ? ' on' : ''}`} aria-current={id === step.id ? 'step' : undefined} onClick={() => go(id)}>
              <span aria-hidden="true">{i < where.index ? '✓' : `${i + 1}.`}</span> {s?.title}{bp.unresolved.includes(id) ? ' (open)' : ''}
            </button></li>;
          })}
        </ol>
        <button className="small" onClick={() => { save.flush(); onClose(); }}>Close (Esc)</button>
      </nav>

      <section className="setup-step">
        <p className="muted">{step.intro}</p>
        <h2 ref={heading} tabIndex={-1} className={step.id === 'step.cards' ? 'sr-only' : ''}>{step.question}</h2>

        {step.id === 'step.start' && <div className="row wrap">
          <button className="primary" onClick={() => change({ ...bp, quick: false, path: undefined, step: 'step.genre' })}>Guided setup (recommended)</button>
          <button onClick={() => change({ ...bp, quick: false, path: 'cards', step: 'step.genre' })}>Genre and story cards</button>
          <button onClick={() => change({ ...bp, quick: true, path: undefined, step: 'step.genre' })}>Quick start: genre and size only</button>
        </div>}
        {step.id === 'step.start' && <ul className="muted">
          <li><b>Guided setup:</b> page by page through the whole Story Bible: power, world, cast, arcs and style. Every page opens with suggestions that fit; keep, swap or change them. No AI needed.</li>
          <li><b>Genre and story cards:</b> pick a genre, then build your story by keeping cards you like. No AI needed.</li>
          <li><b>Quick start:</b> the brainstorm asks about everything else.</li>
        </ul>}
        {step.id === 'step.cards' && <StoryCards ctx={ctx} bp={bp} acts={lib.acts.filter((/** @type {any} */ a) => !a.more)} tags={tags} onChange={change} onDone={() => go(where.next)} />}

        {step.id === 'step.genre' && <>
          <label className="row setup-groups">Show
            <select aria-label="Show genres" value={group} onChange={e => setGroup(e.target.value)}>
              <option value="">All genres ({kind('genre').length})</option>
              {genreGroups(kind('genre')).map(g => <option key={g.id} value={g.id}>{g.title} ({g.count})</option>)}
            </select>
          </label>
          <SetupCards label="Genres, as many as you like" items={inGroup(kind('genre'), group, genreIds)} scores={scores.genre} selected={genreIds} multi
            onToggle={it => change(toggleGenre(bp, it, byId))} onFocusItem={setFocus} />
          {genreIds.length > 0 && <p className="small">Main genre: <b>{byId.get(genreIds[0])?.name}</b>{genreIds.length > 1 ? `, with ${genreIds.slice(1).map((/** @type {string} */ g) => byId.get(g)?.name).join(' and ')}` : ''}.</p>}
          <h3>How big is this story?</h3>
          <SetupCards label="Story size" items={kind('length')} scores={scores.length} selected={[bp.length.tier].filter(Boolean)}
            onToggle={it => change(pick(bp, step.id, it))} onFocusItem={setFocus} />
          {!bp.quick && bp.path !== 'cards' && !editing && genreIds.length > 0 && <div className="suggest-bar row wrap">
            <span className="grow small">In a hurry? Let the wizard suggest the whole story from its libraries, then change whatever you like. What you decided already stays.</span>
            <button disabled={!!filling} onClick={suggestAll}>{filling ? `Suggesting: ${filling}` : 'Suggest the whole story'}</button>
          </div>}
        </>}

        {suggests(step) && step.id !== 'step.arcs' && guided(bp) && <SuggestBar bp={bp} step={step} onAgain={again} onChange={change} />}

        {cardKind && step.id !== 'step.genre' && <>
          {cardKind === 'ladder' && bp.ladder && <SetupLadder bp={bp} lib={lib.parts.ladder} tags={tags} onChange={change} />}
          <Fold when={cardKind === 'ladder' && !!bp.ladder} title={`Start from a known ladder instead (${cards.length})`}>
          <SetupCards label={step.title} items={all === step.id ? cards : fits} scores={scores[cardKind]} selected={[chosen(bp, cardKind, step.id)].filter(Boolean)}
            onToggle={it => change(pick(bp, step.id, it))} onFocusItem={setFocus} />
          {fits.length < cards.length && <button className="link small" aria-expanded={all === step.id} onClick={() => setAll(all === step.id ? '' : step.id)}>{all === step.id ? 'Show only what fits best' : `Show all ${cards.length}`}</button>}
          </Fold>
          {cardKind === 'system' && chosenItem && <>
            <h3>Customize {chosenItem.name}</h3>
            <SetupSlots slots={chosenItem.slots} bp={bp} value={k => slotValue(bp, step.id, k)} onChange={(k, v) => change(setSlot(bp, step.id, k, v))} />
          </>}
          {cardKind === 'universe' && <UniverseDetails bp={bp} byId={byId} onChange={change} />}
          {TEMPLATE_KINDS.includes(cardKind) && chosenItem && <SetupTemplate key={chosenItem.id} bp={bp} kind={cardKind} step={step.id} item={chosenItem} byId={byId} notify={notify} onChange={change} onLibrary={reloadLibrary} />}
          {cardKind === 'length' && <LengthDetails bp={bp} byId={byId} warnings={chk?.warnings || []} onChange={change} />}
          {step.id === 'step.arcs' && <><h3>Arcs, in story order</h3>{guided(bp) && <SuggestBar bp={bp} step={step} onAgain={again} onChange={change} />}
            <SetupArcs ctx={ctx} bp={bp} byId={byId} arcs={kind('arc')} scores={scores.arc} families={lib.parts.families} tags={tags} onChange={change} /></>}
          <div className="row wrap">
            <button className="small" onClick={() => surprise(cardKind)}>Surprise me</button>
            <button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button>
          </div>
        </>}

        {step.id === 'step.people' && <>
          <SetupPeople bp={bp} byId={byId} kind={kind} scores={scores} onChange={change} onFocusItem={setFocus} psychPresets={lib.psychPresets || {}} />
          <div className="row wrap"><button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button></div>
        </>}

        {step.id === 'step.cast' && <SetupCast ctx={ctx} bp={bp} cast={lib.parts.cast} tags={tags} onChange={change} />}
        {decks.length > 0 && step.id !== 'step.cards' && <IdeaBoard key={step.id} ctx={ctx} bp={bp} decks={decks} tags={tags} onChange={change} />}

        {!cardKind && step.slots.length > 0 && <>
          <SetupSlots slots={step.slots} bp={bp} value={k => slotValue(bp, step.id, k)} onChange={(k, v) => change(setSlot(bp, step.id, k, v))} />
          <div className="row wrap"><button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button></div>
        </>}

        {!cardKind && !step.slots.length && !decks.length && !['step.start', 'step.genre', 'step.people', 'step.cards', 'step.review'].includes(step.id) && <div className="card inset">
          <p>The choices for this step arrive in a later update. For now the planner will ask about it.</p>
          <button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button>
        </div>}

        {step.id === 'step.review' && <SetupReview bp={bp} byId={byId} onSpark={t => change({ ...bp, spark: t }, false)} onChange={change} onStart={start} onRestore={() => change({ ...bp, dismissed: [] })} busy={ctx.job?.status === 'running'}
          changes={editing ? <SetupChanges bp={bp} base={base} byId={byId} busy={ctx.job?.status === 'running'} onApply={apply} onDiscard={discard} /> : null} />}

        <footer className="row setup-footer">
          {where.prev && <button onClick={() => go(where.prev)}>{backLabel(stepOf(where.prev))}</button>}
          <span className="grow" />
          {where.next && step.id !== 'step.start' && <button className={step.id === 'step.cards' ? '' : 'primary'} disabled={step.id === 'step.genre' && !genreIds.length} onClick={() => go(where.next)}>{nextLabel(stepOf(where.next))}</button>}
        </footer>
      </section>

      <aside className="setup-side" aria-label="Preview and advice">
        {(step.id === 'step.cards' || (step.id === 'step.review' && bp.cards?.length > 0)) && <StorySoFar bp={bp} acts={guided(bp) ? lib.acts : lib.acts.filter((/** @type {any} */ a) => !a.more)} tags={tags} onChange={change} onUndo={back} onOpen={deck => change({ ...bp, step: 'step.cards', deck }, false)} />}
        {step.id !== 'step.cards' && <CardPreview item={focus || byId.get(cardKind && step.id !== 'step.genre' ? chosen(bp, cardKind, step.id) : genreIds[0])} />}
        {chk?.updated?.length > 0 && <section className="setup-updated card inset" aria-label="Updated cards">
          <h3>Updated since you chose them</h3>
          <ul>{chk.updated.map((/** @type {any} */ u) => <li key={u.id}>{u.name} (version {u.from} → {u.to})</li>)}</ul>
          <p className="small">Your choices are kept as they are. Open a card to see what it offers now.</p>
          <button className="small" onClick={() => change(acceptUpdates(bp, chk.updated))}>OK, noted</button>
        </section>}
        <Warnings warnings={chk?.warnings || []} byId={byId} onDismiss={id => change({ ...bp, dismissed: [...bp.dismissed, id] })} onFix={it => change(pick(bp, `step.${it.kind}`, it))} />
      </aside>
    </div>
  );
}
