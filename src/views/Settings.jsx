import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call, on } from '../api.js';
import AISetup from '../components/AISetup.jsx';
import SetupCheck from '../components/SetupCheck.jsx';
import Sections, { Section } from '../components/Sections.jsx';
import { useAsked } from '../askPage.js';
import { findSettings, isShown, settingsHint, SETTINGS, settingsParts } from '../settingsFind.js';
import { SettingsFound, useSettingsPart } from '../settingsShown.js';
import { CLAUDE_ONLY, MAC } from '../edition.js';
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
    <Section id="crash" className="card" data-tour="crash-reports">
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
    </Section>
  );
}

/** How Claude is used. @param {{ s: any, set: (patch: any) => void, refreshAI: () => void }} props */
function Claude({ s, set, refreshAI }) {
  const { at, off } = useSettingsPart('claude');
  return (
    <Section id="claude" className="card">
      <p className="muted small" {...off('about')}>Each person uses their own Claude account: Inkwright runs the Claude Code program that comes with the Claude desktop app, signed in to your plan. Usage counts against your plan’s limits; nothing is billed through an API key.</p>
      <div className="grid3" {...at('models')}>
        {[['claudePlanModel', 'Planning & checks'], ['claudeWriteModel', 'Writing chapters'], ['claudeChatModel', 'Muse & notes']].map(([k, l]) => (
          <label key={k}>{l}<select value={s[k]} onChange={e => set({ [k]: e.target.value })}><option value="opus">Opus (best, uses most)</option><option value="sonnet">Sonnet (balanced)</option><option value="haiku">Haiku (fast, light)</option></select></label>
        ))}
      </div>
      <label {...at('effort')}>Effort<select value={s.claudeEffort} onChange={e => set({ claudeEffort: e.target.value })}><option value="">Claude’s default</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label {...at('path')}>Claude Code program (leave empty to find it automatically)<input value={s.claudePath} onChange={e => set({ claudePath: e.target.value })} onBlur={refreshAI} placeholder={MAC ? '/Users/…/claude' : 'C:\\…\\claude.exe'} /></label>
    </Section>
  );
}

/** How Ollama is used. @param {{ s: any, set: (patch: any) => void, refreshAI: () => void }} props */
function Ollama({ s, set, refreshAI }) {
  const { at, off } = useSettingsPart('ollama');
  return (
    <Section id="ollama" className="card">
      <label {...at('address')}>Address<input value={s.ollamaHost} onChange={e => set({ ollamaHost: e.target.value })} onBlur={refreshAI} /></label>
      <div className="grid4" {...at('writing')}>
        <label>Context size<select value={s.numCtx} onChange={e => set({ numCtx: Number(e.target.value) })}>{[8192, 16384, 32768, 65536, 131072].map(n => <option key={n} value={n}>{n.toLocaleString('en')}</option>)}</select></label>
        <label>Temperature<input type="number" step={0.05} min={0} max={2} value={s.temperature} onChange={e => set({ temperature: Number(e.target.value) })} /></label>
        <label>min_p<input type="number" step={0.01} min={0} max={1} value={s.minP} onChange={e => set({ minP: Number(e.target.value) })} /></label>
        <label>Repeat penalty<input type="number" step={0.01} min={1} max={2} value={s.repeatPenalty} onChange={e => set({ repeatPenalty: Number(e.target.value) })} /></label>
      </div>
      <p className="muted small" {...off('writing')}>A bigger context lets the writer read more of your story bible and earlier chapters, but needs more graphics memory.</p>
    </Section>
  );
}

/** @param {{ s: any, set: (patch: any) => void }} props */
function Images({ s, set }) {
  const { at, off } = useSettingsPart('images');
  return (
    <Section id="images" className="card">
      <p className="muted small" {...off('folder')}>Pictures are painted by ComfyUI on this PC. Inkwright finds it by itself in the usual places; pick its folder if it doesn’t.</p>
      <label {...at('folder')}>ComfyUI folder<span className="row"><input value={s.comfyPath} onChange={e => set({ comfyPath: e.target.value })} placeholder="Found automatically" /><button onClick={() => call('dialog.folder', 'The ComfyUI folder').then(p => p && set({ comfyPath: p }))}>Choose…</button></span></label>
      <label {...at('address')}>Address<input value={s.comfyHost} onChange={e => set({ comfyHost: e.target.value })} /></label>
      <p className="muted small" {...off('address')}>Only a ComfyUI on this PC (127.0.0.1) is used: ComfyUI has no password.</p>
    </Section>
  );
}

