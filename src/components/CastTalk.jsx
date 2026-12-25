import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { useUndone } from '../undo.js';

/** The note a pinned answer becomes: it says where it is from, so nobody takes it for the author's own. @param {number} chapter @param {string} text */
const noteOf = (chapter, text) => `From a talk, as of ${chapter ? `chapter ${chapter}` : 'before the book'} (AI, not canon until you make it so): “${text}”`;

/**
 * Talk to a character as they are in a chapter (ADR 144). They know the chapters they were in up to it. Nothing they say
 * reaches the novel; "Put in the notes" adds an answer to the sheet's notes, which the author still saves.
 * @param {{ d: any, edit: (p: any) => void, ctx: any, chapters: number, chapter: string, setChapter: (c: string) => void, known: boolean, saved: boolean }} props
 */
export default function CastTalk({ d, edit, ctx, chapters, chapter: at, setChapter, known, saved }) {
  const { job, notify } = ctx;
  const chapter = at === '' ? chapters : Math.min(chapters, Number(at));   // the same chapter as on the Stats tab; '' is the newest
  const [now, setNow] = useState(/** @type {any} */ (null));   // { id, chapter, knows, messages }
  const [text, setText] = useState('');
  const [asked, setAsked] = useState(/** @type {{ text: string, chapter: number, after?: string } | null} */ (null));   // the last question; after: the job before it
  const end = useRef(/** @type {HTMLDivElement | null} */ (null));
  const mine = job?.kind === 'character-talk' && job.result?.id === d.id ? job : null;
  const busy = job?.status === 'running', thinking = busy && !!mine;
  const shown = now?.id === d.id && now.chapter === chapter ? now : null;

  useEffect(() => {
    if (!known) return undefined;
    let gone = false;
    const t = setTimeout(() => call('talk.about', d.id, chapter).then(r => { if (!gone) setNow({ id: d.id, chapter, ...r }); }).catch(e => { if (!gone) notify(e.message, 'error'); }), 150);
    return () => { gone = true; clearTimeout(t); };
  }, [d.id, chapter, known, mine?.id, mine?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const messages = shown?.messages || [];
  useUndone(() => { if (known) call('talk.about', d.id, chapter).then(r => setNow({ id: d.id, chapter, ...r })).catch(() => {}); });
  // the question stays on screen until its answer is there; if none comes, with the reason
  const answered = mine && asked && mine.id !== asked.after ? mine : null, failed = !!answered && !['running', 'done'].includes(answered.status);
  const said = asked?.chapter === chapter && !(answered?.status === 'done' && messages.at(-2)?.text === asked.text) ? asked.text : '';
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }); }, [messages.length, thinking]);

  if (!known) return <p className="muted small">Save the sheet first; then you can talk to {d.name}.</p>;
  const send = (m = text.trim()) => {
    if (!m || busy) return;
    setAsked({ text: m, chapter, after: job?.id });
    call('talk.send', { id: d.id, chapter, message: m }).then(() => setText(''), e => { notify(e.message, 'error'); setAsked(null); });
  };
  const pin = m => { edit({ notes: [d.notes?.trim(), noteOf(chapter, m.text)].filter(Boolean).join('\n\n') }); notify('Added to the notes of the sheet. Save to keep it.'); };
  const clear = () => { call('talk.clear', d.id, chapter).then(messages => setNow(n => ({ ...n, messages }))).catch(e => notify(e.message, 'error')); };
  const k = shown?.knows;

  return (
    <div className="cast-talk">
      <div className="row wrap">
        <label className="row">As they are at the end of chapter
          <input type="number" min={0} max={chapters} value={chapter} disabled={thinking} onChange={e => setChapter(String(Math.max(0, Math.min(chapters, Math.round(Number(e.target.value) || 0)))))} style={{ width: 80 }} /></label>
        {chapter === 0 && <span className="muted small">before the book begins</span>}
        <span className="grow" />
        <button className="small" disabled={!messages.length || busy} onClick={clear}>Forget this talk</button>
      </div>
      <p className="muted small" data-knows>{k ? <>{d.name} knows {k.chapters === 1 ? 'the 1 chapter' : `the ${k.chapters} chapters`} they are in up to here, and nothing later.
        {k.without.length > 0 && <> No summary yet for chapter {k.without.slice(0, 8).join(', ')}{k.without.length > 8 ? ` and ${k.without.length - 8} more` : ''}, so they can’t tell you about {k.without.length === 1 ? 'it' : 'those'}.</>}</> : 'Looking up what they know…'}
        {!saved && ' Your unsaved changes to the sheet don’t count yet.'}</p>
      <div className="outline-chat-log cast-talk-log" aria-live="polite">
        {!messages.length && !said && <p className="muted small">Ask {d.name} anything: “What are you afraid of?”, “Why did you stay?”. A model on your PC answers in their voice. It is a game to get to know them: nothing they say is in your book, and they can be wrong.</p>}
        {messages.map(m => <div key={m.id} className={`outline-chat-msg ${m.role}`}>
          {m.text.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}
          {m.role === 'ai' && <button className="small" onClick={() => pin(m)}>Put in the notes</button>}</div>)}
        {said && <div className="outline-chat-msg author"><p>{said}</p></div>}
        {said && failed && <p className="warn small">{answered.error || 'Stopped.'} <button className="small" disabled={busy} onClick={() => send(said)}>Ask again</button></p>}
        {thinking && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
        <div ref={end} />
      </div>
      <div className="outline-chat-input row">
        <textarea rows={2} className="grow" value={text} onChange={e => setText(e.target.value)} aria-label={`Say something to ${d.name}`} placeholder="Enter sends, Shift+Enter for a new line"
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        {thinking ? <button onClick={() => call('job.cancel')}>Stop</button> : <button className="primary" disabled={!text.trim() || busy} title={busy ? 'Another task is running' : ''} onClick={() => send()}>Send</button>}
      </div>
    </div>
  );
}
