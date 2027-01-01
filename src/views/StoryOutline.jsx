import { useEffect, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import Icon from '../components/Icon.jsx';
import { call } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import { useJobDone } from '../useJobDone.js';
import { useUndone } from '../undo.js';
import OutlineChat from '../components/OutlineChat.jsx';
import OutlineScenes, { SCENE, usualAI } from '../components/OutlineScenes.jsx';
import { ChapterDoor, Named } from '../components/Door.jsx';
import { placeOf } from '../places.js';
import Rehearsal from '../components/Rehearsal.jsx';

/**
 * The story outline (ADR 046): optional, worked out from big to small. 1. the whole story, 2. the arcs, 3. the
 * chapters. Each level grows from the one above and can be edited; a level whose parent changed is marked. With
 * "Writers follow this outline" on, every chapter is written to its outline.
 * @param {{ ctx: any }} props
 */
export default function StoryOutline({ ctx }) {
  const { job, notify, ai, settings } = ctx;
  const [st, setSt] = useState(null);
  const [total, setTotal] = useState('');
  const [note, setNote] = useState('');
  const [by, setBy] = useState(usualAI(ai, settings));
  const [many, setMany] = useState({ chapters: 5, scenes: 0 });   // how many chapters' scenes at once, and how many scenes in each (0: as the length needs)
  const [story, setStory] = useState(null);     // the story text while it is being edited
  const [arcEdit, setArcEdit] = useState(null); // { was: the arc as it was, index, name, from, to, summary }
  const [edit, setEdit] = useState(null);       // { number, title, summary, happens (one per line), purpose }
  const [rehearse, setRehearse] = useState(false);   // characters play a scene (ADR 161)
  const [talk, setTalk] = useState(null);       // { target, label }: the open conversation (ADR 054)
  const running = job?.kind === 'outline' && job.status === 'running';
  const talkBtn = (target, label, text = <Icon name="talk" />) => <button className="icon small" title={`Talk through ${label} with the AI`} aria-label={`Talk through ${label}`} onClick={() => { setRehearse(false); setTalk({ target, label }); }}>{text}</button>;
  const busy = job?.status === 'running';
  const load = () => call('outline.state').then(s => { setSt(s); setTotal(t => t || String(s.outline?.total || s.planned || '')); }).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(load);
  useJobDone(job, 'outline', done => { if (done.status === 'error') notify(done.error, 'error'); });

  const models = ai?.ollama?.models || [];
  const o = st?.outline;
  const next = st?.next || 1;
  const staleArcs = new Set(st?.stale?.arcs || []);
  const staleCh = new Set(st?.stale?.chapters || []), staleSc = new Set(st?.stale?.scenes || []);
  const bare = (o?.chapters || []).filter(c => !c.written && c.number >= next && !c.scenes?.length && (c.summary || c.happens?.length)).length;
  const make = (level, extra = {}, ask = '') => {
    const n = Number(total);
    if (!n || n < next) return notify(`Say how many chapters the whole book has (at least ${next}).`, 'error');
    if (n > 5000) return notify('The outline goes up to 5,000 chapters.', 'error');
    if (!by) return notify('Pick who works it out.', 'error');
    if (ask && !window.confirm(ask)) return;
    call('outline.generate', { level, total: n, note, by, ...extra }).catch(e => notify(e.message, 'error'));
  };
  const scenes = (which, ask = '') => {
    if (!by) return notify('Pick who works it out.', 'error');
    if (ask && !window.confirm(ask)) return;
    call('outline.generate', { level: 'scenes', total: Number(total) || 0, note, by, count: many.scenes, ...which }).catch(e => notify(e.message, 'error'));
  };
  const [over, setOver] = useState(0);   // the chapter a dragged scene is held over
  const free = (o?.chapters || []).filter(c => !c.written && c.number >= next);
  const moveScene = (/** @type {any} */ m) => call('outline.moveScene', m).then(nx => { setSt(s => ({ ...s, outline: nx })); load(); return true; }).catch(e => { notify(e.message, 'error'); return false; });
  const holds = (/** @type {any} */ e) => [...e.dataTransfer.types].includes(SCENE);
  const takes = (/** @type {any} */ c) => (c.written || c.number < next ? {} : {
    onDragOver: (/** @type {any} */ e) => { if (!holds(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== c.number) setOver(c.number); },
    onDragLeave: (/** @type {any} */ e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(0); },
    onDrop: (/** @type {any} */ e) => { if (!holds(e)) return; e.preventDefault(); setOver(0); const m = JSON.parse(e.dataTransfer.getData(SCENE)); if (m.from !== c.number) moveScene({ ...m, to: c.number }); },
  });
  const save = (p) => p.then(nx => { setSt(s => ({ ...s, outline: nx })); load(); return true; }).catch(e => { notify(e.message, 'error'); return false; });
  const arcAt = arcEdit ? placeOf(o?.arcs || [], arcEdit.was, arcEdit.index) : -1;
  const arcForm = arcEdit && <ArcForm f={arcEdit} set={setArcEdit} onSave={() => save(call('outline.arc', arcAt, { name: arcEdit.name, from: +arcEdit.from, to: +arcEdit.to, summary: arcEdit.summary })).then(ok => { if (ok) setArcEdit(null); })} />;
  const chaptersOf = a => (o?.chapters || []).filter(c => c.number >= a.from && c.number <= a.to);
  const loose = (o?.chapters || []).filter(c => !(o?.arcs || []).some(a => c.number >= a.from && c.number <= a.to));

  const chapterItem = c => (
    <li key={c.number} value={c.number} className={`${c.written ? 'written' : ''}${over === c.number ? ' takes' : ''}`} data-chapter={c.number} {...takes(c)}>
      {edit?.number === c.number ? <div className="outline-edit">
        <input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} aria-label="Chapter title" />
        <textarea rows={3} value={edit.summary} onChange={e => setEdit({ ...edit, summary: e.target.value })} aria-label="What happens in the chapter" placeholder="What happens, in a few sentences" />
        <textarea rows={4} value={edit.happens} onChange={e => setEdit({ ...edit, happens: e.target.value })} aria-label="What must happen, one per line" placeholder="What must happen, one per line" />
        <input value={edit.purpose} onChange={e => setEdit({ ...edit, purpose: e.target.value })} aria-label="Why the chapter matters" placeholder="Why it matters" />
        <div className="row"><button className="primary small" onClick={() => { save(call('outline.edit', edit.number, { title: edit.title, summary: edit.summary, happens: edit.happens.split('\n'), purpose: edit.purpose })).then(ok => { if (ok) setEdit(null); }); }}>Save</button><button className="small" onClick={() => setEdit(null)}>Cancel</button></div>
      </div> : <>
        <div className="row"><b className="grow">{c.written ? <ChapterDoor number={c.number}>{c.title}</ChapterDoor> : c.title}</b>
          {c.written && <span className="tag">written</span>}
          {c.flags?.length > 0 && <span className="tag warn" title="The check after outlining found a contradiction it could not fix.">check</span>}
          {staleCh.has(c.number) && <span className="tag warn" title="Its arc changed after this chapter was outlined.">may be out of date</span>}
          {!c.written && <button className="icon small" title="Edit this chapter" aria-label={`Edit chapter ${c.number}`} onClick={() => setEdit({ number: c.number, title: c.title, summary: c.summary || '', happens: (c.happens || []).join('\n'), purpose: c.purpose || '' })}><Icon name="edit" /></button>}</div>
        {c.flags?.length > 0 && <p className="warn small" data-flags={c.number}>May contradict the Story Bible or the arc: {c.flags.join(' ')} Edit the chapter, or outline its arc again.</p>}
        {c.summary && <p className="small"><Named>{c.summary}</Named></p>}
        {c.happens?.length > 0 && <ul>{c.happens.map((h, i) => <li key={i}><Named>{h}</Named></li>)}</ul>}
        {c.purpose && <p className="muted small">{c.purpose}</p>}
        {(!c.written || c.scenes?.length > 0) && <details className="chapter-scenes"><summary>{c.scenes?.length ? `Scenes (${c.scenes.length})` : 'Scenes'}{staleSc.has(c.number) && <span className="tag warn" title="The chapter changed after its scenes were worked out.">may be out of date</span>}</summary>
          <OutlineScenes number={c.number} scenes={c.scenes || []} chapters={free.filter(x => x.number !== c.number)} onMove={(index, to, scene) => moveScene({ from: c.number, index, to, scene })} onSave={list => call('outline.scenes', c.number, list).then(nx => { setSt(s => ({ ...s, outline: nx })); load(); return true; }).catch(e => { notify(e.message, 'error'); return false; })} />
          {!c.written && <button className="small" disabled={busy} onClick={() => scenes({ numbers: [c.number] }, c.scenes?.length ? `Work out the scenes of chapter ${c.number} again? The ones you have are replaced.` : '')}>{c.scenes?.length ? 'Work them out again' : 'Let the AI work them out'}</button>}
        </details>}
      </>}
    </li>
  );

  // one main button: the next step from big to small
  const next1 = !st?.hasPlan ? '' : !o?.story ? 'story' : !o.arcs?.length ? 'arcs' : !o.chapters?.some(c => !c.written) ? 'chapters' : 'scenes';
  const step = (/** @type {string} */ id) => (id === next1 ? 'primary small' : 'small');

  return (
    <div className={`page narrow story-outline${talk || rehearse ? ' with-chat' : ''}`} data-tour="story-outline">
      <header className="page-head"><h1>Story outline</h1>
        {o && <label className="row follow" title="When on, “Write chapter”, the local writer and the overnight run write every chapter to its outline: what must happen in it, with the chapters around it, its arc and the whole story in view.">
          <input type="checkbox" checked={!!o.follow} onChange={e => save(call('outline.follow', e.target.checked))} /> Writers follow this outline</label>}
      </header>
      <p className="muted small">Optional. Work your story out from big to small before it is written: first the whole story, then each arc, then each chapter. Nothing is written as prose. Every part can be changed by hand; when a part above changes, the parts below are marked, never overwritten. With <b>Writers follow this outline</b> on, every chapter is written to its outline, so the book doesn't drift.</p>
      <div className="row wrap outline-form">
        <label>Chapters in the whole book<input type="number" min={next} max={5000} value={total} onChange={e => setTotal(e.target.value)} aria-label="Chapters in the whole book" style={{ width: 90 }} /></label>
        <label>Who works it out
          <select value={by} onChange={e => setBy(e.target.value)} aria-label="Who works out the outline">
            {!ai?.claude?.loggedIn && !models.length && <option value="">No AI set up yet (Settings)</option>}
            <option value="claude" disabled={!ai?.claude?.loggedIn}>Claude{ai?.claude?.loggedIn ? '' : ' (sign in first)'}</option>
            {models.map(m => <option key={m} value={m}>{m} (on this PC)</option>)}
          </select>
        </label>
        <label className="grow">Your wishes (optional)<input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. a slow-burn romance, the twist at chapter 40, end on a cliffhanger for book 2" aria-label="Wishes for the outline" /></label>
        {running && <button onClick={() => call('job.cancel')}>Stop</button>}
      </div>
      {!st?.hasPlan && st && <EmptyPage start="Open Plan" onStart={() => ctx.setView('plan')} onExample={() => ctx.openHelp('outline')}>The outline grows from your plan, so plan the novel first. Or write the whole story yourself below.</EmptyPage>}
      {running && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
      {o && Number(total) > 0 && (() => {
        const end = Math.max(o.arcs?.at(-1)?.to || 0, o.chapters?.at(-1)?.number || 0, o.total || 0);
        return end && Number(total) !== end ? <p className="warn small">The outline covers {o.arcs?.length ? `chapters 1–${end}` : `${end} chapters`}, but the book has {Number(total).toLocaleString('en')}. They were made for {end.toLocaleString('en')}: work the whole story and the arcs out again{Number(total) > end ? <>, or <b>Add an arc</b> for chapters {end + 1}–{total}</> : ', or edit the last arc'}.</p> : null;
      })()}
      {o?.replaced && <p className="small">An earlier outline replaced your chapter cards. <button className="link" onClick={() => call('outline.restore').then(() => { notify('The old chapter cards are back.'); load(); }).catch(e => notify(e.message, 'error'))}>Bring back the old cards</button></p>}

      <section className="outline-level" aria-label="1. The whole story">
        <div className="row"><h3 className="grow">1. The whole story</h3>
          <button className="small" data-tour="outline-talk" onClick={() => setTalk({ target: 'story', label: 'the whole story' })} title="Direct the whole story in a conversation with the AI"><Icon name="talk" /> Talk it through</button>
          {story == null && <button className="small" disabled={!o?.story} onClick={() => setStory(o.story.text)}>Edit</button>}
          <button className={step('story')} disabled={busy || !st?.hasPlan} onClick={() => make('story', {}, o?.story ? 'Work out the whole story again? Your current summary is replaced; the arcs and chapters stay and are marked as possibly out of date.' : '')}>{o?.story ? 'Work it out again' : 'Work out the whole story'}</button></div>
        {story != null ? <div className="outline-edit">
          <textarea rows={12} value={story} onChange={e => setStory(e.target.value)} aria-label="The whole story" />
          <div className="row"><button className="primary small" onClick={() => { save(call('outline.story', story)); setStory(null); }}>Save</button><button className="small" onClick={() => setStory(null)}>Cancel</button></div>
        </div> : o?.story ? <div className="outline-text">{o.story.text.split(/\n\s*\n/).map((p, i) => <p key={i}><Named>{p}</Named></p>)}</div>
          : <p className="muted small">The story from the first chapter to the last in one summary: the setup, every big turn, the climax and the ending. <button className="link" onClick={() => setStory('')}>Write it yourself</button></p>}
      </section>

      <section className="outline-level" aria-label="2. The arcs">
        <div className="row"><h3 className="grow">2. The arcs</h3>
          <button className="small" disabled={!o?.story} onClick={() => setArcEdit({ was: null, index: o.arcs.length, name: '', from: (o.arcs.at(-1)?.to || 0) + 1, to: Number(total) || '', summary: '' })}>Add an arc</button>
          <button className={step('arcs')} disabled={busy || !o?.story} title={o?.story ? '' : 'Work out the whole story first'} onClick={() => make('arcs', {}, o?.arcs?.length ? 'Work out the arcs again? Your current arcs are replaced; the chapters stay and are marked as possibly out of date.' : '')}>{o?.arcs?.length ? 'Work them out again' : 'Work out the arcs'}</button></div>
        {!o?.story && <p className="muted small">Work out the whole story first: the arcs grow from it.</p>}
        {o?.arcs?.map((a, i) => <div key={i} className="outline-arc" data-arc={i}>
          {arcAt === i ? arcForm : <>
            <div className="row"><b className="grow">{a.name} <span className="muted small">· chapters {a.from}–{a.to}</span></b>
              {staleArcs.has(i) && <span className="tag warn" title="The whole story changed after this arc was worked out.">may be out of date</span>}
              {talkBtn(`arc:${i}`, `the arc “${a.name}”`)}
              <button className="icon small" title="Edit this arc" aria-label={`Edit arc ${a.name}`} onClick={() => setArcEdit({ was: a, index: i, name: a.name, from: a.from, to: a.to, summary: a.summary })}><Icon name="edit" /></button>
              <button className="icon small" title="Remove this arc (its chapters stay)" aria-label={`Remove arc ${a.name}`} onClick={() => save(call('outline.removeArc', i))}>×</button></div>
            <p className="small"><Named>{a.summary}</Named></p>
          </>}
        </div>)}
        {arcAt >= (o?.arcs?.length || 0) && arcForm}
      </section>

      <section className="outline-level" aria-label="3. The chapters">
        <div className="row"><h3 className="grow">3. The chapters</h3>
          <button className={step('chapters')} disabled={busy || !st?.hasPlan} onClick={() => make('chapters', {}, o?.chapters?.some(c => !c.written) ? `Outline every chapter from ${next} again? The chapter outlines you have, and their scenes, are replaced.` : '')}>{o?.chapters?.some(c => !c.written) ? 'Outline all again' : 'Outline the chapters'}</button></div>
        {!o?.arcs?.length && <p className="muted small">Works best after the arcs: each arc's chapters are made from its summary. Without arcs, the chapters grow from the plan{o?.story ? ' and the whole story' : ''}.</p>}
        {o?.warnings?.length > 0 && <p className="warn small">{o.warnings.join(' ')}</p>}
        {o?.arcs?.map((a, i) => <div key={i} className="outline-arc-chapters">
          <div className="row"><h4 className="grow">{a.name} <span className="muted small">· chapters {a.from}–{a.to}</span></h4>
            <button className="small" onClick={() => setTalk({ target: `chapters:${i}`, label: `the chapters of “${a.name}”` })} title="Direct these chapters in a conversation with the AI"><Icon name="talk" /> Talk about these chapters</button>
            {a.to >= next && <button className="small" disabled={busy} onClick={() => make('chapters', { arc: i }, chaptersOf(a).some(c => !c.written) ? `Outline the chapters of “${a.name}” again? Their outlines and scenes are replaced.` : '')}>{chaptersOf(a).some(c => !c.written) ? 'Outline this arc again' : 'Outline this arc'}</button>}</div>
          {chaptersOf(a).length > 0 && <ol className="outline-list">{chaptersOf(a).map(chapterItem)}</ol>}
        </div>)}
        {loose.length > 0 && <ol className="outline-list">{loose.map(chapterItem)}</ol>}
      </section>
      <section className="outline-level" aria-label="4. The scenes" data-tour="outline-scene-level">
        <h3>4. The scenes</h3>
        <p className="muted small">The most detail: for each chapter its scenes, with who is there, what they want, what turns, and every step. You find them under each chapter above, and next to the editor in the <b>Scenes</b> tab. When a chapter has scenes, every writer follows them, also with the outline turned off.</p>
        <div className="row wrap">
          <label className="row small">Chapters<input type="number" min={1} max={50} value={many.chapters} onChange={e => setMany({ ...many, chapters: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} style={{ width: 70 }} /></label>
          <label className="row small">Scenes in each<select value={many.scenes} onChange={e => setMany({ ...many, scenes: Number(e.target.value) })}><option value={0}>As the length needs</option>{[1, 2, 3, 4, 5, 6, 7, 8].map(k => <option key={k} value={k}>{k}</option>)}</select></label>
          <button className={step('scenes')} disabled={busy || !bare} onClick={() => scenes({ most: many.chapters })}>Work out the scenes of the next {Math.min(many.chapters, bare) || ''} chapter{Math.min(many.chapters, bare) === 1 ? '' : 's'}</button>
          {!CLAUDE_ONLY && <button className="small" onClick={() => { setTalk(null); setRehearse(true); }}>Rehearse a scene…</button>}
        </div>
        {!bare && <p className="muted small">{o?.chapters?.some(c => !c.written) && o.chapters.every(c => c.written || c.scenes?.length) ? 'Every planned chapter has its scenes.' : 'Outline the chapters first: the scenes grow from what happens in them.'}</p>}
      </section>
      {rehearse && !talk && st && <Rehearsal ctx={ctx} chapters={next - 1} open={free.slice(0, 60)} onApplied={load} onClose={() => setRehearse(false)} />}
      {talk && <OutlineChat key={talk.target} target={talk.target} label={talk.label} by={by} job={job} notify={notify} onApplied={load} onClose={() => setTalk(null)} />}
    </div>
  );
}

/** @param {{ f: any, set: (f: any) => void, onSave: () => void }} props */
function ArcForm({ f, set, onSave }) {
  return (
    <div className="outline-edit">
      <div className="row">
        <input className="grow" value={f.name} onChange={e => set({ ...f, name: e.target.value })} aria-label="Arc name" placeholder="Arc name" />
        <label className="row small">Chapters<input type="number" min={1} value={f.from} onChange={e => set({ ...f, from: e.target.value })} aria-label="First chapter" style={{ width: 70 }} />–<input type="number" min={1} value={f.to} onChange={e => set({ ...f, to: e.target.value })} aria-label="Last chapter" style={{ width: 70 }} /></label>
      </div>
      <textarea rows={6} value={f.summary} onChange={e => set({ ...f, summary: e.target.value })} aria-label="What happens in the arc" placeholder="What happens in this arc: where it starts, its turns, its climax, how it ends" />
      <div className="row"><button className="primary small" disabled={!String(f.name).trim()} onClick={onSave}>Save</button><button className="small" onClick={() => set(null)}>Cancel</button></div>
    </div>
  );
}