/** The page the author writes on. @param {{ s: any, set: (patch: any) => void }} props */
function EditorPart({ s, set }) {
  const { at, off } = useSettingsPart('editor');
  return (
    <Section id="editor" className="card">
      <div className="grid4" {...off('font', 'size', 'width')}>
        <label {...at('font')}>Font<select value={s.editorFont} onChange={e => set({ editorFont: e.target.value })}>{['Georgia', 'Cambria', 'Palatino Linotype', 'Garamond', 'Segoe UI', 'Calibri', 'Consolas'].map(f => <option key={f}>{f}</option>)}</select></label>
        <label {...at('size')}>Size<input type="number" min={12} max={28} value={s.editorSize} onChange={e => set({ editorSize: Number(e.target.value) })} /></label>
        <label {...at('width')}>Line width<input type="number" min={480} max={1200} step={20} value={s.lineWidth} onChange={e => set({ lineWidth: Number(e.target.value) })} /></label>
      </div>
      <label {...at('start')}>A novel opens with<select value={s.startPage === 'write' ? 'write' : 'today'} onChange={e => set({ startPage: e.target.value })}><option value="today">Today: what waits for you</option><option value="write">Write: the chapter</option></select></label>
      <label className="check" {...at('quotes')}><input type="checkbox" checked={s.smartQuotes} onChange={e => set({ smartQuotes: e.target.checked })} /> Smart quotes while typing</label>
      <label className="check" {...at('typewriter')}><input type="checkbox" checked={!!s.typewriter} onChange={e => set({ typewriter: e.target.checked })} /> Typewriter: the line you write stays in the middle</label>
      <label className="check" {...at('dim')}><input type="checkbox" checked={!!s.dimOthers} onChange={e => set({ dimOthers: e.target.checked })} /> Focus mode: dim the other paragraphs</label>
      <label className="check" {...at('pointOut')}><input type="checkbox" checked={!!s.pointOut} onChange={e => set({ pointOut: e.target.checked })} /> Only point out, never rewrite: no AI changes the text of a chapter you have</label>
      <p className="muted small">Checks and hints stay. “Rewrite selection” and “Revise open chapter” are gone, and the Claude agent leaves your chapters alone. A chapter an AI edited can need a tag on Royal Road; new chapters an AI writes for you are not affected by this switch.</p>
    </Section>
  );
}

