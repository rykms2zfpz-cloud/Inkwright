// Clips (M10, ADR 022): a few seconds of movement from one of Inkwright's own pictures, made by Wan 2.2 in the local
// ComfyUI. One now, or a queue that renders one after another (for example overnight).
import { useEffect, useState } from 'react';
import { call } from '../api.js';

const label = it => `${it.kind === 'portrait' ? it.character : it.title || it.book || it.kind} · ${it.file.split('/').pop().replace(/[.]png$/i, '')}`;

/** @param {{ items: any[], job: any, notify: (m: string, k?: string) => void, canStart: boolean }} p */
export default function Clips({ items, job, notify, canStart }) {
  const [st, setSt] = useState(null);
  const [file, setFile] = useState('');
  const [motion, setMotion] = useState('');
  const [seconds, setSeconds] = useState(5);
  const load = () => call('images.clipStatus').then(setSt).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!job || job.status === 'running' || !['clip', 'comfy'].includes(job.kind)) return;
    if (job.kind === 'clip' && job.status === 'error') notify(job.error, 'error');
    load();
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const sources = items.filter(it => ['portrait', 'moment', 'cover'].includes(it.kind));
  const busy = job?.status === 'running';
  const pickFile = file || sources[0]?.file || '';
  const wan = st?.wan;
  const ready = wan?.ok || !wan?.checked;   // not checked yet: ComfyUI starts with the job and says what is missing
  const now = () => call('images.clip', pickFile, motion, seconds).catch(e => notify(e.message, 'error'));
  const add = () => call('images.clipQueue', pickFile, motion, seconds).then(q => { setSt({ ...st, queue: q }); setMotion(''); notify('Added to the clip queue.', 'info'); }).catch(e => notify(e.message, 'error'));
  const waiting = (st?.queue || []).filter(q => q.status === 'waiting');

  return (
    <section className="panel" data-tour="images-clips">
      <h3>Clips</h3>
      <p className="small muted">A few seconds of movement from one of your pictures, made on this PC with Wan 2.2. Describe what moves; names are left out and the same safety rules as for pictures apply. A clip takes a few minutes, so a queue can run while you sleep.</p>
      {wan?.checked && !wan.ok && <p className="warn small" role="note">ComfyUI can’t make clips yet. Missing: {wan.missing.join('; ')}.</p>}
      {!sources.length ? <p className="muted">Paint a portrait or a story moment first; clips start from one of your pictures.</p> : <>
        <label>Picture<select aria-label="Picture for the clip" value={pickFile} onChange={e => setFile(e.target.value)}>{sources.map(it => <option key={it.file} value={it.file}>{label(it)}</option>)}</select></label>
        <label>What moves<textarea aria-label="What moves in the clip" rows={2} value={motion} onChange={e => setMotion(e.target.value)} placeholder="She turns toward the sea, her coat moves in the wind, the camera slowly pushes in." /></label>
        <div className="row wrap">
          <label className="row">Length<select aria-label="Clip length" value={seconds} onChange={e => setSeconds(Number(e.target.value))}>{[3, 5, 8].map(s => <option key={s} value={s}>{s} seconds</option>)}</select></label>
          <span className="grow" />
          <button disabled={busy || !ready || !canStart || !motion.trim()} onClick={now}>Make the clip now</button>
          <button disabled={!motion.trim()} onClick={add}>Add to the queue</button>
        </div>
      </>}
      {(st?.queue || []).length > 0 && <div className="clip-queue">
        <div className="row"><h4>Queue</h4><span className="grow" /><button className="primary" disabled={busy || !waiting.length || !canStart} onClick={() => call('images.clipRun').catch(e => notify(e.message, 'error'))}>Make {waiting.length} queued clip{waiting.length === 1 ? '' : 's'}</button></div>
        <ul>{st.queue.map(q => <li key={q.id} className={q.status}>
          <b>{q.file.split('/').pop().replace(/[.]png$/i, '')}</b> · {q.seconds} s · “{q.motion}” · <span className={q.status === 'failed' ? 'warn' : 'muted'}>{q.status === 'failed' ? `failed: ${q.error}` : q.status}</span>
          {q.status !== 'rendering' && <button className="link" onClick={() => call('images.clipDequeue', q.id).then(x => setSt({ ...st, queue: x }))}>Remove</button>}
        </li>)}</ul>
      </div>}
      {(st?.clips || []).length > 0 && <div className="clip-grid">{st.clips.map(c => <figure key={c.file}>
        <video src={c.url} controls loop muted playsInline preload="metadata" aria-label={`Clip from ${c.from || c.file}`} />
        <figcaption className="small muted">{c.seconds ? `${c.seconds} s · ` : ''}{c.motion || ''}{c.license ? ` · ${c.license}` : ''}</figcaption>
      </figure>)}</div>}
    </section>
  );
}
