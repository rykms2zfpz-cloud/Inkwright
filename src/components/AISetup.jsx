import { useEffect, useState } from 'react';
import { asButton } from '../keyboard.js';
import { call } from '../api.js';
import { loadedText, modelLine } from '../ollamaInfo.js';
import ModelAdvisor from './ModelAdvisor.jsx';
import BakeOff from './BakeOff.jsx';

export function AIBadge({ ai, settings, onClick }) {
  if (!ai) return <div className="ai-badge muted" {...asButton} onClick={onClick}>Checking AI…</div>;
  const claude = settings.backend !== 'ollama';
  const ok = claude ? ai.claude?.loggedIn : ai.ollama?.running && ai.ollama?.model;
  const label = claude ? (ok ? 'Claude signed in' : 'Claude: not signed in') : (ok ? `Ollama · ${ai.ollama.model}` : 'Ollama not ready');
  return (
    <div className={`ai-badge ${ok ? 'ok' : 'bad'}`} {...asButton} onClick={onClick} title={`${label} (AI settings)`}>
      <i /><span className="lbl">{label}</span>
    </div>
  );
}

const SUGGESTED = [
  ['qwen3:14b', 'Good all-rounder, ~9 GB, needs 12 GB+ VRAM'],
  ['gemma3:12b', 'Natural prose, ~8 GB'],
  ['mistral-nemo:12b', 'Creative writing, long context, ~7 GB'],
  ['llama3.1:8b', 'Small and fast, ~5 GB (weaker prose)'],
];

/** Choose Claude (your own Claude sign-in) or Ollama (free, local), and get it working. */
export default function AISetup({ ctx, compact }) {
  const { ai, settings, saveSettings, refreshAI, notify } = ctx;
  const [busy, setBusy] = useState(false);
  const backend = settings.backend === 'ollama' ? 'ollama' : 'claude';

  const login = async () => {
    await call('claude.login');
    notify('A sign-in window opened. Sign in with your Claude account in the browser, then come back and press “Check again”.');
  };
  const recheck = async () => { setBusy(true); await refreshAI(); setBusy(false); };

  return (
    <div className={`ai-setup ${compact ? 'compact' : ''}`}>
      <div className="choice">
        <label className={backend === 'claude' ? 'on' : ''}>
          <input type="radio" checked={backend === 'claude'} onChange={() => saveSettings({ backend: 'claude' }).then(refreshAI)} />
          <div><b>Claude</b> (recommended)<small>Uses your own Claude subscription through the Claude app on this PC. No API key, no extra cost. Best writing quality.</small></div>
        </label>
        <label className={backend === 'ollama' ? 'on' : ''}>
          <input type="radio" checked={backend === 'ollama'} onChange={() => saveSettings({ backend: 'ollama' }).then(refreshAI)} />
          <div><b>Ollama</b> (free, local)<small>Runs an open model on your own graphics card. Private and free, but slower and weaker prose.</small></div>
        </label>
      </div>

      {backend === 'claude' && (
        <div className="status-box">
          {!ai ? <p>Checking…</p> : !ai.claude?.installed ? (
            <>
              <p className="bad">Claude Code wasn’t found on this PC.</p>
              <ol>
                <li>Install the <a href="#" onClick={e => { e.preventDefault(); call('shell.open', 'https://claude.ai/download'); }}>Claude desktop app</a> and open it once, <i>or</i> install Claude Code (<a href="#" onClick={e => { e.preventDefault(); call('shell.open', 'https://docs.claude.com/en/docs/claude-code/setup'); }}>instructions</a>).</li>
                <li>Then press “Check again”. If it’s installed somewhere unusual, set its path in Settings.</li>
              </ol>
            </>
          ) : ai.claude.loggedIn ? (
            <p className="ok">✓ Signed in{ai.claude.email ? ` as ${ai.claude.email}` : ''}{ai.claude.method ? ` (${ai.claude.method})` : ''}. Inkwright uses your Claude plan’s usage.</p>
          ) : (
            <>
              <p className="bad">Claude is installed but not signed in.</p>
              <p>Press the button: a small window opens and your browser asks you to sign in to <b>your own</b> Claude account (Pro or Max plan). Inkwright never sees your password.</p>
              <button className="primary" onClick={login}>Sign in with Claude</button>
            </>
          )}
          <button onClick={recheck} disabled={busy}>{busy ? 'Checking…' : 'Check again'}</button>
        </div>
      )}

      {backend === 'ollama' && <LocalModels ctx={ctx} />}
      {backend === 'claude' && !compact && <section className="local-writer">
        <h3>Local writer (optional)</h3>
        <p className="small muted">For “Draft with the local writer”: Claude plans the scenes, a model on this PC writes the prose. Explicit scenes only ever go to this local model.</p>
        <LocalModels ctx={ctx} />
      </section>}
    </div>
  );
}

/** Ollama status, the writer and helper model pickers and downloads. Shown for the Ollama backend, and as the
 * optional local writer next to Claude. */