/** @param {{ s: any, set: (patch: any) => void }} props */
function Look({ s, set }) {
  const { at, off } = useSettingsPart('look');
  return (
    <Section id="look" className="card">
      <div className="grid3">
        <label {...at('theme')}>Theme<select value={s.theme || 'system'} onChange={e => set({ theme: e.target.value })}>{THEMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label {...at('size')}>UI size<select value={s.uiScale || 1} onChange={e => set({ uiScale: Number(e.target.value) })}>{UI_SIZES.map(z => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</select></label>
        <label {...at('layout')}>Layout<select value={s.ultrawide || 'auto'} onChange={e => set({ ultrawide: e.target.value })}>{LAYOUTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
      </div>
      <p className="muted small" {...off('size')}>UI size scales everything (also Ctrl + / Ctrl − in the View menu).</p>
      <p className="muted small" {...off('layout')}>Ultrawide mode uses the whole width of a 21:9 monitor: four columns while writing, with bigger text instead of longer lines. Automatic turns it on for windows 2560 px and wider.</p>
    </Section>
  );
}

/** @param {{ s: any, set: (patch: any) => void, novel?: any }} props */
function Files({ s, set, novel }) {
  const { at, off } = useSettingsPart('files');
  return (
    <Section id="files" className="card">
      <div className="row" {...at('folder')}><span>New novels go to <b>{s.novelsFolder}</b></span><button onClick={async () => { const d = await call('dialog.folder', 'Folder for new novels'); if (d) set({ novelsFolder: d }); }}>Change…</button></div>
      <p className="muted small" {...off('folder')}>A novel is a normal folder: chapters as Markdown files, plus a hidden .margin folder with Inkwright’s data (the same format as Margin on the Mac). Back it up or sync it with OneDrive/Dropbox like any folder.</p>
      {CLAUDE_ONLY && <p className="small" {...off('folder')}>To go on in Inkwright on Windows, take the whole novel folder there (iCloud Drive or a USB stick work) and choose Library › Open folder… Close the novel here first, and let the copy finish.
        {novel && <> <button className="small" onClick={() => call('shell.reveal')}>Show the folder of “{novel.title}”</button></>}</p>}
      {!MAC && <label className="check" {...at('jump')}><input type="checkbox" checked={s.jumpList !== false} onChange={e => set({ jumpList: e.target.checked })} /> Show recent novels when I right-click Inkwright in the taskbar</label>}
    </Section>
  );
}

/** @param {{ s: any, set: (patch: any) => void }} props */
function Updates({ s, set }) {
  const [upd, setUpd] = useState(/** @type {any} */ ({}));
  useEffect(() => { call('update.state').then(setUpd); return on('update', setUpd); }, []);
  const { at } = useSettingsPart('updates');
  return (
    <Section id="updates" className="card">
      <label className="check" {...at('auto')}><input type="checkbox" checked={s.autoUpdate !== false} onChange={e => set({ autoUpdate: e.target.checked })} /> Check GitHub for a new version on startup and download it automatically</label>
      <div className="row" {...at('now')}>
        <button onClick={() => call('update.check').then(setUpd)} disabled={['checking', 'downloading', 'verifying'].includes(upd.state)}>Check now</button>
        {upd.state === 'ready' && <button className="primary" onClick={() => call('update.install')}>Restart and update to {upd.version}</button>}
        <span className="muted small">{UPD_TEXT[upd.state]?.(upd) || ''}</span>
      </div>
    </Section>
  );
}

/**
 * Settings: one page of sections with a list at the side to jump to them, and a search that leaves only what fits.
 * @param {{ ctx: any }} props
 */
export default function Settings({ ctx }) {
  const { settings: s, saveSettings: set, refreshAI } = ctx;
  const [version, setVersion] = useState('');
  const [q, setQ] = useState('');
  const box = useRef(/** @type {HTMLInputElement | null} */ (null)), page = useRef(/** @type {HTMLDivElement | null} */ (null));
  const form = useRef(/** @type {{ jump: (id: string, item?: string) => void } | null} */ (null));
  useEffect(() => { call('app.version').then(setVersion); }, []);
  const found = useMemo(() => findSettings(q, s.backend), [q, s.backend]);
  const has = settingsParts(s.backend), parts = SETTINGS.filter(p => has.includes(p)).map(p => ({ id: p.id, title: p.title, off: !isShown(found, p.id) }));
  const hits = parts.filter(p => !p.off).length, hint = found ? settingsHint(q, s.backend) : '';
  const clear = useCallback(() => { setQ(''); box.current?.focus(); }, []);
  // Ctrl+K asks for a setting. That of the other AI is not here: its choice is
  useAsked('settings', true, a => { setQ(''); if (has.some(p => p.id === a.section)) form.current?.jump(a.section, a.item); else form.current?.jump('ai', 'choice'); });
  // the guided tour points at something the search has hidden: show everything again
  useEffect(() => {
    const onReveal = (/** @type {any} */ e) => { if (page.current?.querySelector(`[hidden] [data-tour="${e.detail}"], [hidden][data-tour="${e.detail}"]`)) setQ(''); };
    window.addEventListener('tour:reveal', onReveal);
    return () => window.removeEventListener('tour:reveal', onReveal);
  }, []);
  return (
    <div className="page narrow settings" ref={page}>
      <header className="settings-head">
        <h1>Settings</h1>
        <div className="row" role="search">
          <input ref={box} type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && q) { e.preventDefault(); clear(); } }} aria-label="Search the settings" placeholder="Search, for example font or backup" />
          {q && <button onClick={clear}>Clear</button>}
        </div>
      </header>
      <p className={found ? 'settings-found' : 'sr-only'} role="status">{!found ? '' : hits ? `${hits === 1 ? 'One section fits' : `${hits} sections fit`} “${q.trim()}”.` : `Nothing found for “${q.trim()}”.${hint ? '' : ' Try another word, for example font, dark or backup.'}`}{hint && ` ${hint}`}</p>
      <SettingsFound.Provider value={found}>
        <Sections page="settings" label="Sections of the settings" parts={parts} open={!!found} handle={form}>
          {!CLAUDE_ONLY && <Section id="programs" className="card" data-tour="setup-check"><SetupCheck ctx={ctx} /></Section>}
          <Section id="ai" className="card"><AISetup ctx={ctx} /></Section>
          {s.backend !== 'ollama' ? <Claude s={s} set={set} refreshAI={refreshAI} /> : <Ollama s={s} set={set} refreshAI={refreshAI} />}
          {!CLAUDE_ONLY && <Images s={s} set={set} />}
          <EditorPart s={s} set={set} />
          <Look s={s} set={set} />
          <Files s={s} set={set} novel={ctx.novel} />
          {!CLAUDE_ONLY && <Updates s={s} set={set} />}
          <CrashReports />
          {!found && <p className="muted small">Inkwright {version}</p>}
        </Sections>
      </SettingsFound.Provider>
    </div>
  );
}
