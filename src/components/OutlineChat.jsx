import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';

/**
 * Talk the outline through (ADR 054): a chat window about one part of the story outline (the whole story, an arc,
 * or an arc's chapters) with the AI picked under "Who works it out". The AI answers and may propose a change; the
 * author applies it or keeps talking. Nothing changes without "Apply".
 * @param {{ target: string, label: string, by: string, job: any, notify: (m: string, kind?: string) => void, onApplied: () => void, onClose: () => void }} props
 */
export default function OutlineChat({ target, label, by, job, notify, onApplied, onClose }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const end = useRef(null);
  const mine = job?.kind === 'outline-chat';
  const thinking = mine && job.status === 'running';
  const busy = job?.status === 'running';
  const load = () => call('outlineChat.thread', target).then(setMsgs).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [target]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mine || job.status === 'running') return;
    if (job.status === 'error') notify(job.error, 'error');
    load();
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [msgs.length, thinking]);

  const send = () => {
    const m = text.trim();
    if (!m || busy) return;
    if (!by) return notify('Pick who works it out first.', 'error');
    setMsgs(x => [...x, { id: 'pending', role: 'author', text: m }]);
    setText('');
    call('outlineChat.send', { target, message: m, by }).catch(e => { notify(e.message, 'error'); load(); });
  };
  const apply = id => call('outlineChat.apply', target, id).then(() => { notify('Applied to the outline.'); load(); onApplied(); }).catch(e => notify(e.message, 'error'));
  const clear = () => { if (window.confirm('Forget this conversation? The outline stays as it is.')) call('outlineChat.clear', target).then(setMsgs).catch(e => notify(e.message, 'error')); };

  return (
    <section className="outline-chat" role="dialog" aria-label={`Talk through: ${label}`} data-tour="outline-chat">
      <header className="row">
        <b className="grow">Talk through: {label}</b>
        <span className="muted small" title="Change it under “Who works it out”">{by === 'claude' ? 'Claude' : by || 'no AI picked'}</span>
        <button className="icon small" title="Forget this conversation" aria-label="Forget this conversation" disabled={!msgs.length || busy} onClick={clear}>⟲</button>
        <button className="icon small" title="Close" aria-label="Close the conversation" onClick={onClose}>×</button>
      </header>
      <div className="outline-chat-log" aria-live="polite">
        {!msgs.length && <p className="muted small">Say where you want this part to go: “the arc is too slow”, “Teo should betray her at the midpoint”, “what if the twist came earlier?”. The AI answers, asks when it is unsure, and proposes a change you can apply. It keeps your Story Bible.</p>}
        {msgs.map(m => (
          <div key={m.id} className={`outline-chat-msg ${m.role}`}>
            {m.text.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}
            {m.proposal && <Proposal p={m.proposal} />}
            {m.proposal && (m.applied ? <span className="tag">applied</span> : <button className="primary small" disabled={busy} onClick={() => apply(m.id)}>Apply this change</button>)}
          </div>
        ))}
        {thinking && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
        <div ref={end} />
      </div>
      <div className="outline-chat-input row">
        <textarea rows={2} className="grow" value={text} onChange={e => setText(e.target.value)} aria-label="Your message"
          placeholder="Where should it go? (Enter sends, Shift+Enter for a new line)"
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        {thinking ? <button onClick={() => call('job.cancel')}>Stop</button> : <button className="primary" disabled={!text.trim() || busy} onClick={send}>Send</button>}
      </div>
    </section>
  );
}

/** What a proposal would change, before it is applied. @param {{ p: any }} props */
function Proposal({ p }) {
  return (
    <div className="outline-chat-proposal">
      <div className="muted small">Proposed change</div>
      {p.story && p.story.split(/\n\s*\n/).map((x, i) => <p key={i} className="small">{x}</p>)}
      {p.arc && <><b className="small">{p.arc.name} · chapters {p.arc.from}–{p.arc.to}</b><p className="small">{p.arc.summary}</p></>}
      {p.chapters && <ol className="small">{p.chapters.map(c => <li key={c.number} value={c.number}><b>{c.title}</b>: {c.summary}{c.happens?.length ? ` Must happen: ${c.happens.join('; ')}.` : ''}</li>)}</ol>}
    </div>
  );
}
