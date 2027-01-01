import { useEffect, useMemo, useRef, useState } from 'react';
import { asButton } from '../keyboard.js';
import { call, streamCall, fmt, ago } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import { useJobDone } from '../useJobDone.js';
import { forgetGone } from '../forget.js';
import DraftReview from './DraftReview.jsx';
import ChapterRevision from './ChapterRevision.jsx';
import { flushAll } from '../flush.js';
import LongList from './LongList.jsx';
import StatHistory from './StatHistory.jsx';
import { ContinuityBox } from './ContinuityPanels.jsx';
import ChangeList, { taken } from './ChangeList.jsx';
import { changesOf, diffBlocks, diffCount, foldRows, sideBySide, withChanges } from '../diff.js';
import { ChapterDoor, Door } from './Door.jsx';
import { useAsked } from '../askPage.js';
import { styleGroups } from '../styleOrder.js';

let shownDraft = '';   // the draft job whose review was opened: the panel is built anew at every visit and would open it again

// ---------- Write next chapter (pipeline) ----------
/**
 * Who writes and who plans the scenes (author's list 2026-12-14, ADR 037): picked once here, used by "Write chapter",
 * "Write several" and the overnight run. Claude writes whole chapters itself; a local writer (Ollama or KoboldCpp)
 * writes beat by beat from scene cards that Claude or a local model plans, and every draft waits for review.
 */
