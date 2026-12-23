import { useEffect, useState } from 'react';
import { call, on } from '../api.js';
import AISetup from '../components/AISetup.jsx';
import SetupCheck from '../components/SetupCheck.jsx';
import { THEMES } from '../theme.js';
import { LAYOUTS, UI_SIZES } from '../layout.js';

const UPD_TEXT = {
  dev: () => 'Updates only run in the installed app.',
  checking: () => 'Checking…',
  latest: () => 'You have the newest version.',
  downloading: u => `Downloading ${u.version || 'update'}… ${u.percent || 0}%`,
  ready: u => `Version ${u.version} is downloaded and installs when you close Inkwright.`,
  verifying: u => `Checking the signature of ${u.version}…`,
  refused: u => u.message,
  error: u => `Couldn’t check for updates: ${u.message}`,
};

/** Crash reports (M11, ADR 025): kept on this PC only, redacted; the author looks at them, copies one or deletes them. */
function CrashReports() {
  const [list, setList] = useState(/** @type {any[] | null} */ (null));
  const [open, setOpen] = useState(/** @type {{ id: string, text: string } | null} */ (null));
  const [copied, setCopied] = useState('');
  useEffect(() => { call('crash.list').then(setList).catch(() => setList([])); }, []);
  const show = async id => { if (open?.id === id) { setOpen(null); return; } setOpen({ id, text: await call('crash.text', id) }); };
  return (
    <section className="card" data-tour="crash-reports">
      <h2>Crash reports</h2>
      <p className="muted small">When something goes wrong, Inkwright keeps a short report <b>on this PC only</b>. Folder paths, your user name, keys, e-mail addresses and text from your book are removed first. Nothing is sent anywhere: to report a bug, copy a report and paste it into a GitHub issue or an e-mail.</p>
      {list === null ? <p className="muted small">Loading…</p> : !list.length ? <p className="muted small">No crash reports. Good.</p> : (
        <>
          <ul className="crash-list">
            {list.map(r => (
              <li key={r.id}>
                <div className="row">
                  <span className="small"><b>{new Date(r.at).toLocaleString()}</b> · {r.kind} · {r.message.slice(0, 90)}</span>
                  <button className="small" aria-expanded={open?.id === r.id} onClick={() => show(r.id)}>{open?.id === r.id ? 'Hide' : 'Look at it'}</button>
                  <button className="small" onClick={async () => { await call('crash.copy', r.id); setCopied(r.id); setTimeout(() => setCopied(''), 2000); }}>{copied === r.id ? 'Copied' : 'Copy'}</button>
                </div>
                {open?.id === r.id && <pre className="crash-text" aria-label="The report, exactly as it would be shared">{open.text}</pre>}
              </li>
            ))}
          </ul>
          <button onClick={async () => { setList(await call('crash.clear')); setOpen(null); }}>Delete all reports</button>
        </>
      )}
    </section>
  );
}

