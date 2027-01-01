import { useState } from 'react';
import { call } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import AISetup from './AISetup.jsx';
import SetupCheck from './SetupCheck.jsx';

const STEPS = CLAUDE_ONLY ? ['Claude', 'Start'] : ['Your PC', 'AI setup', 'Start'];

/**
 * First-run wizard (HANDOFF 16.1, ADR 030): what is installed on this PC (with installs for what is missing) →
 * AI setup → create or open a novel. Every step can be skipped; "Skip setup" ends it. Finishing or skipping sets
 * `onboarded`.
 */
export default function Wizard({ ctx, onOpen, onCreate, onTour }) {
  const { saveSettings, notify } = ctx;
  const [step, setStep] = useState(0);

  const at = CLAUDE_ONLY ? step + 1 : step;   // without the look at installed programs
  const finish = () => saveSettings({ onboarded: true });
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());
  const openFolder = async () => {
    const d = await call('dialog.folder', 'Open a novel folder (Markdown chapters, or a Margin novel)');
    if (!d) return;
    try { const info = await call('library.open', d); await finish(); onOpen(info); } catch (e) { notify(e.message, 'error'); }
  };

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
          {at === 0 && <>
            <h2>Your PC</h2>
            <p>Inkwright works best with a few free programs. This is what it found; install what is missing with one click, or skip it and add it later in Settings.</p>
            <SetupCheck ctx={ctx} />
          </>}
          {at === 1 && <>
            <h2>{CLAUDE_ONLY ? 'Sign in to Claude' : 'Choose your AI'}</h2>
            <p>{CLAUDE_ONLY ? 'Inkwright plans and writes with your own Claude plan. Everything else works without it, and you can sign in later in Settings.' : 'Claude plans and reviews; a local model on your PC can write the prose. You can change this any time in Settings.'}</p>
            <AISetup ctx={ctx} />
          </>}
          {at === 2 && <>
            <h2>Start</h2>
            {onTour && <div className="card inset tour-offer">
              <b>New to Inkwright? Take the tour first (recommended).</b>
              <p className="muted">A few minutes, step by step, with a sample novel: planning, writing, the side panels and where everything is. Your own novels are not touched. You can start it again any time from Help.</p>
              <button className="primary" onClick={async () => { await finish(); onTour(); }}>Take the tour</button>
            </div>}
            <p>Or start right away:</p>
            <div className="row wrap start-choices">
              <button className={onTour ? '' : 'primary'} onClick={async () => { await finish(); onCreate(); }}>Create a novel</button>
              <button onClick={openFolder}>Open a novel folder…</button>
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