function WhoWrites({ ctx }) {
  const { settings, saveSettings, ai } = ctx;
  const claudeOk = !!ai?.claude?.loggedIn;
  const mode = writeMode(settings, ai);
  const models = ai?.ollama?.models || [];
  const kobold = settings.writerBackend === 'koboldcpp';
  const writer = kobold ? `KoboldCpp${settings.koboldModel ? ` (${settings.koboldModel.split(/[\\/]/).pop().replace(/^sha256-.*/, 'an Ollama model')})` : ''}` : (settings.ollamaModel || 'no model picked yet');
  const dirValue = settings.director === 'claude' ? 'claude' : settings.director === 'local' ? (settings.directorModel || '') : (settings.backend === 'ollama' ? '' : 'claude');
  const setDirector = v => saveSettings(v === 'claude' ? { director: 'claude' } : { director: 'local', directorModel: v });
  return (
    <div className="who-writes" data-tour="who-writes">
      <label>Who writes
        <select value={mode} onChange={e => saveSettings({ writeWith: e.target.value })} aria-label="Who writes the chapter">
          <option value="claude" disabled={!claudeOk}>Claude writes the whole chapter{claudeOk ? '' : ' (sign in first)'}</option>
          <option value="local">Your local writer: {writer}</option>
        </select>
      </label>
      {mode === 'local' && <label>Who plans the scenes
        <select value={dirValue} onChange={e => setDirector(e.target.value)} aria-label="Who plans the scenes">
          <option value="claude" disabled={!claudeOk}>Claude{claudeOk ? '' : ' (sign in first)'}</option>
          <option value="">The same local model{kobold ? ' as Ollama’s writer' : ''} ({settings.ollamaModel || 'none'})</option>
          {kobold && <option value="koboldcpp">KoboldCpp’s model (no switching)</option>}
          {models.filter(m => m !== settings.ollamaModel).map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>}
      {mode === 'local' && <p className="muted small">{dirValue === 'claude' ? 'Claude plans the scene cards; it never sees the prose.' : 'Everything stays on this PC.'} {(dirValue && dirValue !== 'claude' && dirValue !== 'koboldcpp') || (kobold && dirValue !== 'koboldcpp' && dirValue !== 'claude') ? 'The planner and the writer are different models: Inkwright swaps them on the graphics card (a few seconds each time).' : ''} You review every draft before it becomes a chapter.</p>}
    </div>
  );
}

/** 'claude' or 'local': the author's pick, or Claude when signed in and the backend is Claude. */
function writeMode(settings, ai) {
  if (CLAUDE_ONLY) return 'claude';
  if (settings.writeWith === 'local') return 'local';
  if (settings.writeWith === 'claude' && ai?.claude?.loggedIn !== false) return 'claude';
  return settings.backend === 'ollama' || ai?.claude?.loggedIn === false ? 'local' : 'claude';
}

export function WriteNextPanel({ ctx, rel }) {
  const { job, notify, novel, settings, ai } = ctx;
  const mode = writeMode(settings, ai);
  const [kind, setKind] = useState('auto');
  const [extra, setExtra] = useState('');
  const [many, setMany] = useState(() => Math.max(2, Math.min(20, Number(localStorage.getItem('write.many')) || 3)));
  const [next, setNext] = useState(null);
  const [log, setLog] = useState([]);
  const running = job?.status === 'running';
  useEffect(() => { call('write.next', kind).then(setNext).catch(() => setNext(null)); call('write.log').then(setLog); }, [kind, novel.chapters.length]);
  const start = loop => call(loop ? 'write.loop' : 'write.chapter', { kind, extra }).then(() => setExtra('')).catch(e => notify(e.message, 'error'));
  // several chapters in a row (author, 2026-12-23): Claude writes and saves them; the local writer drafts them for review
  const several = () => { localStorage.setItem('write.many', String(many));
    return (mode === 'local' ? call('night.start', { chapters: many, note: extra, tempLimit: settings.nightTempLimit || 83, clips: false }) : call('write.loop', { kind, extra, chapters: many })).then(() => setExtra('')).catch(e => notify(e.message, 'error')); };
  const [drafts, setDrafts] = useState([]);
  const [review, setReview] = useState(null);
  const [revisions, setRevisions] = useState(/** @type {string[]} */ ([]));   // chapters whose revision waits (ADR 168)
  const [revising, setRevising] = useState('');
  useAsked('write/draft', true, a => { if (a.draft) setReview(a.draft); else setRevising(a.revision); });
  const loadRevisions = () => call('revise.waiting').then(setRevisions).catch(() => setRevisions([]));
  useEffect(() => { loadRevisions(); }, [novel]);
  const titleOf = p => novel.chapters.find(c => c.path === p)?.title || p.split('/').pop().replace(/\.md$/i, '');
  // It opens by itself only while the author looks at that chapter and is not typing: the keys would answer yes or no.
  useJobDone(job, 'revise', done => {
    loadRevisions();
    if (done.status !== 'done') return;
    const kept = done.result?.kept;
    if (kept) notify(`“${titleOf(done.result.file)}”: ${kept}`, 'warn');
    if (!done.result?.changed) { if (!kept) notify(`Nothing to change in “${titleOf(done.result?.file || '')}”.`, 'ok'); }
    else if (done.result.file === rel && !document.querySelector('.modal') && !document.activeElement?.closest('input, textarea, select, [contenteditable="true"]')) setRevising(rel);
    else notify(`The revision of “${titleOf(done.result.file)}” is ready. It waits in Write next.`, 'ok');
  }, { where: novel.root });
  const loadDrafts = () => call('draft.list').then(setDrafts).catch(() => setDrafts([]));
  useEffect(() => { if (!running) loadDrafts(); }, [running, novel.chapters.length]);
  const draft = () => call('draft.start', { note: extra }).then(() => setExtra('')).catch(e => notify(e.message, 'error'));
  // a finished local draft opens its review right away, or when the author comes back to it; once, and only while it is there
  useEffect(() => {
    if (job?.kind !== 'draft' || job.status !== 'done' || !job.result?.draft || shownDraft === job.id) return;
    let left = false;   // the author went to another page before the answer: then the next visit shows it
    call('draft.list').then(l => { if (left) return; shownDraft = job.id; if (l.some(d => d.id === job.result.draft)) setReview(job.result.draft); }).catch(() => {});
    return () => { left = true; };
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  // brainstorm entries not yet checked against the rules (HANDOFF 2.2c: before "Write next chapter" uses them)
  const [unchecked, setUnchecked] = useState(0);
  useEffect(() => { call('reconcile.state').then(r => setUnchecked(r?.pending || 0)).catch(() => setUnchecked(0)); }, [novel.root]);

  return (
    <div className="panel">
      <h3>Write the next chapter</h3>
      {unchecked > 0 && <p className="warn small">{unchecked} new plan {unchecked === 1 ? 'entry was' : 'entries were'} brainstormed without your rules. <button className="link" onClick={() => ctx.setView('plan')}>Check them in Plan</button> before the writer uses {unchecked === 1 ? 'it' : 'them'}.</p>}
      {!novel.hasBible && <p className="warn">Plan the novel first (or add a Story Bible.md), so the writer knows your story.</p>}
      {next && <div className="next-info">
        <b>{next.label}</b>
        <p className="muted">{next.reason}</p>
        {next.card && <p><span className="tag">{next.card.outline ? 'story outline' : 'plan card'}</span> {next.card.title}{next.card.synopsis ? ` — ${next.card.synopsis}` : ''}</p>}
        {!next.card && !next.interlude && <p className="small">No chapter card left. <button className="link" onClick={() => ctx.setView('outline')}>Work out a story outline</button> to plan every chapter to the end.</p>}
        {(next.notes || []).map((m, i) => <p key={i} className="warn small">{m}{next.stale > 0 && /chapter log/.test(m) && <> <button className="link" onClick={() => forgetGone(ctx, () => { call('write.next', kind).then(setNext); call('write.log').then(setLog); })}>Forget the deleted chapters…</button></>}</p>)}
        <p className="muted small">Allowed endings: {next.allowed.join(', ')}</p>
      </div>}
      {!CLAUDE_ONLY && <WhoWrites ctx={ctx} />}
      {mode === 'claude' && <label>Kind
        <select value={kind} onChange={e => setKind(e.target.value)}>
          <option value="auto">Automatic (main chapter, or an interlude when due)</option>
          <option value="main">Main chapter</option>
          <option value="interlude">Interlude (another POV)</option>
        </select>
      </label>}
      <label>Note for this chapter (optional)<textarea rows={4} value={extra} onChange={e => setExtra(e.target.value)} placeholder="e.g. She finally confronts her brother; keep the fight short and ugly." /></label>
      <div className="row wrap">
        <button className="primary" disabled={running || !novel.hasBible} onClick={() => (mode === 'local' ? draft() : start(false))}>Write chapter</button>
        <span className="write-many"><button disabled={running || !novel.hasBible} onClick={several} title={mode === 'local' ? 'The local writer drafts them one after the other; each waits for your review. The note goes to every chapter.' : 'Claude writes and saves them one after the other. The note is for the first one.'}>Write {many} chapters</button>
          <input type="number" min={2} max={20} value={many} aria-label="How many chapters to write" title="How many chapters" onChange={e => setMany(Math.max(2, Math.min(20, Number(e.target.value) || 2)))} /></span>
        {mode === 'claude' && <button disabled={running || !novel.hasBible} onClick={() => start(true)} title="Keeps writing chapters until you stop it. Keeps the PC awake.">Auto-write…</button>}
        {rel && !settings.pointOut && <button disabled={running || revisions.includes(rel)} onClick={() => flushAll().then(() => call('write.revise', rel, extra)).catch(e => notify(e.message, 'error'))} title={revisions.includes(rel) ? 'A revision of this chapter is waiting for you. Decide about it first.' : 'Revises the open chapter scene by scene against the style rules. You say yes or no to each change.'}>Revise open chapter</button>}
      </div>
      {revisions.length > 0 && <div className="revisions">
        <h4>Revisions waiting for you</h4>
        {revisions.map(p => <div key={p} className="row small"><span className="grow"><b>{titleOf(p)}</b></span><button aria-label={`Look at the changes in ${titleOf(p)}`} onClick={() => setRevising(p)}>Look at the changes</button></div>)}
      </div>}
      {revising && <ChapterRevision key={revising} ctx={ctx} rel={revising} title={titleOf(revising)} onClose={() => { setRevising(''); loadRevisions(); }} />}
      {(!CLAUDE_ONLY || drafts.length > 0) && <div className="local-draft" data-tour="local-draft">
        {mode === 'local' || CLAUDE_ONLY ? <h4>Drafts waiting for you</h4> : <>
          <h4>Or let your local model write</h4>
          <p className="muted small">The local writer writes the prose part by part from scene cards; you review every part before it becomes a chapter.</p>
          <button disabled={running || !novel.hasBible} onClick={draft}>Draft with the local writer</button>
        </>}
        {mode === 'local' && !drafts.length && <p className="muted small">None. “Write chapter” makes one; it opens for review when it is ready.</p>}
        {drafts.length > 1 && <p className="muted small">Take them from the top: each one goes on from the one above it.</p>}
        {drafts.map(dr => <div key={dr.id} className="row small"><span className="grow">Draft: <b>{dr.title}</b> · {fmt(dr.words)} words{dr.pending ? ` · ${dr.pending} to decide` : ''}</span><button onClick={() => setReview(dr.id)}>Review</button></div>)}
        {!CLAUDE_ONLY && <OvernightBox ctx={ctx} disabled={!novel.hasBible} />}
      </div>}
      {review && <DraftReview id={review} ctx={ctx} onClose={() => { setReview(null); loadDrafts(); }} />}
      <p className="muted small">{mode === 'claude' ? 'Plan → write scene by scene → anti-AI style revision → length fix → continuity pass (chapter log, ledger, roadmap proposals, flags). Every step is saved in History.' : 'Scene cards (following the next card of your chapter plan) → the local writer writes each scene in short beats → you accept or reject each part → it becomes a chapter.'}</p>
      {log.length > 0 && <details><summary>Chapter log ({log.length})</summary><LongList items={log.slice().reverse()} first={20}>{e => <div key={e.path + e.number} className="log-entry"><b><ChapterDoor path={e.path}>Ch {e.number} – {e.title}</ChapterDoor></b> <span className="muted small">{fmt(e.words)} w · {e.ending}</span><p className="small">{e.summary}</p>{e.openThreads && <p className="small muted">Open: {e.openThreads}</p>}</div>}</LongList></details>}
      <ContinuityBox ctx={ctx} rel={rel} />
      <LedgerBox ctx={ctx} />
    </div>
  );
}

/** Overnight run (M10): several chapters drafted in a row while you sleep, each waiting for your review. */
function OvernightBox({ ctx, disabled }) {
  const { job, notify, settings, saveSettings } = ctx;
  const claudePlans = settings?.director === 'claude' || (settings?.director !== 'local' && settings?.backend !== 'ollama');
  const [st, setSt] = useState(null);
  const [chapters, setChapters] = useState(3);
  const [note, setNote] = useState('');
  const [limit, setLimit] = useState(settings?.nightTempLimit || 83);
  const [clips, setClips] = useState(false);
  const load = () => call('night.state').then(setSt).catch(() => setSt(null));
  useEffect(() => { load(); }, [job?.status, job?.id, ctx.novel.root]);
  const running = st?.running || (job?.kind === 'overnight' && job.status === 'running');
  const busy = job?.status === 'running';
  const r = st?.run;
  return (
    <details className="overnight" data-tour="overnight" open={running || st?.resumable || undefined}>
      <summary>Write several chapters (overnight)</summary>
      <p className="muted small">The local writer drafts several chapters in a row, one plan card after another, each waiting for your review. It starts right away; leave the PC on overnight. It keeps the PC awake, pauses when the graphics card gets too hot, and carries on after a crash or a Windows restart once Inkwright is open again.</p>
      {running ? <>
        <p><b>Running:</b> {r ? `${r.done.length} of ${r.chapters} chapters drafted` : 'starting'}{r?.status === 'paused' ? ' · paused (graphics card too hot)' : job?.waiting ? ' · waiting for Claude’s usage limit to reset' : ''}</p>
        <button onClick={() => call('night.stop').then(load).catch(e => notify(e.message, 'error'))}>Stop the overnight run</button>
      </> : <>
        {st?.resumable && <p className="warn small">The last overnight run stopped early ({r.done.length} of {r.chapters} chapters). <button className="link" disabled={busy} onClick={() => call('night.resume').catch(e => notify(e.message, 'error'))}>Continue it</button> · <button className="link" onClick={() => call('night.stop').then(load)}>Forget it</button></p>}
        {r && !st?.resumable && r.status !== 'running' && <p className="muted small">Last run: {r.status === 'done' ? 'finished' : r.status}, {r.done.length} of {r.chapters} chapters drafted{r.events?.length ? ` · ${r.events.at(-1).msg}` : ''}.</p>}
        <div className="grid2">
          <label>Chapters<input type="number" min={1} max={20} value={chapters} onChange={e => setChapters(Number(e.target.value) || 1)} aria-label="Chapters to draft overnight" /></label>
          <label>Pause above (°C)<input type="number" min={60} max={95} value={limit} onChange={e => setLimit(Number(e.target.value) || 83)} aria-label="GPU temperature limit" /></label>
        </div>
        <label>Note for every chapter of this run (optional; for one chapter use “Write chapter”)<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} aria-label="Overnight note" /></label>
        {claudePlans && <label>If Claude’s usage limit is reached<select value={settings?.claudeLimit || 'wait'} onChange={e => saveSettings({ claudeLimit: e.target.value })}>
          <option value="wait">Wait until it resets</option>
          <option value="local">Let my local model plan the rest</option>
        </select></label>}
        <label className="row small"><input type="checkbox" checked={clips} onChange={e => setClips(e.target.checked)} />Then make the queued clips (Images › Clips)</label>
        <button disabled={disabled || busy} onClick={() => call('night.start', { chapters, note, tempLimit: limit, clips }).then(load).catch(e => notify(e.message, 'error'))}>Start overnight run</button>
      </>}
    </details>
  );
}

/** @param {{ ctx: any }} props */
function LedgerBox({ ctx }) {
  const [l, setL] = useState(null);
  const [edit, setEdit] = useState(null);
  const [past, setPast] = useState(false);
  useEffect(() => { call('write.ledger').then(setL); }, [ctx.novel.chapters.length]);
  if (!l || (!Object.keys(l.current || {}).length && !edit)) return <details data-tour="ledger"><summary>Progression ledger</summary><p className="muted small">Nothing tracked yet. Tracked numbers (level, XP, gold…) come from planning, or add them here.</p><button className="link" onClick={() => setEdit(JSON.stringify(l || { current: {}, perChapter: [], items: [] }, null, 2))}>Edit as JSON</button></details>;
  return (
    <details data-tour="ledger">
      <summary>Progression ledger</summary>
      {edit != null ? <>
        <textarea className="mono" rows={12} value={edit} onChange={e => setEdit(e.target.value)} />
        <div className="row"><button className="primary" onClick={() => { try { call('write.ledger', JSON.parse(edit)).then(x => { setL(x); setEdit(null); }); } catch (e) { ctx.notify('That isn’t valid JSON: ' + e.message, 'error'); } }}>Save</button><button onClick={() => setEdit(null)}>Cancel</button></div>
      </> : <>
        <table className="ledger"><tbody>{Object.entries(l.current).map(([who, s]) => <tr key={who}><th><Door name={who} /></th><td>{Object.entries(s).map(([k, v]) => `${k} ${v}`).join(' · ')}</td></tr>)}</tbody></table>
        {l.items?.length > 0 && <p className="small">{l.items.slice(-8).map((i, k) => <span key={k}>{k > 0 && '; '}<Door name={i.who} />: {i.item}</span>)}</p>}
        <p><button onClick={() => setPast(true)}>Stat history…</button> <button className="link" onClick={() => setEdit(JSON.stringify(l, null, 2))}>Fix a number</button></p>
        {past && <StatHistory ctx={ctx} onClose={() => setPast(false)} />}
      </>}
    </details>
  );
}

// ---------- Style flags for the open chapter ----------
export function StylePanel({ flags, lintIssues, stats, prose, onPick, onFix, onIgnore, enabled, setEnabled }) {
  return (
    <div className="panel">
      <div className="row"><h3>Style</h3><span className="grow" /><label className="check"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Highlight</label></div>
      {stats && <div className="stats-mini">
        <span>{fmt(stats.words)} words</span><span>{stats.readingMinutes} min read</span><span>⌀ sentence {stats.avgSentence}{stats.targets.sentenceMin ? ` (aim ${stats.targets.sentenceMin}–${stats.targets.sentenceMax})` : ''}</span>
        <span>one-liners {stats.oneLinerShare}%{stats.targets.oneLinerMin ? ` (aim ${stats.targets.oneLinerMin}–${stats.targets.oneLinerMax})` : ''}</span><span>dialogue {stats.dialogueShare}%</span>
      </div>}
      <ProseCheck p={prose} />
      {!flags.length && <p className="muted">No style flags. Nice.</p>}
      {styleGroups(flags).map(({ title: cat, flags: fs, first }) => (
        <details key={cat} open={first}>
          <summary>{cat} <span className="muted">({fs.length})</span></summary>
          {fs.map(f => (
            <div key={f.id} className={`flag-item ${f.cls || ''}`} {...asButton} onClick={() => onPick(f)}>
              <div><b>{f.excerpt.length > 60 ? f.excerpt.slice(0, 60) + '…' : f.excerpt}</b>{f.replace != null && <> → <b className="ok">{f.replace}</b></>}</div>
              <div className="small muted">{f.message}</div>
              {f.check && <div className="row small">
                {f.replace != null && <button className="link" onClick={e => { e.stopPropagation(); onFix(f); }}>Fix</button>}
                <button className="link" onClick={e => { e.stopPropagation(); onIgnore(f, false); }}>Ignore</button>
                <button className="link" title="Never flag this text again in this novel. You can take it back in Style & voice › Style checks." onClick={e => { e.stopPropagation(); onIgnore(f, true); }}>Never here</button>
              </div>}
            </div>
          ))}
        </details>
      ))}
      {lintIssues?.length > 0 && <details><summary>Anti-AI check <span className="muted">({lintIssues.length})</span></summary>{lintIssues.map((i, k) => <div key={k} className="flag-item" {...asButton} onClick={() => i.index >= 0 && onPick({ index: i.index, length: (i.detail || '').length || 8 })}><b>{i.rule}</b> <span className="muted">{i.detail}</span>{i.excerpt && <div className="small">{i.excerpt}</div>}</div>)}</details>}
    </div>
  );
}

/** The chapter's prose-eval numbers (the same metrics as the bake-off and the CI harness; ADR 012). */
function ProseCheck({ p }) {
  if (!p || !p.words) return <p className="muted small" data-tour="prose-check">Prose check: open a chapter with text.</p>;
  const items = [...p.slopPhrases.map(h => `“${h.phrase}”${h.count > 1 ? ` ×${h.count}` : ''}`), ...p.slopWords.map(w => `${w.word}${w.count > 1 ? ` ×${w.count}` : ''}`)];
  return (
    <details className="prose-check" data-tour="prose-check" open={p.flags.length > 0}>
      <summary>Prose check <span className={p.flags.length ? 'warn' : 'ok'}>{p.flags.length ? p.flags.join(', ') : 'fine'}</span></summary>
      <div className="stats-mini">
        <span title="Typical AI words and phrases per 1,000 words (60% words, 25% “not X, but Y”, 15% phrases). Under 8 is fine.">slop score {p.slopScore}</span>
        <span title="Share of four-word sequences that repeat. Over 0.08 reads as looping.">repeats {p.rep4}</span>
        <span>“not X, but Y” {p.notXbutY}×</span>
      </div>
      {items.length > 0 && <p className="small muted">Found: {items.join(', ')}</p>}
    </details>
  );
}

// ---------- Notes on passages ----------
export function NotesPanel({ ctx, rel, onPick, getSelection }) {
  const [list, setList] = useState([]);
  const [text, setText] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [marked, setMarked] = useState(null);   // the story moment just made: { rel, title, people, place }
  const load = () => call('novel.annotations', rel).then(setList);
  useEffect(() => {
    if (!rel) return undefined;
    let here = true;   // a late answer about the chapter before must not put its notes under this one
    call('novel.annotations', rel).then(l => { if (here) setList(l); });
    return () => { here = false; };
  }, [rel]);
  const add = async () => {
    const q = getSelection();
    if (!text.trim()) return;
    setList(await call('novel.annotate', rel, q || '', text.trim()));
    setText('');
  };
  const mark = async () => {
    try { setMarked({ rel, ...await call('roadmap.moment', { chapter: rel, words: text, quote: getSelection() || '' }) }); setText(''); } catch (e) { ctx.notify(e.message, 'error'); }
  };
  const shown = list.filter(a => showResolved || !a.resolved);
  return (
    <div className="panel">
      <h3>Notes</h3>
      <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Select a passage, then write a note about it (or a general note for this chapter)." />
      <div className="row"><button onClick={add} disabled={!text.trim() || !rel}>Add note</button>
        <button onClick={mark} disabled={!text.trim() || !rel} title={`Puts what you wrote on the Roadmap as an event of this chapter.${CLAUDE_ONLY ? '' : ' Images can paint it.'} Name who is in it and where.`}>Story moment</button></div>
      {marked && marked.rel === rel && <p className="muted small" role="status">“{marked.title}”{marked.people.length ? ` with ${marked.people.join(', ')}` : ''}{marked.place ? ` at ${marked.place}` : ''} is on the Roadmap now{CLAUDE_ONLY ? '.' : ctx.novel?.mature?.[rel] === 'sexual' ? '. Images makes no picture of it, because this chapter is marked explicit.' : ', and Images can paint it.'}</p>}
      <label className="check small"><input type="checkbox" checked={showResolved} onChange={e => setShowResolved(e.target.checked)} /> Show resolved</label>
      {shown.map(a => (
        <div key={a.id} className={`note-item ${a.resolved ? 'resolved' : ''}`} {...asButton} onClick={() => a.anchor?.quote && onPick(a.anchor.quote)}>
          {a.anchor?.quote && <blockquote>{a.anchor.quote.slice(0, 140)}</blockquote>}
          <p>{a.note}</p>
          <div className="row small"><span className="muted">{ago(a.created)}</span><span className="grow" />
            <button className="link" onClick={e => { e.stopPropagation(); call('novel.resolveNote', a.id, !a.resolved).then(load); }}>{a.resolved ? 'Reopen' : 'Resolve'}</button>
            <button className="link" onClick={e => { e.stopPropagation(); call('novel.deleteNote', a.id).then(load); }}>Delete</button></div>
        </div>
      ))}
      {!shown.length && <p className="muted small">No open notes. Flags from the continuity pass land here.</p>}
    </div>
  );
}

// ---------- History ----------
export function HistoryPanel({ ctx, rel, stamp, onRestored }) {
  const [list, setList] = useState([]);
  const [preview, setPreview] = useState(null);
  const [merge, setMerge] = useState(null);       // a three-way merge waiting for the author (ADR 041)
  const [merging, setMerging] = useState(false);
  useEffect(() => { if (rel) { call('novel.history', rel).then(setList); call('merge.pending', rel).then(setMerge).catch(() => setMerge(null)); } }, [rel, ctx.job?.status, stamp]);
  // Side by side (ADR 040): the older text on the left, the newer on the right.
  const olderThan = v => list[list.findIndex(x => x.id === v.id) + 1] || null;   // the list is newest first
  const compare = async (p, mode) => {
    try {
      if (mode === 'text') return setPreview({ ...p, mode });
      if (mode === 'now') { const now = await call('novel.read', p.v.path); return setPreview({ ...p, mode, left: { label: new Date(p.v.date).toLocaleString(), text: p.t }, right: { label: 'Now', text: now } }); }
      const o = olderThan(p.v); if (!o) return;
      const t = await call('novel.version', o.id);
      setPreview({ ...p, mode, left: { label: new Date(o.date).toLocaleString(), text: t || '' }, right: { label: new Date(p.v.date).toLocaleString(), text: p.t } });
    } catch (e) { ctx.notify(e.message, 'error'); }
  };
  const KIND = { edit: 'You', claude: 'AI', external: 'Outside', baseline: 'First version', restore: 'Restored', rename: 'Renamed', delete: 'Deleted', planning: 'Planning', conflict: 'Conflict', merge: 'Merged', builders: 'Exported' };
  return (
    <div className="panel">
      <h3>History</h3>
      {merge && <div className="merge-waiting" data-tour="merge-open"><p className="small"><b>Merge waiting.</b> This chapter was changed outside Inkwright while you typed, and {merge.conflicts === 1 ? 'one paragraph was' : `${merge.conflicts} paragraphs were`} changed on both sides.</p><button className="primary small" onClick={() => setMerging(true)}>Merge…</button></div>}
      {merging && merge && <MergeDialog ctx={ctx} merge={merge} onClose={() => setMerging(false)} onDone={() => { setMerging(false); setMerge(null); onRestored(); }} />}
      {list.map(v => (
        <div key={v.id} className="hist-item" {...asButton} onClick={() => call('novel.version', v.id).then(t => setPreview({ v, t, mode: 'text' }))}>
          <span className={`tag k-${v.kind}`}>{KIND[v.kind] || v.kind}</span> <span className="small">{new Date(v.date).toLocaleString()}</span>
          <div className="small muted">{v.summary}{v.wordsAdded || v.wordsRemoved ? ` · +${v.wordsAdded} / −${v.wordsRemoved}` : ''}</div>
        </div>
      ))}
      {!list.length && <p className="muted small">No history yet.</p>}
      {preview && <div className="modal" onClick={() => setPreview(null)}><div className={`modal-body doc${preview.mode !== 'text' ? ' wide' : ''}`} onClick={e => e.stopPropagation()} data-tour="history-compare">
        <header><h2>{new Date(preview.v.date).toLocaleString()} · {preview.v.summary}</h2><button className="primary" onClick={() => call('novel.restore', preview.v.id).then(() => { setPreview(null); onRestored(); })}>Restore this version</button><button className="icon" onClick={() => setPreview(null)}>×</button></header>
        <div className="row small compare-pick" role="group" aria-label="Show">
          {[['text', 'Just this version'], ['now', 'Compare with the text now'], ['before', 'Compare with the version before']].map(([m, label]) => (
            <button key={m} className={preview.mode === m ? 'primary small' : 'small'} aria-pressed={preview.mode === m} disabled={m === 'before' && !olderThan(preview.v)}
              onClick={() => compare(preview, m)}>{label}</button>
          ))}
        </div>
        {preview.mode === 'text' ? <pre>{preview.t}</pre> : <VersionCompare left={preview.left} right={preview.right} />}
      </div></div>}
    </div>
  );
}

/** Three-way merge (ADR 041): for every paragraph changed on both sides, keep yours, the outside one, or both. */
function MergeDialog({ ctx, merge, onClose, onDone }) {
  const conflicts = merge.chunks.filter(c => c.kind === 'conflict');
  const [choices, setChoices] = useState(() => conflicts.map(() => 'mine'));
  const [busy, setBusy] = useState(false);
  const run = async p => { setBusy(true); try { await p; onDone(); } catch (e) { ctx.notify(e.message, 'error'); setBusy(false); } };
  let n = -1;
  return (
    <div className="modal" onClick={onClose}><div className="modal-body doc wide merge-dialog" role="dialog" aria-label="Merge this chapter" onClick={e => e.stopPropagation()}>
      <header><h2>Merge this chapter</h2><button className="icon" onClick={onClose} aria-label="Close">×</button></header>
      <p className="muted small">Paragraphs only one side changed are already merged. For each paragraph changed on both sides, pick which text to keep. Every version stays in History.</p>
      <div className="merge-body prose small">
        {merge.chunks.map((c, i) => {
          if (c.kind === 'same') return <p key={i} className="merge-same muted">{c.text.length > 240 ? c.text.slice(0, 120) + ' … ' + c.text.slice(-100) : c.text}</p>;
          const k = ++n;
          const pick = v => setChoices(x => x.map((y, j) => (j === k ? v : y)));
          return (
            <fieldset key={i} className="merge-conflict">
              <legend>Changed on both sides{c.base ? '' : ' (new paragraph)'}</legend>
              {c.base && <p className="muted small merge-base">Before: {c.base}</p>}
              <div className="vc-row">
                <label className={choices[k] === 'mine' ? 'chosen' : ''}><input type="radio" name={'m' + k} checked={choices[k] === 'mine'} onChange={() => pick('mine')} /> <b>Yours</b><span className="merge-text">{c.mine || '(deleted)'}</span></label>
                <label className={choices[k] === 'theirs' ? 'chosen' : ''}><input type="radio" name={'m' + k} checked={choices[k] === 'theirs'} onChange={() => pick('theirs')} /> <b>Changed outside</b><span className="merge-text">{c.theirs || '(deleted)'}</span></label>
              </div>
              <label className="small"><input type="radio" name={'m' + k} checked={choices[k] === 'both'} onChange={() => pick('both')} /> Keep both (yours first)</label>
            </fieldset>
          );
        })}
      </div>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => run(call('merge.apply', merge.rel, choices))}>Save the merged chapter</button>
        <button disabled={busy} onClick={() => run(call('merge.dismiss', merge.rel))}>Keep the text as it is now</button>
      </div>
    </div></div>
  );
}

/** Two versions side by side, unchanged paragraphs folded (ADR 040). */
function VersionCompare({ left, right }) {
  const rows = foldRows(sideBySide(left.text, right.text));
  const count = diffCount(diffBlocks(left.text, right.text));
  const part = (p, k) => p.op === '=' ? <span key={k}>{p.t}</span> : p.op === '+' ? <ins key={k}>{p.t}</ins> : <del key={k}>{p.t}</del>;
  if (rows.length === 1 && rows[0].kind === 'fold') return <p className="muted">The two versions are the same.</p>;
  return (
    <div className="version-compare">
      <p className="muted small">{left.label} → {right.label}: +{count.added} / −{count.removed} words. Unchanged paragraphs are folded.</p>
      <div className="vc-grid diff prose small" role="table" aria-label="Two versions side by side">
        <div className="vc-head" role="row"><b role="columnheader">{left.label}</b><b role="columnheader">{right.label}</b></div>
        {rows.map((r, i) => r.kind === 'fold'
          ? <div key={i} className="vc-fold muted" role="row"><span role="cell">… {r.count} unchanged paragraph{r.count === 1 ? '' : 's'} …</span></div>
          : <div key={i} className={`vc-row vc-${r.kind}`} role="row"><p role="cell">{r.left.map(part)}</p><p role="cell">{r.right.map(part)}</p></div>)}
      </div>
    </div>
  );
}

// ---------- Muse ----------
export function MusePanel({ ctx, getSelection }) {
  const [m, setM] = useState({ turns: [] });
  const [text, setText] = useState('');
  const [live, setLive] = useState(null);
  const [cancel, setCancel] = useState(null);
  const box = useRef(null);
  useEffect(() => { call('muse.get').then(setM); }, []);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [m, live]);
  const send = async withSel => {
    if (!text.trim()) return;
    const sel = withSel ? getSelection() : '';
    const q = text.trim(); setText(''); setLive('');
    setM(x => ({ ...x, turns: [...x.turns, { fromAuthor: true, text: q }] }));
    const s = streamCall('muse.send', [q, '$sid', sel], t => setLive(l => (l || '') + t));
    setCancel(() => s.cancel);
    try { setM(await s.promise); } catch (e) { if (!e.cancelled) ctx.notify(e.message, 'error'); call('muse.get').then(setM); }
    setLive(null); setCancel(null);
  };
  return (
    <div className="panel chat">
      <div className="row"><h3>Muse</h3><span className="grow" /><button className="link small" onClick={() => call('muse.clear').then(setM)}>New conversation</button></div>
      <div className="msgs" ref={box}>
        {!m.turns.length && <p className="muted small">Brainstorm with an AI that knows your plan and latest chapter: names, what-ifs, how to fix a scene, what could go wrong next.</p>}
        {m.turns.map((t, i) => <div key={i} className={`msg ${t.fromAuthor ? 'me' : 'ai'}`}>{t.text}</div>)}
        {live != null && <div className="msg ai">{live || <span className="spinner" />}</div>}
      </div>
      <textarea rows={3} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(false); } }} placeholder="Ask anything… (Enter to send)" />
      <div className="row">{cancel ? <button onClick={cancel}>Stop</button> : <><button className="primary" onClick={() => send(false)}>Send</button><button onClick={() => send(true)} title="Includes the selected passage">Send with selection</button></>}</div>
    </div>
  );
}