export default function Settings({ ctx }) {
  const { settings, saveSettings, refreshAI } = ctx;
  const [version, setVersion] = useState('');
  const [upd, setUpd] = useState({});
  useEffect(() => { call('app.version').then(setVersion); call('update.state').then(setUpd); return on('update', setUpd); }, []);
  const s = settings;
  const set = patch => saveSettings(patch);
  const claude = s.backend !== 'ollama';
  return (
    <div className="page narrow">
      <h1>Settings</h1>
      <section className="card" data-tour="setup-check"><h2>Programs</h2><SetupCheck ctx={ctx} /></section>
      <section className="card"><h2>AI</h2><AISetup ctx={ctx} /></section>
      {claude ? (
        <section className="card">
          <h2>Claude</h2>
          <p className="muted small">Each person uses their own Claude account: Inkwright runs the Claude Code program that comes with the Claude desktop app, signed in to your plan. Usage counts against your plan’s limits; nothing is billed through an API key.</p>
          <div className="grid3">
            {[['claudePlanModel', 'Planning & checks'], ['claudeWriteModel', 'Writing chapters'], ['claudeChatModel', 'Muse & notes']].map(([k, l]) => (
              <label key={k}>{l}<select value={s[k]} onChange={e => set({ [k]: e.target.value })}><option value="opus">Opus (best, uses most)</option><option value="sonnet">Sonnet (balanced)</option><option value="haiku">Haiku (fast, light)</option></select></label>
            ))}
          </div>
          <label>Effort<select value={s.claudeEffort} onChange={e => set({ claudeEffort: e.target.value })}><option value="">Claude’s default</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <label>Claude Code program (leave empty to find it automatically)<input value={s.claudePath} onChange={e => set({ claudePath: e.target.value })} onBlur={refreshAI} placeholder="C:\…\claude.exe" /></label>
        </section>
      ) : (
        <section className="card">
          <h2>Ollama</h2>
          <label>Address<input value={s.ollamaHost} onChange={e => set({ ollamaHost: e.target.value })} onBlur={refreshAI} /></label>
          <div className="grid4">
            <label>Context size<select value={s.numCtx} onChange={e => set({ numCtx: Number(e.target.value) })}>{[8192, 16384, 32768, 65536, 131072].map(n => <option key={n} value={n}>{n.toLocaleString('en')}</option>)}</select></label>
            <label>Temperature<input type="number" step={0.05} min={0} max={2} value={s.temperature} onChange={e => set({ temperature: Number(e.target.value) })} /></label>
            <label>min_p<input type="number" step={0.01} min={0} max={1} value={s.minP} onChange={e => set({ minP: Number(e.target.value) })} /></label>
            <label>Repeat penalty<input type="number" step={0.01} min={1} max={2} value={s.repeatPenalty} onChange={e => set({ repeatPenalty: Number(e.target.value) })} /></label>
          </div>
          <p className="muted small">A bigger context lets the writer read more of your story bible and earlier chapters, but needs more graphics memory.</p>
        </section>
      )}
      <section className="card">
        <h2>Images</h2>
        <p className="muted small">Pictures are painted by ComfyUI on this PC. Inkwright finds it by itself in the usual places; pick its folder if it doesn’t.</p>
        <label>ComfyUI folder<span className="row"><input value={s.comfyPath} onChange={e => set({ comfyPath: e.target.value })} placeholder="Found automatically" /><button onClick={() => call('dialog.folder', 'The ComfyUI folder').then(p => p && set({ comfyPath: p }))}>Choose…</button></span></label>
        <label>Address<input value={s.comfyHost} onChange={e => set({ comfyHost: e.target.value })} /></label>
        <p className="muted small">Only a ComfyUI on this PC (127.0.0.1) is used: ComfyUI has no password.</p>
      </section>
      <section className="card">
        <h2>Editor</h2>
        <div className="grid4">
          <label>Font<select value={s.editorFont} onChange={e => set({ editorFont: e.target.value })}>{['Georgia', 'Cambria', 'Palatino Linotype', 'Garamond', 'Segoe UI', 'Calibri', 'Consolas'].map(f => <option key={f}>{f}</option>)}</select></label>
          <label>Size<input type="number" min={12} max={28} value={s.editorSize} onChange={e => set({ editorSize: Number(e.target.value) })} /></label>
          <label>Line width<input type="number" min={480} max={1200} step={20} value={s.lineWidth} onChange={e => set({ lineWidth: Number(e.target.value) })} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={s.smartQuotes} onChange={e => set({ smartQuotes: e.target.checked })} /> Smart quotes while typing</label>
        <label className="check"><input type="checkbox" checked={!!s.typewriter} onChange={e => set({ typewriter: e.target.checked })} /> Typewriter: the line you write stays in the middle</label>
        <label className="check"><input type="checkbox" checked={!!s.dimOthers} onChange={e => set({ dimOthers: e.target.checked })} /> Focus mode: dim the other paragraphs</label>
      </section>
      <section className="card">
        <h2>Look</h2>
        <div className="grid3">
          <label>Theme<select value={s.theme || 'system'} onChange={e => set({ theme: e.target.value })}>{THEMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label>UI size<select value={s.uiScale || 1} onChange={e => set({ uiScale: Number(e.target.value) })}>{UI_SIZES.map(z => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</select></label>
          <label>Layout<select value={s.ultrawide || 'auto'} onChange={e => set({ ultrawide: e.target.value })}>{LAYOUTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
        </div>
        <p className="muted small">UI size scales everything (also Ctrl + / Ctrl − in the View menu). Ultrawide mode uses the whole width of a 21:9 monitor: four columns while writing, with bigger text instead of longer lines. Automatic turns it on for windows 2560 px and wider.</p>
      </section>
      <section className="card">
        <h2>Files</h2>
        <div className="row"><span>New novels go to <b>{s.novelsFolder}</b></span><button onClick={async () => { const d = await call('dialog.folder', 'Folder for new novels'); if (d) set({ novelsFolder: d }); }}>Change…</button></div>
        <p className="muted small">A novel is a normal folder: chapters as Markdown files, plus a hidden .margin folder with Inkwright’s data (the same format as Margin on the Mac). Back it up or sync it with OneDrive/Dropbox like any folder.</p>
        <label className="check"><input type="checkbox" checked={s.jumpList !== false} onChange={e => set({ jumpList: e.target.checked })} /> Show recent novels when I right-click Inkwright in the taskbar</label>
      </section>
      <section className="card">
        <h2>Updates</h2>
        <label className="check"><input type="checkbox" checked={s.autoUpdate !== false} onChange={e => set({ autoUpdate: e.target.checked })} /> Check GitHub for a new version on startup and download it automatically</label>
        <div className="row">
          <button onClick={() => call('update.check').then(setUpd)} disabled={['checking', 'downloading', 'verifying'].includes(upd.state)}>Check now</button>
          {upd.state === 'ready' && <button className="primary" onClick={() => call('update.install')}>Restart and update to {upd.version}</button>}
          <span className="muted small">{UPD_TEXT[upd.state]?.(upd) || ''}</span>
        </div>
      </section>
      <CrashReports />
      <p className="muted small">Inkwright {version}</p>
    </div>
  );
}
