import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';

const NEED = { recommended: 'Recommended', optional: 'Optional' };

/**
 * What Inkwright works best with on this PC, and one-click installs for what is missing (ADR 030). Used as the first
 * step of the setup wizard and in Settings. Nothing is installed without a click and a confirmation.
 */
export default function SetupCheck({ ctx }) {
  const { bgJob: job, notify } = ctx;   // installs and downloads run in the background lane (ADR 032)
  const [r, setR] = useState(null);
  const [checking, setChecking] = useState(true);
  const queue = useRef([]);   // installs waiting for the one that runs

  const load = () => { call('setup.check').then(setR).catch(e => notify(e.message, 'error')).finally(() => setChecking(false)); };
  useEffect(load, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const busy = job?.status === 'running';
  useEffect(() => {
    if (!job || busy || !['setup', 'download'].includes(job.kind)) return;
    if (job.status === 'error') { notify(job.error, 'error'); queue.current = []; }
    load();
    const next = job.status !== 'error' && queue.current.shift();
    if (next) start(next, false);
  }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** @param {any} item @param {boolean} ask */
  function start(item, ask = true) {
    const a = item.action;
    if (a.kind === 'link') return call('shell.open', a.url);
    if (a.kind === 'login') return call('claude.login').then(() => notify('Sign in to Claude in the window that opened, then click Check again.'));
    if (ask && !window.confirm(`Install ${item.title}${item.size ? ` (${item.size})` : ''}?\n\nLicense: ${item.license}.${a.kind === 'winget' ? ' It is installed with the Windows Package Manager, which checks the installer. Windows may ask you to allow it.' : ' Each file is checked before it is used.'}`)) return;
    const run = a.kind === 'winget' ? call('setup.install', item.id) : a.kind === 'pull' ? call('ollama.pull', a.model) : call('images.install', a.id);
    return run.catch(e => notify(e.message, 'error'));
  }
  const missing = r ? r.items.filter(i => !i.ok && i.need === 'recommended' && ['winget', 'pull', 'model'].includes(i.action?.kind)) : [];
  const installAll = () => {
    if (!window.confirm(`Install ${missing.map(i => `${i.title}${i.size ? ` (${i.size})` : ''}`).join(', ')}?\n\nThey are installed one after another. Licenses: ${missing.map(i => `${i.title}: ${i.license}`).join('; ')}.`)) return;
    const [first, ...rest] = missing;
    queue.current = rest;
    start(first, false);
  };

  if (!r) return <p className="muted" aria-busy="true">Looking at what is installed on this PC…</p>;
  return (
    <div className="setup-check">
      <p className="setup-summary"><b>{r.summary}</b> <span className="muted small">{r.pc}.</span></p>
      <ul className="setup-list">
        {r.items.map(i => (
          <li key={i.id} className={`setup-item ${i.ok ? 'ok' : i.need}`}>
            <span className="setup-mark" aria-hidden="true">{i.ok ? '✓' : i.need === 'recommended' ? '!' : '–'}</span>
            <div className="grow">
              <b>{i.title}</b> <span className="tag">{i.ok ? 'Ready' : NEED[i.need]}</span>
              <div className="small muted">{i.why}</div>
              <div className="small">{i.detail}</div>
            </div>
            {!i.ok && i.action && (i.action.kind === 'after'
              ? <span className="small muted">Install {i.action.what} first</span>
              : <button disabled={busy && i.action.kind !== 'link' && i.action.kind !== 'login'} onClick={() => start(i)} aria-label={`${i.action.kind === 'link' ? 'Open the download page of' : i.action.kind === 'login' ? 'Sign in to' : 'Install'} ${i.title}`}>
                {i.action.kind === 'link' ? 'Download page' : i.action.kind === 'login' ? 'Sign in' : 'Install'}
              </button>)}
          </li>
        ))}
      </ul>
      <div className="row">
        {missing.length > 1 && <button className="primary" disabled={busy} onClick={installAll}>Install all recommended ({missing.length})</button>}
        <button disabled={checking} onClick={() => { setChecking(true); load(); }}>{checking ? 'Checking…' : 'Check again'}</button>
        {busy && ['setup', 'download'].includes(job.kind) && <span className="small muted" role="status">{job.stage}</span>}
      </div>
      <p className="small muted">Inkwright works without any of these: you can write by hand and add AI later. Nothing is installed without your click.</p>
    </div>
  );
}