// ---------- Claude agent ----------
export function AgentPanel({ ctx }) {
  const [text, setText] = useState('');
  const [review, setReview] = useState(null);
  const claude = ctx.settings.backend !== 'ollama';
  const running = ctx.job?.status === 'running';
  const load = () => call('agent.review').then(setReview).catch(() => setReview(null));
  useEffect(() => { load(); }, [ctx.novel?.root]);
  useJobDone(ctx.job, 'agent', load, { where: ctx.novel?.root });
  const pending = review?.pending > 0;
  const [busy, setBusy] = useState(false);   // the age check can ask the local model, which takes a few seconds
  const act = p => { setBusy(true); return p.then(setReview).catch(e => { ctx.notify(e.message, 'error'); load(); }).finally(() => setBusy(false)); };
  return (
    <div className="panel">
      <h3>Claude agent</h3>
      <p className="muted small">Claude works on a copy of your novel’s Markdown files (read, search and edit only; no internet, no programs). Use it for changes across many files: “rename Tobin to Tomas everywhere”, “add a glossary of every place to the Story Bible”. Nothing is saved until you accept the changes below.</p>
      {!claude && <p className="warn">Needs the Claude backend (Settings).</p>}
      {pending ? <AgentReview review={review} act={act} busy={busy} /> : <>
        <textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="What should Claude do?" />
        <button className="primary" disabled={!claude || running || !text.trim()} onClick={() => call('agent.run', text).then(() => setText('')).catch(e => ctx.notify(e.message, 'error'))}>Run</button>
      </>}
    </div>
  );
}

