import { useEffect, useState } from 'react';
import { asButton } from '../keyboard.js';
import { call } from '../api.js';
import { CLAUDE_ONLY, local } from '../edition.js';
import { loadedText, modelLine } from '../ollamaInfo.js';
import { useSettingsPart } from '../settingsShown.js';
import ModelAdvisor from './ModelAdvisor.jsx';
import BakeOff from './BakeOff.jsx';
import Compare from './Compare.jsx';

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

/** Choose Claude (your own Claude sign-in) or Ollama (free, local), and get it working. @param {{ ctx: any, compact?: boolean }} p */
export default function AISetup({ ctx, compact }) {
  const { ai, settings, saveSettings, refreshAI, notify } = ctx;
  const [busy, setBusy] = useState(false);
  const backend = settings.backend === 'ollama' ? 'ollama' : 'claude';
  const { at, off } = useSettingsPart('ai');

  const login = async () => {
    await call('claude.login');
    notify('A sign-in window opened. Sign in with your Claude account in the browser, then come back and press “Check again”.');
  };
  const recheck = async () => { setBusy(true); await refreshAI(); setBusy(false); };

  return (
    <div className={`ai-setup ${compact ? 'compact' : ''}`}>
      {!CLAUDE_ONLY && <div className="choice" {...at('choice')}>
        <label className={backend === 'claude' ? 'on' : ''}>
          <input type="radio" checked={backend === 'claude'} onChange={() => saveSettings({ backend: 'claude' }).then(refreshAI)} />
          <div><b>Claude</b> (recommended)<small>Uses your own Claude subscription through the Claude app on this PC. No API key, no extra cost. Best writing quality.</small></div>
        </label>
        <label className={backend === 'ollama' ? 'on' : ''}>
          <input type="radio" checked={backend === 'ollama'} onChange={() => saveSettings({ backend: 'ollama' }).then(refreshAI)} />
          <div><b>Ollama</b> (free, local)<small>Runs an open model on your own graphics card. Private and free, but slower and weaker prose.</small></div>
        </label>
      </div>}

      {backend === 'claude' && (
        <div className="status-box" {...at('account')}>
          {!ai ? <p>Checking…</p> : !ai.claude?.installed ? (
            <>
              <p className="bad">{local('Claude Code wasn’t found on this PC.')}</p>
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
      {backend === 'claude' && !compact && !CLAUDE_ONLY && <section className="local-writer" {...off(...LOCAL)}>
        <h3>Local writer (optional)</h3>
        <p className="small muted">For “Draft with the local writer”: Claude plans the scenes, a model on this PC writes the prose. Explicit scenes only ever go to this local model.</p>
        <LocalModels ctx={ctx} />
      </section>}
    </div>
  );
}

const LOCAL = ['recommend', 'bakeoff', 'compare', 'models', 'mature', 'kobold'];   // the settings of the local writer, for the search

/** Ollama status, the writer and helper model pickers and downloads. Shown for the Ollama backend, and as the
 * optional local writer next to Claude. */
function LocalModels({ ctx }) {
  const { ai, settings, saveSettings, refreshAI, notify } = ctx;
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState('');
  const recheck = async () => { setBusy(true); await refreshAI(); setBusy(false); };
  const [advise, setAdvise] = useState(false);
  const { at, off } = useSettingsPart('ai');
  return (
    <div data-tour="local-models">
      <div className="advisor-box" data-tour="recommend" {...at('recommend')}>
        <button onClick={() => setAdvise(a => !a)} aria-expanded={advise}>{advise ? 'Hide recommendations' : 'Recommend models for my PC'}</button>
        {advise && <ModelAdvisor ctx={ctx} />}
      </div>
      <details className="advisor-box" data-tour="bakeoff" {...at('bakeoff')}>
        <summary>Voice bake-off: compare models by reading</summary>
        {ai?.ollama?.running ? <BakeOff ctx={ctx} /> : <p className="muted small">Start Ollama first: the bake-off compares the models on this PC.</p>}
      </details>
      <details className="advisor-box" data-tour="compare" {...at('compare')}>
        <summary>Blind comparison: does a setting help?</summary>
        <Compare ctx={ctx} />
      </details>
      <div className="status-box" {...at('models')}>
        {!ai ? <p>Checking…</p> : !ai.ollama?.running ? (
          <>
            <p className="bad">Ollama isn’t running.</p>
            <p>Install it from <a href="#" onClick={e => { e.preventDefault(); call('shell.open', 'https://ollama.com/download'); }}>ollama.com</a>, then start it.</p>
            <button onClick={() => call('ollama.start').then(() => setTimeout(recheck, 2500)).catch(e => notify(e.message, 'error'))}>Start Ollama</button>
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
                return <div key={m.name} className="small"><span>{modelLine(m)}</span>{loaded && <span className={loaded.gpu >= 0.995 ? 'ok' : 'warn'}> · {loadedText(loaded)}</span>}{!m.local && <span className="warn"> · cloud model: never used for explicit chapters</span>}{m.writes === false && <span className="muted"> · for searching, it can’t write</span>}</div>;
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
      <label className="row" data-tour="mature-scenes" {...at('mature')}>Sexual scenes
        <select value={settings.matureScenes || 'explicit'} onChange={e => saveSettings({ matureScenes: e.target.value })}>
          <option value="explicit">Written out by the local writer</option>
          <option value="fade">Fade to black</option>
        </select>
      </label>
      <p className="small muted" {...off('mature')}>For chapters the local writer drafts. Such scenes always stay on this PC, and the checks for minors always run.</p>
      <KoboldBox ctx={ctx} />
    </div>
  );
}

/**
 * Optional: KoboldCpp writes the prose (DRY, XTC and the slop-phrase ban); Ollama keeps the helper. Inkwright can get
 * KoboldCpp, run it with a model Ollama already has, and start and stop it by itself (ADR 036).
 */
function KoboldBox({ ctx }) {
  const { settings, saveSettings, notify, job, bgJob } = ctx;
  const { at } = useSettingsPart('ai');
  const [st, setSt] = useState(null);
  const [own, setOwn] = useState(false);
  const on = settings.writerBackend === 'koboldcpp';
  const check = () => call('kobold.status').then(setSt).catch(e => notify(e.message, 'error'));
  useEffect(() => { if (on) check(); }, [on, settings.koboldHost, settings.koboldExe, job?.status, bgJob?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const busy = job?.status === 'running';
  const downloading = bgJob?.status === 'running';
  const install = async variant => {
    try {
      const rel = await call('kobold.release');
      const a = rel.assets.find(x => x.name === (variant === 'vulkan' ? 'koboldcpp-nocuda.exe' : 'koboldcpp.exe'));
      if (!a) return notify('That KoboldCpp file is not in the newest release. Download it by hand from github.com/LostRuins/koboldcpp/releases.', 'error');
      if (!window.confirm(`Download KoboldCpp ${rel.version} (${a.name}, ${(a.size / 1e6).toFixed(0)} MB) from KoboldCpp's GitHub page?\n\nIt goes into Inkwright's own folder and is checked before it is used.`)) return;
      await call('kobold.install', variant);
    } catch (e) { notify(e.message, 'error'); }
  };
  const pickExe = async () => { const p = await call('dialog.file', 'Pick koboldcpp.exe', ['exe']); if (p) saveSettings({ koboldExe: p }); };
  const pickGguf = async () => { const p = await call('dialog.file', 'Pick a model file (.gguf)', ['gguf']); if (p) saveSettings({ koboldModel: p, koboldTemplate: guessTemplate(p) }); };
  const models = st?.models || [];
  const picked = models.find(m => m.file === settings.koboldModel);
  return (
    <details className="status-box" open={on} data-tour="kobold" {...at('kobold')}>
      <summary>Write with KoboldCpp instead (advanced)</summary>
      <p className="small">KoboldCpp is another program that runs a model on your graphics card, like Ollama. It writes better prose than Ollama with the same model: it stops repeated phrases (DRY), makes the wording less predictable (XTC) and bans typical AI phrases while it writes. Ollama still runs the helper for checks. Inkwright starts and stops KoboldCpp for you, so only one model is on the card at a time.</p>
      <label className="check"><input type="checkbox" checked={on} onChange={e => saveSettings({ writerBackend: e.target.checked ? 'koboldcpp' : 'ollama' })} /> KoboldCpp writes the prose</label>
      {on && <ol className="kobold-steps small">
        <li><b>Get KoboldCpp.</b>{' '}
          {st?.installed ? <span className="ok">✓ Found ({st.exe}).</span> : <>
            <button className="small" disabled={downloading} onClick={() => install('cuda')}>Download for NVIDIA (about 660 MB)</button>{' '}
            <button className="small" disabled={downloading} onClick={() => install('vulkan')}>Other graphics card (about 90 MB)</button>
          </>}
          {' '}<button className="link small" onClick={pickExe}>I already have koboldcpp.exe…</button>
        </li>
        <li><b>Pick its model.</b> The list shows the .gguf files next to koboldcpp.exe (and in its models folder) and the models you have in Ollama, so nothing more to download.
          <select value={settings.koboldModel || ''} onChange={e => { const m = models.find(x => x.file === e.target.value); saveSettings({ koboldModel: e.target.value, ...(m ? { koboldTemplate: guessTemplate(m.name) } : {}) }); }} aria-label="KoboldCpp model">
            <option value="">— I start KoboldCpp myself —</option>
            {models.map(m => <option key={m.file} value={m.file}>{m.name} ({(m.size / 1e9).toFixed(1)} GB)</option>)}
            {settings.koboldModel && !picked && <option value={settings.koboldModel}>{settings.koboldModel.split(/[\\/]/).pop()}</option>}
          </select>
          {' '}<button className="link small" onClick={pickGguf}>Another .gguf file…</button>
        </li>
        <li><b>That’s it.</b> When the local writer starts, Inkwright starts KoboldCpp with that model (the first start takes a minute) and stops it again when Ollama needs the card.
          {' '}<button className="small" disabled={busy || !settings.koboldModel} onClick={() => call('kobold.start').catch(e => notify(e.message, 'error'))}>Start it now to test</button>
          {st?.state === 'inkwright' && <> <button className="small" onClick={() => call('kobold.stop').then(check)}>Stop it</button></>}
        </li>
      </ol>}
      {on && <details className="small">
        <summary>More settings</summary>
        <label className="row">Address<input value={settings.koboldHost || ''} onChange={e => saveSettings({ koboldHost: e.target.value })} /></label>
        <label className="row">Chat template
          <select value={settings.koboldTemplate || 'mistral'} onChange={e => saveSettings({ koboldTemplate: e.target.value })}>
            <option value="mistral">Mistral (Nemo, Rocinante, Cydonia, UnslopNemo)</option>
            <option value="chatml">ChatML (Mag-Mell, Qwen)</option>
          </select>
        </label>
        <label className="row">Context size<select value={settings.koboldContext || 16384} onChange={e => saveSettings({ koboldContext: Number(e.target.value) })}>{[8192, 12288, 16384, 24576, 32768].map(n => <option key={n} value={n}>{n.toLocaleString('en')} tokens</option>)}</select></label>
        <label className="row">Graphics card<select value={settings.koboldGpu || 'cuda'} onChange={e => saveSettings({ koboldGpu: e.target.value })}><option value="cuda">NVIDIA (CUDA)</option><option value="vulkan">Any card (Vulkan)</option><option value="cpu">No graphics card (slow)</option></select></label>
        <label className="row" title="How KoboldCpp picks words. Adaptive-P breaks the stock phrases that make prose sound machine-written; it needs KoboldCpp 1.105.2 or later and is used only there.">Word choice
          <select value={settings.koboldSampler || 'auto'} onChange={e => saveSettings({ koboldSampler: e.target.value })}>
            <option value="auto">Fresh (Adaptive-P when KoboldCpp has it)</option>
            <option value="classic">Classic (DRY + XTC)</option>
          </select>
        </label>
        {!own && <button className="link small" onClick={() => setOwn(true)}>Start KoboldCpp yourself instead?</button>}
        {own && <p className="muted">Pick “I start KoboldCpp myself” above, start koboldcpp.exe, choose your .gguf in its window and press Launch. Inkwright then uses it at the address above and never stops it.</p>}
      </details>}
      {on && st && (st.version ? <p className="ok small">✓ KoboldCpp {st.version} is running{st.model ? ` with ${st.model}` : ''}{st.state === 'external' ? ' (started by you)' : ''}.</p>
        : <p className="muted small">KoboldCpp isn’t running right now{settings.koboldModel ? ': Inkwright starts it when it is needed.' : `. Start it yourself at ${settings.koboldHost}, or pick a model above so Inkwright does it.`}</p>)}
      {on && <button className="small" onClick={check}>Check KoboldCpp</button>}
    </details>
  );
}

/** ChatML for Qwen-family models, Mistral for the rest (matches koboldRun.templateFor). @param {string} name */
function guessTemplate(name) { return /qwen|chatml|hermes|dolphin|yi-/i.test(String(name)) ? 'chatml' : 'mistral'; }