function LocalModels({ ctx }) {
  const { ai, settings, saveSettings, refreshAI, notify } = ctx;
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState('');
  const recheck = async () => { setBusy(true); await refreshAI(); setBusy(false); };
  const [advise, setAdvise] = useState(false);
  return (
    <div data-tour="local-models">
      <div className="advisor-box" data-tour="recommend">
        <button onClick={() => setAdvise(a => !a)} aria-expanded={advise}>{advise ? 'Hide recommendations' : 'Recommend models for my PC'}</button>
        {advise && <ModelAdvisor ctx={ctx} />}
      </div>
      <details className="advisor-box" data-tour="bakeoff">
        <summary>Voice bake-off: compare models by reading</summary>
        {ai?.ollama?.running ? <BakeOff ctx={ctx} /> : <p className="muted small">Start Ollama first: the bake-off compares the models on this PC.</p>}
      </details>
      <div className="status-box">
        {!ai ? <p>Checking…</p> : !ai.ollama?.running ? (
          <>
            <p className="bad">Ollama isn’t running.</p>
            <p>Install it from <a href="#" onClick={e => { e.preventDefault(); call('shell.open', 'https://ollama.com/download'); }}>ollama.com</a>, then start it.</p>
            <button onClick={() => call('ollama.start').then(() => setTimeout(recheck, 2500))}>Start Ollama</button>
          </>
        ) : (
          <>
            <p className="ok">✓ Ollama {ai.ollama.version} is running.</p>
            <label className="row">Writer model
              <select value={settings.ollamaModel} onChange={e => saveSettings({ ollamaModel: e.target.value }).then(refreshAI)}>
                <option value="">Pick a model…</option>
                {(ai.ollama.models || []).map(m => <option key={m.name || m} value={m.name || m}>{m.name || m}</option>)}
              </select>
            </label>
            <label className="row">Helper model
              <select data-tour="helper-model" value={settings.helperModel || ''} onChange={e => saveSettings({ helperModel: e.target.value }).then(refreshAI)}>
                <option value="">Same as the writer (no switching)</option>
                {(ai.ollama.models || []).map(m => <option key={m.name || m} value={m.name || m}>{m.name || m}</option>)}
              </select>
            </label>
            <p className="small">The helper runs the safety and continuity checks. Only one model fits on the graphics card at a time, so a different helper means a short pause each time Inkwright switches; the job shows how long it took.</p>
            {(ai.ollama.details || []).length > 0 && <details className="ollama-models">
              <summary>On this PC ({ai.ollama.details.length})</summary>
              {ai.ollama.details.map(m => {
                const loaded = (ai.ollama.loaded || []).find(l => l.name === m.name);
                return <div key={m.name} className="small"><span>{modelLine(m)}</span>{loaded && <span className={loaded.gpu >= 0.995 ? 'ok' : 'warn'}> · {loadedText(loaded)}</span>}{!m.local && <span className="warn"> · cloud model: never used for explicit chapters</span>}</div>;
              })}
              {(ai.ollama.loaded || []).length > 0 && <button className="small" onClick={() => call('ollama.unloadAll').then(recheck).catch(e => notify(e.message, 'error'))}>Free the graphics card</button>}
            </details>}
            <details>
              <summary>Download a model</summary>
              {SUGGESTED.map(([m, d]) => <div key={m} className="row"><button onClick={() => window.confirm(`Download ${m}? ${d}\n\nIt downloads in the background; you can keep working.`) && call('ollama.pull', m).catch(e => notify(e.message, 'error'))}>Get {m}</button><small>{d}</small></div>)}
              <div className="row"><input placeholder="other model, e.g. qwen3:32b" value={pull} onChange={e => setPull(e.target.value)} /><button disabled={!pull} onClick={() => call('ollama.pull', pull).catch(e => notify(e.message, 'error'))}>Download</button></div>
            </details>
          </>
        )}
        <button onClick={recheck} disabled={busy}>{busy ? 'Checking…' : 'Check again'}</button>
      </div>
      <KoboldBox ctx={ctx} />
    </div>
  );
}

/** Optional: KoboldCpp writes the prose (DRY, XTC and the slop-phrase ban); Ollama keeps the helper. */
function KoboldBox({ ctx }) {
  const { settings, saveSettings, notify } = ctx;
  const [st, setSt] = useState(null);
  const on = settings.writerBackend === 'koboldcpp';
  const check = () => call('kobold.status').then(setSt).catch(e => notify(e.message, 'error'));
  useEffect(() => { if (on) check(); }, [on, settings.koboldHost]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <details className="status-box" open={on} data-tour="kobold">
      <summary>Write with KoboldCpp instead (advanced)</summary>
      <p className="small">KoboldCpp runs one model file you start it with. Its samplers stop repeated phrases (DRY), make the wording less predictable (XTC) and ban typical AI phrases while it writes. Ollama still runs the helper.</p>
      <label className="check"><input type="checkbox" checked={on} onChange={e => saveSettings({ writerBackend: e.target.checked ? 'koboldcpp' : 'ollama' })} /> KoboldCpp writes the prose</label>
      {on && <>
        <label className="row">Address<input value={settings.koboldHost || ''} onChange={e => saveSettings({ koboldHost: e.target.value })} /></label>
        <label className="row">Chat template
          <select value={settings.koboldTemplate || 'mistral'} onChange={e => saveSettings({ koboldTemplate: e.target.value })}>
            <option value="mistral">Mistral (Nemo, Rocinante, Cydonia, UnslopNemo)</option>
            <option value="chatml">ChatML (Mag-Mell, Qwen)</option>
          </select>
        </label>
        {st && (st.version ? <p className="ok small">✓ KoboldCpp {st.version} is running{st.model ? ` with ${st.model}` : ''}.</p>
          : <p className="bad small">KoboldCpp isn’t running at {settings.koboldHost}. Start it with your model file, then check again.</p>)}
        <button className="small" onClick={check}>Check KoboldCpp</button>
      </>}
    </details>
  );
}
