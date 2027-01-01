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
import SetupChange from './SetupChange.jsx';
import SetupRail from './SetupRail.jsx';
import IdeaBoard, { SuggestBar } from './IdeaBoard.jsx';
import { asked, asks, setPrice, suggestStep } from '../suggest.js';
import PowerPrice from './PowerPrice.jsx';
import { changedPages, dropHidden, own, refresh, settle, whatChanged } from '../storySoFar.js';
import { fits as fitsPrice } from '../storyCards.js';
import { BEGIN, begin, edited, genreFit, nextOpen, orderOf, passed, withFit } from '../setupOrder.js';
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
    if (suggests(step)) next = suggestStep(next, step, { lib, byId, scores: c.scores, tags: /** @type {string[]} */ (c.facts.story), basis: c.basis, rnd });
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
  const save = useMemo(() => debounce((/** @type {any} */ b) => call(editing ? 'blueprint.editSave' : 'blueprint.save', b), 400, { again: [1500, 4000, 10000], failed: e => notify(e.message, 'error') }), [notify, editing]);
  const byId = useMemo(() => new Map((lib?.items || []).map((/** @type {any} */ it) => [it.id, it])), [lib]);
  const kind = (/** @type {string} */ k) => (lib?.items || []).filter((/** @type {any} */ it) => it.kind === k);
  // after saving or deleting a template of the author's: the cards again, and the ids for picking the new one
  const reloadLibrary = () => call('blueprint.library').then(l => { setLib(l); return new Map(l.items.map((/** @type {any} */ it) => [it.id, it])); });

  useEffect(() => {
    Promise.all([call('blueprint.library'), /** @type {Promise<any>} */ (call(editing ? 'blueprint.editOpen' : 'blueprint.get'))]).then(([l, g]) => {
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
      const seen = guided(bp) && !editing && !filling ? dropHidden(bp, lib.steps, c.visibleSteps) : bp;
      let next = at ? preselect(seen, at, c.scores, byId) : seen;
      // the guided pages open with suggestions, once (ADR 122); a setup in use is only changed by the author
      if (at && guided(bp) && !editing && !filling && suggests(at) && !bp.suggested?.includes(at.id) && !bp.unresolved.includes(at.id)) next = suggestStep(next, at, { lib, byId, scores: c.scores, tags: /** @type {string[]} */ (c.facts.story), basis: c.basis, rnd: Math.random });
      if (next !== bp) { setBp(next); save(next); }
    }).catch(() => {});
    return () => { live = false; };
  }, [bp]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => save.close(), [save]);

  /** Every change goes through here: undo, save, and the advice refresh. */
  const change = (/** @type {any} */ next, /** @type {boolean} */ remember = true) => {
    if (next === bp) return;
    if (remember) undo.current.push(bp);
    setBp(next); save(next);
  };

  const steps = lib?.steps || [];
  const applies = chk?.visibleSteps || steps.filter((/** @type {any} */ s) => !s.showIf).map((/** @type {any} */ s) => s.id);
  const visible = orderOf(steps, bp).filter(id => applies.includes(id)).filter(id => (bp?.path === 'cards' ? CARDS.includes(id) : bp?.quick ? QUICK.includes(id) : id !== 'step.cards'));
  const step = steps.find((/** @type {any} */ s) => s.id === bp?.step) || steps[0];
  const where = nav(visible, step?.id);
  const stepOf = (/** @type {string | null} */ id) => steps.find((/** @type {any} */ s) => s.id === id) || null;
  const go = (/** @type {string | null} */ id) => { if (id) { change({ ...bp, step: id }, false); setFocus(null); } };
  /** A change by the author on this page: from now on it counts as answered (F2). */
  const edit = (/** @type {any} */ next) => { if (next !== bp && step) change(edited(own(bp, next, step.id), steps, step.id)); };
  // "Continue": the next page that is still open, in the author's order; on the short paths simply the next one
  const onward = bp && step ? (guided(bp) ? nextOpen(bp, steps, visible, step.id) : where.next) : null;
  const goOn = () => { if (onward && step) { change({ ...passed(bp, steps, step.id), step: onward }, false); setFocus(null); } };

  const back = () => { const prev = undo.current.undo(); if (prev) { setBp(prev); save(prev); } };

  useEffect(() => { heading.current?.focus(); }, [step?.id]);

  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape') { e.preventDefault(); save.flush(); onClose(); }
      else if (e.key === 'z' && command(e) && !typing(e.target)) { e.preventDefault(); back(); }
      else if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target)?.dataset?.card !== undefined && onward) { e.preventDefault(); goOn(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!lib || !bp || !step) return <div className="setup-sheet" role="dialog" aria-label="Story setup"><p className="muted">Loading the story setup…</p></div>;

  const fit = step.id === 'step.genre' ? genreFit(bp, lib) : [];
  const scores = chk?.scores || {}, tags = chk?.facts?.story || [], cx = { ...ctx, because: chk?.facts?.because };
  // pages filled before the story changed (F4, ADR 174); a setup in use is only changed by the author
  const old = guided(bp) && chk && !filling ? changedPages(bp, steps, chk.basis) : [], fresh = old.includes(step.id) ? whatChanged(bp.basis[step.id], chk.basis[step.id], byId) : '';
  const o = { lib, byId, scores, tags, basis: chk?.basis, rnd: Math.random };
  const genreIds = bp.genres.map((/** @type {any} */ g) => g.fromTemplate.id);
  const surprise = (/** @type {string} */ k) => {
    const pool = (scores[k] || []).filter((/** @type {any} */ s) => !s.conflicts.length && s.id !== chosen(bp, k, step.id));
    const weights = pool.map((/** @type {any} */ s) => Math.max(1, s.score + 3));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const hit = pool.find((/** @type {any} */ _s, /** @type {number} */ i) => (r -= weights[i]) < 0);
    if (hit) edit(pick(bp, step.id, byId.get(hit.id)));
  };
  const cardKind = step.pick.find((/** @type {string} */ k) => k in SLOT_OF);
  const chosenItem = cardKind ? byId.get(chosen(bp, cardKind, step.id)) : null;
  const cards = cardKind ? kind(cardKind) : [], fits = cardKind ? bestCards(cards.filter((/** @type {any} */ it) => fitsPrice(it, tags) || it.id === chosen(bp, cardKind, step.id)), scores[cardKind], [chosen(bp, cardKind, step.id)].filter(Boolean)) : [];
  const decks = (lib.acts || []).flatMap((/** @type {any} */ a) => a.decks).filter((/** @type {any} */ d) => step.decks.includes(d.id) && asks(bp, d.id)).sort((/** @type {any} */ a, /** @type {any} */ b) => step.decks.indexOf(a.id) - step.decks.indexOf(b.id));
  /** The answer changes the ladder and the cards at once; the question it opens gets its first ideas. */
  const price = (/** @type {string} */ answer) => {
    const t = [...tags.filter((/** @type {string} */ x) => !['cost', 'hard-wins'].includes(x)), ...(['sometimes', 'always'].includes(answer) ? ['cost'] : []), ...(answer === 'always' ? ['hard-wins'] : [])], next = setPrice(bp, answer, lib, { tags: t, rnd: Math.random });
    change(edited(guided(bp) && bp.suggested?.includes(step.id) ? suggestStep(next, step, { ...o, tags: t }) : next, steps, step.id));
  };
  const again = () => change(suggestStep(bp, step, o, true));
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
      <SetupRail steps={steps} visible={visible} bp={bp} current={step.id} guided={guided(bp)} old={old} onOpen={go} onChange={change} onClose={() => { save.flush(); onClose(); }} />

      <section className="setup-step">
        <p className="muted">{step.intro}</p>
        <h2 ref={heading} tabIndex={-1} className={step.id === 'step.cards' ? 'sr-only' : ''}>{step.question}</h2>

        {step.id === 'step.start' && <>
          <div className="setup-begin">
            {BEGIN.map(b => <button key={b.id} className={bp.begin === b.id ? 'on' : ''} aria-label={b.title} aria-describedby={`begin-${b.id}`} onClick={() => change(begin(bp, steps, b.id))}>
              <b>{b.title}</b><span id={`begin-${b.id}`} className="small">{b.text}</span>
            </button>)}
          </div>
          <p className="muted">That page opens first, and every page brings suggestions that fit what you have said so far. Keep, swap or change them. No AI needed.</p>
          <h3>Or the short way</h3>
          <div className="row wrap">
            <button onClick={() => change({ ...bp, quick: false, path: 'cards', step: 'step.genre' })}>Genre and story cards</button>
            <button onClick={() => change({ ...bp, quick: true, path: undefined, step: 'step.genre' })}>Quick start: genre and size only</button>
          </div>
          <p className="muted small">Story cards: pick a genre, then keep the cards you like. Quick start: the brainstorm asks about everything else.</p>
        </>}
        {step.id === 'step.cards' && <StoryCards ctx={ctx} bp={bp} acts={asked(bp, lib.acts.filter((/** @type {any} */ a) => !a.more))} tags={tags} onChange={change} onPrice={price} feel={lib.parts.feel} onDone={() => go(where.next)} />}

        {step.id === 'step.genre' && <>
          <label className="row setup-groups">Show
            <select aria-label="Show genres" value={group} onChange={e => setGroup(e.target.value)}>
              <option value="">All genres ({kind('genre').length})</option>
              {genreGroups(kind('genre')).map(g => <option key={g.id} value={g.id}>{g.title} ({g.count})</option>)}
            </select>
          </label>
          {fit.length > 0 && <p className="small">The genres on top fit what you have kept so far.</p>}
          <SetupCards label="Genres, as many as you like" items={inGroup(kind('genre'), group, genreIds)} scores={withFit(scores.genre || [], fit, bp)} selected={genreIds} multi
            onToggle={it => edit(toggleGenre(bp, it, byId))} onFocusItem={setFocus} />
          {genreIds.length > 0 && <p className="small">Main genre: <b>{byId.get(genreIds[0])?.name}</b>{genreIds.length > 1 ? `, with ${genreIds.slice(1).map((/** @type {string} */ g) => byId.get(g)?.name).join(' and ')}` : ''}.</p>}
          <h3>How big is this story?</h3>
          <SetupCards label="Story size" items={kind('length')} scores={scores.length} selected={[bp.length.tier].filter(Boolean)}
            onToggle={it => edit(pick(bp, step.id, it))} onFocusItem={setFocus} />
          {!bp.quick && bp.path !== 'cards' && !editing && genreIds.length > 0 && <div className="suggest-bar row wrap">
            <span className="grow small">In a hurry? Let the wizard suggest the whole story from its libraries, then change whatever you like. What you decided already stays.</span>
            <button disabled={!!filling} onClick={suggestAll}>{filling ? `Suggesting: ${filling}` : 'Suggest the whole story'}</button>
          </div>}
        </>}

        {old.includes(step.id) && <div className="suggest-bar row wrap story-changed" role="status">
          <span className="grow"><b>Your story changed. New suggestions?</b> <span className="small">{fresh ? `${fresh.charAt(0).toUpperCase()}${fresh.slice(1)}. ` : ''}What you kept or wrote stays as it is.</span></span>
          <button className="primary" onClick={() => change(refresh(bp, step, o))}>New suggestions</button>
          <button onClick={() => change(settle(bp, step.id, chk.basis))}>Leave them</button>
        </div>}
        {suggests(step) && step.id !== 'step.arcs' && guided(bp) && <SuggestBar bp={bp} step={step} onAgain={again} onChange={edit} />}

        {step.decks.includes('world-cost') && <PowerPrice value={bp.powerCost || ''} onChange={price} />}

        {cardKind && step.id !== 'step.genre' && <>
          {cardKind === 'ladder' && bp.ladder && <SetupLadder bp={bp} lib={lib.parts.ladder} tags={tags} onChange={edit} />}
          <Fold when={cardKind === 'ladder' && !!bp.ladder} title={`Start from a known ladder instead (${cards.length})`}>
          <SetupCards label={step.title} items={all === step.id ? cards : fits} scores={scores[cardKind]} selected={[chosen(bp, cardKind, step.id)].filter(Boolean)}
            onToggle={it => edit(pick(bp, step.id, it))} onFocusItem={setFocus} />
          {fits.length < cards.length && <button className="link small" aria-expanded={all === step.id} onClick={() => setAll(all === step.id ? '' : step.id)}>{all === step.id ? 'Show only what fits best' : `Show all ${cards.length}`}</button>}
          </Fold>
          {cardKind === 'system' && chosenItem && <>
            <h3>Customize {chosenItem.name}</h3>
            <SetupSlots slots={chosenItem.slots} bp={bp} value={k => slotValue(bp, step.id, k)} onChange={(k, v) => edit(setSlot(bp, step.id, k, v))} />
          </>}
          {cardKind === 'universe' && <UniverseDetails bp={bp} byId={byId} onChange={edit} />}
          {TEMPLATE_KINDS.includes(cardKind) && chosenItem && <SetupTemplate key={chosenItem.id} bp={bp} kind={cardKind} step={step.id} item={chosenItem} byId={byId} notify={notify} onChange={edit} onLibrary={reloadLibrary} />}
          {cardKind === 'length' && <LengthDetails bp={bp} byId={byId} warnings={chk?.warnings || []} onChange={edit} />}
          {step.id === 'step.arcs' && <><h3>Arcs, in story order</h3>{guided(bp) && <SuggestBar bp={bp} step={step} onAgain={again} onChange={edit} />}
            <SetupArcs ctx={cx} bp={bp} byId={byId} arcs={kind('arc')} scores={scores.arc} families={lib.parts.families} beats={lib.parts.character.beats} tags={tags} onChange={edit} /></>}
          <div className="row wrap">
            <button className="small" onClick={() => surprise(cardKind)}>Surprise me</button>
            <button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button>
          </div>
        </>}

        {step.id === 'step.people' && <>
          <SetupPeople bp={bp} byId={byId} kind={kind} scores={scores} onChange={edit} onFocusItem={setFocus} psychPresets={lib.psychPresets || {}} />
          <div className="row wrap"><button className="small" disabled={bp.unresolved.includes(step.id)} onClick={() => change(leaveOpen(bp, step.id))}>Let the brainstorm decide</button></div>
        </>}

        {step.id === 'step.cast' && <SetupCast ctx={cx} bp={bp} cast={lib.parts.cast} byId={byId} character={lib.parts.character} tags={tags} onChange={edit} />}
        {step.id === 'step.hero' && <SetupChange ctx={cx} bp={bp} who="hero" byId={byId} parts={lib.parts.character} tags={tags} onChange={edit} />}
        {decks.length > 0 && step.id !== 'step.cards' && <IdeaBoard key={step.id} ctx={cx} bp={bp} decks={decks} tags={tags} feel={lib.parts.feel} onChange={edit} />}

        {!cardKind && step.slots.length > 0 && <>
          <SetupSlots slots={step.slots} bp={bp} value={k => slotValue(bp, step.id, k)} onChange={(k, v) => edit(setSlot(bp, step.id, k, v))} />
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
          {onward && step.id !== 'step.start' && <button className={step.id === 'step.cards' ? '' : 'primary'} disabled={!guided(bp) && step.id === 'step.genre' && !genreIds.length} onClick={goOn}>{nextLabel(stepOf(onward))}</button>}
        </footer>
      </section>

      <aside className="setup-side" aria-label="Preview and advice">
        {(step.id === 'step.cards' || (step.id === 'step.review' && bp.cards?.length > 0)) && <StorySoFar bp={bp} acts={asked(bp, guided(bp) ? lib.acts : lib.acts.filter((/** @type {any} */ a) => !a.more))} tags={tags} onChange={change} onUndo={back} onOpen={deck => change({ ...bp, step: 'step.cards', deck }, false)} />}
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
