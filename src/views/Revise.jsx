// Revise (ADR 117): the book with one question at a time. Pick a question, go from chapter to chapter, tick them off.
import { useEffect, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import { call } from '../api.js';
import { askFor } from '../jump.js';
import { useUndone } from '../undo.js';
import { ChapterDoor } from '../components/Door.jsx';

/** Where the author was, so that coming back from Write goes on there. @type {Record<string, string>} */
const last = {};

/** The setups a reader still carries at the end of the chapter (T8). @param {{ list: any[], number: number, open: boolean }} props */
function Promises({ list, number, open }) {
  if (!list?.length) return null;
  const there = (/** @type {number} */ n) => <ChapterDoor number={n}>chapter {n}</ChapterDoor>;
  return (
    <details className="revise-promises" open={open} key={open ? 'open' : 'shut'}>
      <summary>Still open for the reader at the end of this chapter <span className="muted">({list.length})</span></summary>
      <ul>{list.map(p => <li key={p.id}><b>{p.title}</b>: set up {p.from === number ? 'here' : <>in {there(p.from)}</>}{p.last !== p.from && <>, last seen {p.last === number ? 'here' : <>in {there(p.last)}</>}</>}.{' '}
        {p.pays ? <>Paid off in {there(p.pays)}.</> : p.next ? <>{p.next.kind === 'plan' ? 'Planned again for' : 'Comes back in'} {there(p.next.number)}.</> : <span className="warn">Nothing after this comes back to it.</span>}</li>)}</ul>
    </details>
  );
}

/** @param {{ ctx: any }} props */
export default function Revise({ ctx }) {
  const { notify, novel, setOpenFile, setView } = ctx;
  const [s, setS] = useState(/** @type {any} */ (null));
  const [rel, setRel] = useState(/** @type {string} */ (last[novel.root] || ''));
  const [look, setLook] = useState(/** @type {{ at: string, r: any } | null} */ (null));   // what was found, and in which chapter for which question
  const [mine, setMine] = useState('');
  const [again, setAgain] = useState(0);   // what was found is looked for again: something changed on the other page, or was undone
  const paths = novel.chapters.map((/** @type {any} */ c) => c.path).join('\n');
  const bad = (/** @type {any} */ e) => notify(e.message, 'error');
  useEffect(() => { let on = true; call('revision.state').then(r => { if (on) setS(r); }).catch(bad); return () => { on = false; }; }, [paths]);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(() => call('revision.state').then(r => { setS(r); setAgain(n => n + 1); }).catch(bad));
  const chapters = s?.chapters || [], at = chapters.find((/** @type {any} */ c) => c.path === rel) || chapters.find((/** @type {any} */ c) => c.state !== 'done') || chapters[0], path = at?.path || '';
  const here = `${s?.pass} ${path}`, seen = look?.at === here ? look.r : null;
  useEffect(() => {
    if (!path || !s) return undefined;
    let on = true;
    last[novel.root] = path;
    call('revision.look', s.pass, path).then(r => { if (on) setLook({ at: here, r }); }).catch(bad);
    return () => { on = false; };
  }, [path, s?.pass, again]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <div className="page">Loading…</div>;

  const pass = s.passes.find((/** @type {any} */ p) => p.id === s.pass);
  const go = (/** @type {string} */ id) => call('revision.state', id).then(r => { setS(r); setRel(''); }).catch(bad);
  const tick = async (/** @type {boolean} */ on) => {
    try {
      const r = await call('revision.tick', s.pass, path, on), i = r.chapters.findIndex((/** @type {any} */ c) => c.path === path), next = [...r.chapters.slice(i + 1), ...r.chapters.slice(0, i)].find((/** @type {any} */ c) => c.state !== 'done');
      setS(r);
      if (on && next) setRel(next.path);
      if (on && !next) notify(`“${pass.question}”: every chapter is done.`);
    } catch (e) { bad(e); }
  };
  const show = (/** @type {any} */ f) => { if (f?.line) askFor(path, f.line, f.nth); setOpenFile(path); setView('write'); };
  const leave = (/** @type {any} */ f) => call('style.feedback', f.check, 'ignored', f.mark, true).then(() => call('revision.look', s.pass, path)).then(r => setLook(now => (now?.at === here ? { at: here, r } : now))).catch(bad);

  return (
    <div className="revise">
      <nav className="revise-list" aria-label="Questions" data-tour="revise-list">
        <h1>Revise</h1>
        {s.passes.map((/** @type {any} */ p) => <button key={p.id} className={`pass${p.id === s.pass ? ' on' : ''}`} aria-pressed={p.id === s.pass} onClick={() => go(p.id)}>
          <span>{p.own ? p.question : p.label}<small>{p.done} / {p.total}</small></span><progress max={p.total || 1} value={p.done} aria-label={`${p.own ? p.question : p.label}: ${p.done} of ${p.total} chapters done`} /></button>)}
        <form className="row" onSubmit={e => { e.preventDefault(); call('revision.own', { question: mine }).then(r => { setS(r); setRel(''); setMine(''); }).catch(bad); }}>
          <input className="grow" value={mine} maxLength={200} placeholder="Your own question…" aria-label="Your own question" onChange={e => setMine(e.target.value)} /><button className="small" disabled={!mine.trim()}>Add</button></form>
      </nav>
      <section className="revise-page">
        <h2>{pass.question}</h2>
        <p className="muted">{pass.tip}</p>
        {!chapters.length ? <EmptyPage start="Go to Write" onStart={() => ctx.setView('write')} onExample={() => ctx.openHelp('revise')}>Here you go through your finished chapters with one question at a time. There are no chapters yet.</EmptyPage> : <>
          <div className="revise-chapters" role="group" aria-label="Chapters">
            {chapters.map((/** @type {any} */ c) => <button key={c.path} className={`${c.state}${c.path === path ? ' on' : ''}`} aria-pressed={c.path === path} title={`${c.name}${c.state === 'changed' ? ' (changed since you ticked it)' : ''}`}
              aria-label={`Chapter ${c.number}, ${c.name}: ${c.state === 'done' ? 'done' : c.state === 'changed' ? 'changed since it was ticked' : 'open'}`} onClick={() => setRel(c.path)}>{c.number}{c.state === 'done' ? ' ✓' : ''}</button>)}
          </div>
          <h3><ChapterDoor path={at.path}>{at.name}</ChapterDoor> {at.state === 'changed' && <span className="tag warn">Changed since you ticked it</span>}</h3>
          {!seen ? <p className="muted">Reading…</p> : <>
            {seen.excerpt && <><p className="muted small">{seen.excerpt.label}</p><div className="revise-text">{seen.excerpt.text || 'This chapter has no text yet.'}</div></>}
            {seen.findings.length > 0 ? <ul className="revise-found">
              {seen.findings.map((/** @type {any} */ f, /** @type {number} */ i) => <li key={i}>{f.message}{f.quote && !seen.excerpt && <q>{f.before}<b>{f.quote}</b>{f.after}</q>}
                {f.line && <div className="row small"><button className="link" onClick={() => show(f)}>Show in Write</button>{f.check && <button className="link" title="This text is not pointed at again, and the check learns from it. You can take it back in Style & voice › Style checks." onClick={() => leave(f)}>Leave it</button>}</div>}</li>)}
            </ul> : <p className="muted">{pass.own ? 'Read the chapter with this question in mind, then tick it off.' : 'Nothing stands out here. Your own eye decides.'}</p>}
            {seen.more > 0 && <p className="muted small">And {seen.more} more. Settle some of these first.</p>}
          </>}
          {seen && <Promises list={seen.promises} number={seen.number} open={s.pass === 'threads'} />}
          <div className="row wrap revise-bar" data-tour="revise-done">
            {at.state === 'done' ? <button onClick={() => tick(false)}>Take the tick back</button> : <button className="primary" onClick={() => tick(true)}>Done, next chapter</button>}
            <button onClick={() => show(null)}>Open in Write</button>
            <span className="grow" />
            {pass.done > 0 && <button className="link" onClick={() => call('revision.restart', s.pass).then(r => { setS(r); setRel(''); }).catch(bad)}>Start this one again</button>}
            {pass.own && <button className="link" onClick={() => call('revision.own', { remove: pass.id }).then(r => { setS(r); setRel(''); }).catch(bad)}>Remove this question</button>}
          </div>
        </>}
      </section>
    </div>
  );
}
