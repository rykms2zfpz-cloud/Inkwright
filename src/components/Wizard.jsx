import { useEffect, useState } from 'react';
import { call } from '../api.js';
import AISetup from './AISetup.jsx';

const STEPS = ['AI setup', 'Your PC', 'Models', 'Start'];

/**
 * First-run wizard (HANDOFF 16.1): AI setup → your PC → model advice → create or open a novel.
 * Every step can be skipped; "Skip setup" ends it. Finishing or skipping sets `onboarded`.
 */
export default function Wizard({ ctx, onOpen, onCreate, onTour }) {
  const { saveSettings, notify } = ctx;
  const [step, setStep] = useState(0);
  const [hw, setHw] = useState(null);
  useEffect(() => { if (step >= 1 && !hw) call('hardware.detect').then(setHw).catch(() => setHw({ gpus: [], ramGB: 0, advice: null })); }, [step, hw]);

  const finish = () => saveSettings({ onboarded: true });
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());
  const openFolder = async () => {
    const d = await call('dialog.folder', 'Open a novel folder (Markdown chapters, or a Margin novel)');
    if (!d) return;
    try { const info = await call('library.open', d); await finish(); onOpen(info); } catch (e) { notify(e.message, 'error'); }
  };
  const a = hw?.advice;

  return (
    <div className="modal wizard-bg">
      <div className="wizard" role="dialog" aria-modal="true" aria-label="Set up Inkwright">
        <header>
          <h1>Welcome to Inkwright</h1>
          <ol className="steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>{s}</li>)}
          </ol>
          <p className="muted">Step {step + 1} of {STEPS.length}</p>
        </header>
        <section className="wizard-body">
          {step === 0 && <>
            <h2>Choose your AI</h2>
            <p>Claude plans and reviews; a local model on your PC can write the prose. You can change this any time in Settings.</p>
            <AISetup ctx={ctx} />
          </>}
          {step === 1 && <>
            <h2>Your PC</h2>
            {!hw ? <p className="muted">Looking at your PC…</p> : <ul className="hw">
              <li>{hw.gpus.length ? hw.gpus.map(g => `${g.name} · ${Math.round(g.vramMB / 1024)} GB graphics memory`).join('; ') : 'No NVIDIA graphics card found.'}</li>
              <li>{hw.ramGB} GB of memory{hw.cores ? ` · ${hw.cores} processor threads` : ''}</li>
            </ul>}
            <p className="muted">Nothing is installed or sent anywhere; this only reads what your PC has.</p>
          </>}
          {step === 2 && <>
            <h2>Models</h2>
            {!a ? <p className="muted">No suggestion without the PC check.</p> : <>
              <p>{a.note}</p>
              <div className="card">
                <p><b>Suggested writer model:</b> {a.writer.label} ({a.writer.quant}, {a.writer.size})</p>
                <p className="mono">{a.writer.model}</p>
                <button onClick={() => call('ollama.pull', a.writer.model).then(() => notify('Downloading the model with Ollama. Progress is in the task panel at the bottom.')).catch(e => notify(e.message, 'error'))}>Install with Ollama</button>
              </div>
              <p className="muted">Needs Ollama (free, from ollama.com). A better recommender that tests models on your PC comes later.</p>
            </>}
          </>}
          {step === 3 && <>
            <h2>Start</h2>
            <div className="row wrap start-choices">
              <button className="primary" onClick={async () => { await finish(); onCreate(); }}>Create a novel</button>
              <button onClick={openFolder}>Open a novel folder…</button>
              {onTour && <button onClick={async () => { await finish(); onTour(); }}>Take the tour</button>}
            </div>
          </>}
        </section>
        <footer className="row">
          <button className="link" onClick={finish}>Skip setup</button>
          <span className="grow" />
          {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
          <button onClick={next}>Skip this step</button>
          {step < STEPS.length - 1 && <button className="primary" onClick={next}>Next</button>}
        </footer>
      </div>
    </div>
  );
}
