import { useEffect, useRef, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import Resizer, { usePanelWidth } from '../components/Resizer.jsx';
import { call, streamCall } from '../api.js';
import { command } from '../edition.js';
import { useUndone } from '../undo.js';

function Proposal({ p, onApply, onSkip }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(p.text);
  const [find, setFind] = useState(p.find || '');
  const KIND = { edit: 'Change a document', lesson: 'Standing lesson', chapterNote: 'Note on a passage' };
  return (
    <div className={`proposal ${p.status}`}>
      <div className="row"><span className="tag">{KIND[p.kind]}</span><span className="small muted">{p.file}{p.section ? ` › ${p.section}` : ''}</span></div>
      {p.question && <p className="warn">❓ {p.question}</p>}
      {edit ? <>
        {p.kind !== 'lesson' && <label>Replace this text (empty = add)<textarea rows={2} value={find} onChange={e => setFind(e.target.value)} /></label>}
        <label>New text<textarea rows={5} value={text} onChange={e => setText(e.target.value)} /></label>
      </> : <>
        {p.find && <blockquote className="small">{p.find}</blockquote>}
        <pre className="prop-text">{p.text}</pre>
      </>}
      <p className="small muted">{p.why}</p>
      {p.status === 'open' ? <div className="row">
        <button className="primary" onClick={() => onApply(edit ? { text, find } : null)}>Apply</button>
        <button onClick={() => setEdit(e => !e)}>{edit ? 'Done editing' : 'Edit first'}</button>
        <button onClick={onSkip}>Skip</button>
      </div> : <span className="small muted">{p.status === 'applied' ? '✓ applied' : 'skipped'}</span>}
    </div>
  );
}

export default function Notes({ ctx }) {
  const panel = usePanelWidth('notes', !ctx.ultrawide);
  const { notify, settings } = ctx;
  const [d, setD] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);
  const box = useRef(null);
  useEffect(() => { call('notes.desk').then(setD); }, []);
  useUndone(() => { if (!busy) call('notes.desk').then(setD); });
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [d, busy]);
  if (!d) return <div className="page">Loading…</div>;

  const send = async () => {
    if (!text.trim()) return;
    const s = streamCall('notes.send', [text, '$sid'], () => {});
    setBusy(s.cancel);
    setD(x => ({ ...x, turns: [...x.turns, { fromAuthor: true, text }] }));
    setText('');
    try { setD(await s.promise); } catch (e) { if (!e.cancelled) notify(e.message, 'error'); call('notes.desk').then(setD); }
    setBusy(null);
  };
  const open = d.proposals.filter(p => p.status === 'open');

  return (
    <div className={`notes-desk${panel.sized ? ' sized' : ''}`} style={panel.style}>
      <section className="conversation">
        <header className="row"><h1>Notes desk</h1><span className="grow" /><button className="link" onClick={() => call('notes.clear').then(setD)}>Clear</button></header>
        <p className="muted">Notes that aren’t about one passage: “the middle of arc 2 drags”, “humans should level from the essence of what they kill”. {settings.backend === 'ollama' ? 'The model' : 'Claude'} answers like a chat and proposes concrete changes to your documents, lessons or chapters, as cards you apply or skip.</p>
        <div className="msgs" ref={box}>
          {!d.turns.length && !busy && <EmptyPage onExample={() => ctx.openHelp('notes')}>Write below what bothers you about the book as a whole. You get an answer, and changes you can apply or skip.</EmptyPage>}
          {d.turns.map((t, i) => <div key={i} className={`msg ${t.fromAuthor ? 'me' : 'ai'}`}>{t.text}</div>)}
          {busy && <div className="msg ai"><span className="spinner" /> Reading your novel…</div>}
        </div>
        <textarea rows={4} value={text} onChange={e => setText(e.target.value)} aria-label="Your notes" placeholder={'For example:\n1. The middle of the second arc drags.\n2. Teo should be angrier after the storm.'} onKeyDown={e => { if (e.key === 'Enter' && command(e)) send(); }} />
        <div className="row">{busy ? <button onClick={busy}>Stop</button> : <button className="primary" disabled={!text.trim()} onClick={send}>Send notes (Ctrl+Enter)</button>}</div>
      </section>
      <aside className="cards" data-region="inspector">
        <Resizer panel={panel} />
        <h2>Cards {open.length ? `(${open.length} open)` : ''}</h2>
        {!d.proposals.length && <p className="muted">Proposed changes appear here.</p>}
        {d.proposals.slice().reverse().map(p => <Proposal key={p.id} p={p} onApply={ed => call('notes.apply', p.id, ed).then(x => { setD(x); ctx.refreshNovel(); }).catch(e => notify(e.message, 'error'))} onSkip={() => call('notes.skip', p.id).then(setD)} />)}
      </aside>
    </div>
  );
}