const STATUS = { changed: 'changed', added: 'new file', removed: 'removed (moves to Reference Material/Deleted)' };

function AgentReview({ review, act, busy }) {
  const [out, setOut] = useState(/** @type {Record<string, Set<number>>} */ ({}));   // the single changes left out, per file (ADR 149)
  const decide = c => {
    const left = out[c.id];
    if (!left?.size) return call('agent.decide', c.id, 'accept');
    const list = changesOf(c.before, c.after);
    return taken(list, left).startsWith('0 of') ? call('agent.decide', c.id, 'reject') : call('agent.decide', c.id, 'accept', withChanges(list, left));
  };
  const all = async () => { let r; for (const c of review.changes) if (c.decision === 'pending') r = await decide(c); return r; };
  return (
    <div className="agent-review" data-testid="agent-review">
      <p className="small"><b>Review the agent’s changes.</b> {review.pending} of {review.changes.length} still to decide. Click a change in the text to leave it out.</p>
      {review.summary && <p className="muted small agent-summary">{review.summary}</p>}
      <div className="row">
        <button className="primary small" disabled={busy} title="Accepts every change you did not leave out" onClick={() => act(review.changes.some(c => out[c.id]?.size) ? all() : call('agent.decideAll', 'accept'))}>Accept all</button>
        <button className="small" disabled={busy} onClick={() => act(call('agent.decideAll', 'reject'))}>Reject all</button>
      </div>
      {review.changes.map(c => <AgentChange key={c.id} c={c} act={act} busy={busy} left={out[c.id] || NONE} onLeft={left => setOut(o => ({ ...o, [c.id]: left }))} decide={decide} />)}
    </div>
  );
}

const NONE = /** @type {Set<number>} */ (new Set());
function AgentChange({ c, act, busy, left, onLeft, decide }) {
  const count = useMemo(() => (c.status === 'changed' ? diffCount(diffBlocks(c.before, c.after)) : null), [c.status, c.before, c.after]);
  const list = useMemo(() => (c.status === 'changed' ? changesOf(c.before, c.after) : []), [c.status, c.before, c.after]);
  const some = taken(list, left), none = some.startsWith('0 of');
  const done = c.decision !== 'pending';
  return (
    <details className={`agent-change${done ? ' settled' : ''}`} open={!done && c.status !== 'removed'}>
      <summary><b>{c.path.split('/').pop().replace(/\.md$/i, '')}</b> <span className="muted small">{STATUS[c.status]}{count ? ` · +${count.added} −${count.removed} words` : ''}</span>
        {done && <span className={`tag ${c.decision === 'accepted' ? 'ok' : 'muted'}`}>{c.decision}</span>}</summary>
      {!done && <div className="row small">
        <button className="primary small" disabled={busy || none} title={none ? 'No change is taken. Take one, or press Reject.' : undefined} onClick={() => act(decide(c))}>{some ? `Accept ${some}` : 'Accept'}</button>
        <button className="small" disabled={busy} onClick={() => act(call('agent.decide', c.id, 'reject'))}>Reject</button>
      </div>}
      {!done && <div className="diff prose small">
        {c.status === 'added' && <p className="diff-add">{c.after}</p>}
        {c.status === 'removed' && <p className="diff-del">{c.before}</p>}
        {c.status === 'changed' && <ChangeList list={list} left={left} onLeft={onLeft} old fold disabled={busy} />}
      </div>}
    </details>
  );
}
