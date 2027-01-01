import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import Icon from '../components/Icon.jsx';
import { asButton } from '../keyboard.js';
import ChapterList from '../components/ChapterList.jsx';
import { marked } from 'marked';
import { call, streamCall, fmt } from '../api.js';
import { CLAUDE_ONLY, command } from '../edition.js';
import { onFlush } from '../flush.js';
import { forgetJump, jumpTo } from '../jump.js';
import Recovered from '../components/Recovered.jsx';
import Editor from '../components/Editor.jsx';
import ReadAloud from '../components/ReadAloud.jsx';
import DevicePage from '../components/DevicePage.jsx';
import NameCard from '../components/NameCard.jsx';
import Ask from '../components/Ask.jsx';
import ChangeList, { taken } from '../components/ChangeList.jsx';
import { changesOf, withChanges } from '../diff.js';
import Resizer, { usePanelWidth } from '../components/Resizer.jsx';
import { WriteNextPanel, StylePanel, NotesPanel, HistoryPanel, MusePanel, AgentPanel } from '../components/SidePanels.jsx';
import { ScenesPanel } from '../components/OutlineScenes.jsx';
import { CodexPanel, ContextPanel } from '../components/ContinuityPanels.jsx';
import { spotOf, useSpot } from '../visits.js';
import { askPage, useAsked } from '../askPage.js';

const PRESETS = [
  ['Tighten', 'Tighten this passage: cut filler and repetition, keep every beat.'],
  ['Show, don’t tell', 'Rewrite so emotions and facts are shown through action, dialogue and concrete detail instead of being named.'],
  ['More tension', 'Raise the tension: sharper stakes, shorter beats, more friction in the dialogue. Same events.'],
  ['Fix style', 'Fix the style problems (anti-AI rules, filter words, rhythm). Keep the meaning.'],
  ['Expand', 'Expand this passage with sensory detail, small actions and dialogue inside the same events (about 50% longer).'],
];

const countWords = t => (String(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

// Side panel tabs. On the ultrawide Writer's desk they split into two columns: this scene's context, and AI tools.
const CONTEXT_TABS = [['next', 'Write next'], ['scenes', 'Scenes'], ['style', 'Style'], ['notes', 'Notes'], ['codex', 'Codex']];
const TOOL_TABS = [['history', 'History'], ['muse', 'Muse'], ['agent', 'Agent'], ...(CLAUDE_ONLY ? [] : [['context', 'Context']])];

let showing = 0;   // how many texts were put on the screen so far

export default function Write({ ctx }) {
  const { novel, settings, notify, openFile, setOpenFile, refreshNovel, job } = ctx;
  const [rel, setRel] = useState(null);
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState(null);
  const [mode, setMode] = useState(settings.editorMode || 'write');
  // ADR 043: a file the Write view can't keep as it is (tables it can't hold, HTML, …) opens in the Markdown view
  const [unsafe, setUnsafe] = useState(null);   // { key, diff } for the loaded text, or { key, override: true }
  const [reading, setReading] = useState(null);   // the text that is read aloud (ADR 139): another chapter ends it
  const [tab, setTab] = useState('next');
  const [tab2, setTab2] = useState('muse');   // the AI tools column of the Writer's desk (ultrawide)
  const desk = !!ctx.ultrawide;
  const panel = usePanelWidth('write', !desk);
  const [flags, setFlags] = useState([]);
  const [lintIssues, setLint] = useState([]);
  const [stats, setStats] = useState(null);
  const [prose, setProse] = useState(null);
  const [highlight, setHighlight] = useState(true);
  const [saveState, setSaveState] = useState('saved');
  const reportSave = ctx.setSaveState;
  useEffect(() => { reportSave?.(rel ? saveState : null); }, [reportSave, saveState, rel]);
  const [rewrite, setRewrite] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [device, setDevice] = useState('screen');   // how the E-book view shows the chapter (ADR 140)
  // Chapter list ("binder") and side panel ("inspector") can be collapsed; the choice is remembered.
  const [binderClosed, setBinderClosed] = useState(() => localStorage.getItem('write.binderClosed') === '1');
  const [inspectorClosed, setInspectorClosed] = useState(() => localStorage.getItem('write.inspectorClosed') === '1');
  const [refsOpen, setRefsOpen] = useState(() => { const v = localStorage.getItem('write.refsOpen'); return v ? v === '1' : !novel.chapters.length; });
  const [binderOpen, setBinderOpen] = useState(false);   // the slide-out chapter list in narrow windows
  useEffect(() => { localStorage.setItem('write.binderClosed', binderClosed ? '1' : '0'); }, [binderClosed]);
  useEffect(() => { localStorage.setItem('write.inspectorClosed', inspectorClosed ? '1' : '0'); }, [inspectorClosed]);
  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (!command(e) || e.key.toLowerCase() !== 'b') return;
      if (e.shiftKey && !e.altKey) { e.preventDefault(); setBinderClosed(v => !v); setBinderOpen(v => !v); }
      else if (e.altKey && !e.shiftKey) { e.preventDefault(); setInspectorClosed(v => !v); }
    };
    window.addEventListener('keydown', onKey);
    // the tour shows hidden parts while it talks about them, and closes the slide-out again afterwards
    const onReveal = (/** @type {Event} */ e) => {
      const target = /** @type {CustomEvent} */ (e).detail;
      if (target === 'binder') { setBinderClosed(false); setBinderOpen(true); } else setBinderOpen(false);
      if (target === 'inspector') setInspectorClosed(false);
      if (target === 'local-draft') { setInspectorClosed(false); setTab('next'); }
      if (target === 'outline-scenes') { setInspectorClosed(false); setTab('scenes'); }
      if (target === 'prose-check') { setInspectorClosed(false); setTab('style'); }
      if (target === 'continuity') { setInspectorClosed(false); setTab('next'); }
      if (target === 'codex') { setInspectorClosed(false); setTab('codex'); }
      if (target === 'context-inspector') { setInspectorClosed(false); setTab('context'); }
    };
    window.addEventListener('tour:reveal', onReveal);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('tour:reveal', onReveal); };
  }, []);
  useAsked('write', true, a => { setInspectorClosed(false); setTab('next'); if (a.draft || a.revision) askPage('write/draft', a); });   // from Today (ADR 155)
  const editor = useRef(null);
  const area = useRef(null);
  const pending = useRef(null);
  // Every text that is put on the screen gets a name of its own, `loaded`. Words that are typed while React still changes the page name the text
  // they were typed in, and go there, never into the one that is shown next (ADR 179).
  const base = useRef(/** @type {{ rel: string, hash: string, key: string } | null} */ (null));   // the text on the screen, as the file had it last
  const shownBefore = useRef(/** @type {Record<string, { rel: string, hash: string, key: string }>} */ ({}));
  const show = useCallback((r, t, hash) => {
    const key = `${r}:${++showing}`;
    base.current = { rel: r, hash, key };
    shownBefore.current = Object.fromEntries([...Object.entries(shownBefore.current).slice(-4), [key, base.current]]);
    setRel(r); setText(t); setLoaded(key);
  }, []);
  const timer = useRef(null);
  const checkTimer = useRef(null);
  const keepTimer = useRef(null);
  const [recovered, setRecovered] = useState(null);   // { rel, id, at, text }: typed but not saved before a crash (ADR 064)

  const keepCopy = useCallback(p => (p ? call('recovery.keep', p.rel, p.text, p.hash).catch(() => { /* the save itself reports a full or locked disk */ }) : null), []);

  /** What is not saved yet, with the words the editor has not handed over (ADR 175). Ask this, never `pending` alone. */
  const unsaved = useCallback(() => { editor.current?.send(); return pending.current; }, []);

  const saves = useRef(0);   // counts the saves: a text that was read before one of them is old
  const saveText = useCallback(async p => {
    saves.current++;
    setSaveState('saving');
    const from = shownBefore.current[p.key], here = () => base.current?.key === p.key;   // here: still the text on the screen
    try {
      const hash = await call('novel.save', p.rel, p.text, 'edit', from ? from.hash : p.hash);
      if (from) from.hash = hash;
      // typed in the last moment of a text that was read again meanwhile: the same page is on the screen without these words
      if (!here() && base.current?.rel === p.rel && !unsaved()) show(p.rel, p.text, hash);
      setSaveState('saved');
    } catch (e) {
      if (e.code === 'FS_CONFLICT' || e.code === 'FS_MERGED') {
        // Changed elsewhere while the author typed: show that version (or the merged one, ADR 041); theirs is safe in
        // History ("Conflict"), and a merge that needs the author waits in History › Merge.
        notify(e.message, e.code === 'FS_MERGED' ? 'info' : 'error');
        // More was typed meanwhile: it builds on the text just sent, which History has. The next save then merges it too.
        const more = unsaved()?.rel === p.rel;
        if (more && e.code === 'FS_MERGED' && from) from.hash = await call('novel.hash', p.text);
        const now = more ? null : await call('novel.load', p.rel).catch(() => null);
        if (now && base.current?.rel === p.rel && !unsaved()) show(p.rel, now.text, now.hash);
        setSaveState('saved');
      } else {
        // Still unsaved: the next key, chapter switch or closing tries again, and the copy survives until one works.
        if (!unsaved() && here()) pending.current = { ...p, failed: true };
        await keepCopy(p);
        setSaveState('error'); notify('Couldn’t save: ' + e.message, 'error');
      }
    }
  }, [keepCopy, notify, show, unsaved]);
  const saveNow = useCallback(async () => {
    clearTimeout(timer.current); clearTimeout(keepTimer.current); keepTimer.current = null;
    const p = unsaved();
    if (!p) return;
    pending.current = null;
    await saveText(p);
  }, [saveText, unsaved]);

  // One save at a time, so a slow one never ends after the page was changed
  const line = useRef(Promise.resolve());
  const flush = useCallback(() => (line.current = line.current.then(saveNow, saveNow)), [saveNow]);

  const asked = useRef(0);
  const [arrived, setArrived] = useState(0);
  const open = useCallback(r => { const mine = ++asked.current; return flush().then(async () => {   // what was typed is saved first, then the page changes; of several clicks the last one counts
    for (let i = 0; i < 4 && unsaved() && !pending.current.failed; i++) await flush();   // typed during that save
    if (asked.current !== mine) return;
    const dropped = !!pending.current?.failed;
    if (dropped) pending.current = null;   // a save that failed is kept as a recovery copy and offered when its page opens again
    setRecovered(null);
    if (!r) { base.current = null; setRel(null); setText(''); setLoaded(null); return; }
    // Typed while the page was loading: it belongs to the page that is still open, and is saved before that page goes away or is shown again.
    // Another save may have taken it already (a button, the timer): then the text that was read is the one from before.
    let t, hash, old = true;
    for (let i = 0; i < 4 && old; i++) {
      const n = saves.current;
      ({ text: t, hash } = await call('novel.load', r));
      if (asked.current !== mine) return;
      old = !!unsaved() || saves.current !== n;
      if (old) await flush();
    }
    if (asked.current !== mine) return;
    const same = base.current?.rel === r;
    if (old && same) return;   // still typing in this very page: what is on the screen is the newest
    // The page is open already, and its file is what the screen shows. Setting it again would take the cursor away, and the next words with it.
    if (!same || dropped || base.current?.hash !== hash) show(r, t, hash);
    setArrived(n => n + 1);
    const found = await call('recovery.offer', r).catch(() => null);
    if (found && asked.current === mine) setRecovered({ rel: r, ...found });
  }); }, [flush, show, unsaved]);
  const decide = async how => {
    const o = recovered;
    await flush();
    try { await call(how, o.rel, o.id); setRecovered(null); }
    catch (e) {
      notify(e.message, e.code === 'FS_MERGED' ? 'info' : 'error');
      if (e.code !== 'FS_MERGED' && e.code !== 'FS_CONFLICT') return;   // nothing written: the text stays on offer
    }
    await open(o.rel);
  };

  useEffect(() => {   // a line another page asked for (ADR 077): the editor needs a moment to appear
    if (!rel) return undefined;
    let tries = 0;
    const t = setInterval(() => { if (jumpTo(rel, document) || ++tries > 20) { clearInterval(t); forgetJump(); } }, 100);
    return () => clearInterval(t);
  }, [loaded, arrived]);   // eslint-disable-line react-hooks/exhaustive-deps
  const opening = useRef(/** @type {string | null} */ (null));   // asked for from another page and still loading
  const openAsked = useEffectEvent(() => {   // runs only when another page asks for a file, with everything else as it is then
    if (!openFile && opening.current) return;   // this run only follows from clearing openFile below
    const last = spotOf('write')?.rel, there = [...novel.chapters, ...novel.references].some(c => c.path === last);   // the page you were writing on
    const target = openFile || rel || (there ? last : novel.chapters[novel.chapters.length - 1]?.path) || null;
    if (openFile) { opening.current = openFile; setOpenFile(null); }
    if (target !== rel || openFile) open(target).finally(() => { if (opening.current === target) opening.current = null; });
  });
  useEffect(() => { openAsked(); }, [openFile]);
  useSpot('write', { rel: rel || spotOf('write')?.rel }, true, s => { if (s.rel && s.rel !== rel) setOpenFile(s.rel); });
  useEffect(() => { const off = onFlush(flush); return () => { off(); flush(); }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // Reload when the file changed outside (AI wrote it, revision finished) and there's nothing unsaved. The answer is
  // dropped if the author opened another chapter meanwhile: it would put this chapter's text under the other's name.
  // Only a changed novel or a finished job may start this, never typing: `text` and `rel` are read as they are then.
  const reload = useEffectEvent(() => { if (rel && !unsaved() && job?.status !== 'running') { const n = saves.current; call('novel.load', rel).then(({ text: t, hash }) => { if (unsaved() || saves.current !== n || base.current?.rel !== rel) return; if (t !== text) show(rel, t, hash); else base.current.hash = hash; }).catch(() => {}); } });
  useEffect(() => { reload(); }, [novel, job?.status]);

  const soon = () => { setSaveState('unsaved'); clearTimeout(timer.current); timer.current = setTimeout(flush, 1200); };
  const put = md => {
    const p = { rel, text: md, key: loaded, hash: shownBefore.current[loaded]?.hash };
    if (base.current?.key === loaded) { setText(md); pending.current = p; }
    else if (rel) line.current = line.current.then(() => saveText(p), () => saveText(p));   // the last words of a page that is just going away
    return p;
  };
  const onEditor = md => { keepCopy(put(md)); };   // the editor waits 0.3 s by itself
  const onChange = md => {
    put(md);
    // Every 0.3 s while typing, not after a pause: someone who never pauses is never saved by the timer below.
    keepTimer.current ??= setTimeout(() => { keepTimer.current = null; keepCopy(pending.current); }, 300);
    soon();
  };

  // Style checks, debounced.
  useEffect(() => {
    clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(async () => {
      if (!rel) return;
      const plain = mode === 'write' && editor.current ? editor.current.text() : text;
      try {
        const { flags: fs, canon, lint: li, stats: st, prose: pr } = await call('style.look', plain);
        setFlags([...canon.map((c, i) => ({ ...c, id: `canon-${i}`, category: 'Story Bible', cls: c.severity === 'error' ? 'canon' : 'canon-warn', excerpt: plain.slice(c.index, c.index + c.length) })), ...fs]);
        setLint(li); setStats(st); setProse(pr);
      } catch { /* novel closed */ }
    }, 900);
  }, [text, rel, mode]);

  const pick = f => {
    if (mode === 'write') editor.current?.select(f.index, f.length);
    else if (mode === 'markdown' && area.current) { area.current.focus(); area.current.setSelectionRange(f.index, f.index + f.length); }
  };
  const pickQuote = q => {
    if (mode === 'write') { const t = editor.current?.text() || ''; const i = t.indexOf(q); if (i >= 0) editor.current.select(i, q.length); }
    else if (area.current) { const i = text.indexOf(q); if (i >= 0) { area.current.focus(); area.current.setSelectionRange(i, i + q.length); } }
  };
  const fix = f => {
    if (mode === 'write') editor.current?.replace(f.index, f.length, f.replace);
    else onChange(text.slice(0, f.index) + f.replace + text.slice(f.index + f.length));
    call('style.feedback', f.check, 'fixed', f.excerpt);
  };
  const ignore = (f, forever) => { call('style.feedback', f.check, 'ignored', f.excerpt, forever); setFlags(fl => fl.filter(x => x.id !== f.id)); };
  const selection = () => {
    if (mode === 'write') return editor.current?.selectionText() || '';
    const a = area.current; return a ? text.slice(a.selectionStart, a.selectionEnd) : '';
  };

  const [ask, setAsk] = useState('');   // 'note' | 'rewrite': the question window that is open
  const startRewrite = async instruction => {
    const passage = selection();
    if (!passage.trim()) return notify('Select a passage first.');
    const context = mode === 'write' ? editor.current.textBefore() : '';
    const range = mode === 'markdown' ? [area.current.selectionStart, area.current.selectionEnd] : null;
    setRewrite({ passage, instruction, out: '', busy: true, range, left: new Set() });
    const s = streamCall('write.rewrite', ['$sid', passage, instruction, context, rel], t => setRewrite(r => r && { ...r, out: r.out + t }));
    setRewrite(r => ({ ...r, cancel: s.cancel }));
    try { const out = await s.promise; setRewrite(r => r && { ...r, out, busy: false }); }
    catch (e) { setRewrite(null); if (!e.cancelled) notify(e.message, 'error'); }
  };
  const changes = useMemo(() => (rewrite && !rewrite.busy ? changesOf(rewrite.passage, rewrite.out) : []), [rewrite?.busy, rewrite?.passage, rewrite?.out]);   // eslint-disable-line react-hooks/exhaustive-deps
  const some = rewrite ? taken(changes, rewrite.left) : '';
  const acceptRewrite = () => {
    const out = withChanges(changes, rewrite.left);
    call('provenance.expect', rel, out).catch(() => { /* provenance is a record; the rewrite still applies */ });
    if (mode === 'write') editor.current.replaceSelection(out);
    else { const [a, b] = rewrite.range; onChange(text.slice(0, a) + out + text.slice(b)); }
    setRewrite(null);
  };

  const stuck = r => unsaved()?.rel === r;   // not saved (the message says why): then the page stays where it is
  const newChapter = async () => { const r = await call('novel.newChapter', 'Untitled'); await refreshNovel(); open(r); setRenaming(r); };
  const doRename = async (r, title) => { setRenaming(null); if (!title.trim()) return; await flush(); if (stuck(r)) return; try { const next = await call('novel.rename', r, title.trim()); await refreshNovel(); if (r === rel) open(next); } catch (e) { notify(e.message, 'error'); } };
  const remove = async r => { if (!confirm('Move this chapter to Reference Material/Deleted? (Nothing is deleted.)')) return; await flush(); if (stuck(r)) return; try { await call('novel.remove', r); await refreshNovel(); if (r === rel) open(null); } catch (e) { notify(e.message, 'error'); } };

  // What the chapter list asks for. One function that never changes, so a key in the text does not draw hundreds of rows again.
  const acts = useRef(/** @type {Record<string, (...args: any[]) => any>} */ ({}));
  useEffect(() => { acts.current = { open: r => { setBinderOpen(false); open(r); }, renaming: r => setRenaming(r), rename: doRename, remove, mature: async (r, how) => { await call('novel.mature', r, how); await refreshNovel(); } }; });
  const act = useCallback((what, ...args) => { acts.current[what](...args); }, []);

  const wc = useMemo(() => countWords(text.replace(/^#.*$/m, '')), [text]);
  const target = novel.settings;
  const shownFlags = highlight ? flags : [];
  const isChapter = rel && novel.chapters.some(c => c.path === rel);
  const shownAs = isChapter || device === 'phone' ? device : 'screen';

  return (
    <div className={`write${desk ? ' desk' : ''}${binderClosed ? ' binder-closed' : ''}${inspectorClosed ? ' inspector-closed' : ''}${binderOpen ? ' binder-open' : ''}`} style={panel.style}>
      <aside className="files" data-region="binder" data-tour="binder" aria-label="Chapters">
        <div className="row"><h3>Chapters</h3><span className="grow" /><button className="icon" title="New chapter" onClick={newChapter}>+</button><button className="icon" title="Hide the chapter list (Ctrl+Shift+B)" onClick={() => { setBinderOpen(false); setBinderClosed(true); }}>«</button></div>
        <ChapterList chapters={novel.chapters} mature={novel.mature} rel={rel} renaming={renaming} act={act} />
        <details className="refs" open={refsOpen} onToggle={e => { const v = e.currentTarget.open; if (v !== refsOpen) { setRefsOpen(v); localStorage.setItem('write.refsOpen', v ? '1' : '0'); } }}>
          <summary>Reference ({novel.references.length})</summary>
          {novel.references.map(r => <div key={r.path} className={`file ref ${r.path === rel ? 'on' : ''}`} {...asButton} onClick={() => open(r.path)} title={r.path}><span className="t">{r.name}</span></div>)}
          <button className="link small" onClick={() => setAsk('note')}>+ New note</button>
        </details>
      </aside>

      <section className="editor-pane" data-region="page" data-tour="page">
        <div className="toolbar">
          <button className="icon binder-toggle" title="Chapters (Ctrl+Shift+B)" onClick={() => { if (binderClosed) setBinderClosed(false); else setBinderOpen(v => !v); }}>☰</button>
          <div className="seg">{[['write', 'Write'], ['markdown', 'Markdown'], ['read', 'E-book']].map(([m, l]) => <button key={m} className={mode === m ? 'on' : ''} onClick={async () => { await flush(); setMode(m); }}>{l}</button>)}</div>
          {mode === 'write' && <>
            <button className="icon" title="Bold (Ctrl+B)" onClick={() => editor.current?.command('toggleBold')}><b>B</b></button>
            <button className="icon" title="Italic (Ctrl+I)" onClick={() => editor.current?.command('toggleItalic')}><i>I</i></button>
            <button className="icon" title="Heading" onClick={() => editor.current?.command('toggleHeading', { level: 1 })}>H</button>
            <button className="icon" title="Scene break" onClick={() => editor.current?.command('setHorizontalRule')}>⁂</button>
            <button className="icon" title="Quote / System window" onClick={() => editor.current?.command('toggleBlockquote')}>❝</button>
            <div className="dropdown" data-tour="stat-block">
              <button className="icon" title="Insert a LitRPG stat block" aria-label="Insert a stat block">▤</button>
              <div className="menu">
                {[['status', 'Status window'], ['skill', 'Skill'], ['item', 'Item'], ['quest', 'Quest'], ['notice', 'Notice']].map(([k, l]) => (
                  <button key={k} onClick={async () => { const t = await call('statblock.template', k); editor.current?.insertStatBlock(k, t.split('\n').slice(1, -1).join('\n')); }}>{l}</button>
                ))}
              </div>
            </div>
          </>}
          {mode !== 'read' && !settings.pointOut && <div className="dropdown">
            <button disabled={!rel}>Rewrite selection ▾</button>
            <div className="menu">
              {PRESETS.map(([l, ins]) => <button key={l} onClick={() => startRewrite(ins)}>{l}</button>)}
              <button onClick={() => { if (selection().trim()) setAsk('rewrite'); else notify('Select a passage first.'); }}>Your own instruction…</button>
            </div>
          </div>}
          {mode === 'read' && <label className="row small">Show as<select className="device-pick" value={shownAs} onChange={e => setDevice(e.target.value)}><option value="screen">Screen</option><option value="phone">Phone</option>{isChapter && <><option value="reader">E-reader</option><option value="print">Printed page</option></>}</select></label>}
          {mode === 'write' && rel && <button className={`icon${reading === loaded ? ' on' : ''}`} title="Read aloud, with a voice of this PC" aria-label="Read aloud" aria-pressed={reading === loaded} onClick={() => setReading(reading === loaded ? null : loaded)}><Icon name="listen" /></button>}
          <span className="grow" />
          {rel && <span className={`count ${isChapter && (wc < target.chapterMin || wc > target.chapterMax) ? 'warn' : ''}`} title={isChapter ? `Target ${fmt(target.chapterMin)}–${fmt(target.chapterMax)}` : ''}>{fmt(wc)} words</span>}
          <button className="icon inspector-toggle" title="Show the side panel (Ctrl+Alt+B)" onClick={() => setInspectorClosed(false)}>◧</button>
          <span className={`save ${saveState}`}>{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved!' : '•'}</span>
        </div>

        {mode === 'write' && rel && reading === loaded && !(unsafe?.key === loaded && unsafe.diff) && <ReadAloud key={loaded} editor={editor} settings={settings} saveSettings={ctx.saveSettings} notify={notify} onClose={() => setReading(null)} />}
        {recovered && recovered.rel === rel && <Recovered offer={recovered} current={text} onRestore={() => decide('recovery.restore')} onDelete={() => decide('recovery.drop')} />}
        {!rel ? <div className="empty-editor">{novel.chapters.length ? <p>Pick a chapter on the left, or make a new one.</p> : <EmptyPage start="New chapter" onStart={newChapter} onExample={() => ctx.openHelp('write')}>Here you write your chapters. Start one yourself, or let the AI write the first one on the right.</EmptyPage>}</div>
          : mode === 'write' && !(unsafe?.key === loaded && unsafe.diff) ? <NameCard editor={editor} rel={rel} className={`editor-scroll${isChapter ? '' : ' ref-doc'}${settings.typewriter ? ' typewriter' : ''}${settings.dimOthers ? ' dim-others' : ''}`}><Editor key={loaded} ref={editor} markdown={text} onChange={onEditor} onType={soon} flags={shownFlags} settings={settings} onFidelity={diff => { if (diff && !(unsafe?.key === loaded && unsafe.override)) setUnsafe({ key: loaded, diff }); }} /></NameCard>
          : mode === 'markdown' || (mode === 'write' && unsafe?.key === loaded) ? <>{mode === 'write' && <div className="md-kept" role="status"><p className="small"><b>Shown as Markdown so nothing changes.</b> This file has formatting the Write view would change when saving (line {unsafe.diff.line}: <code>{unsafe.diff.file.slice(0, 80) || '(empty)'}</code>). Edit it here; it is saved exactly as you type.</p><button className="small" onClick={() => setUnsafe({ key: loaded, override: true })}>Use the Write view anyway</button></div>}<textarea ref={area} className="md-area" value={text} onChange={e => onChange(e.target.value)} spellCheck style={{ fontSize: settings.editorSize - 2 }} /></>
          : shownAs === 'reader' || shownAs === 'print' ? <DevicePage key={shownAs + rel} rel={rel} text={text} as={shownAs} />
          : <div className="editor-scroll ebook-bg"><article tabIndex={shownAs === 'phone' ? 0 : undefined} className={`ebook ${shownAs === 'phone' ? 'phone' : ''}${isChapter ? '' : ' ref-doc'}`} dangerouslySetInnerHTML={{ __html: marked.parse(text.replace(/^---\n[\s\S]*?\n---\n/, ''), { breaks: true }) }} /></div>}
      </section>

      {(desk ? [CONTEXT_TABS, TOOL_TABS] : [[...CONTEXT_TABS, ...TOOL_TABS]]).map((tabs, col) => {
        const cur = desk && col === 1 ? tab2 : (desk && !CONTEXT_TABS.some(([t]) => t === tab) ? 'next' : tab);
        const pickTab = desk && col === 1 ? setTab2 : setTab;
        return (
          <aside key={col} className={`side${desk ? (col ? ' tools' : ' context') : ''}`} data-region={col ? undefined : 'inspector'} data-tour={col ? undefined : 'inspector'} aria-label={col ? 'AI tools' : 'Side panel'}>
            {!desk && <Resizer panel={panel} />}
            <div className="tabs">{tabs.map(([t, l]) => <button key={t} className={cur === t ? 'on' : ''} onClick={() => pickTab(t)}>{t === 'style' && flags.length ? `${l} ${flags.length}` : l}</button>)}{(!desk || col === 1) && <button className="collapse" title="Hide the side panel (Ctrl+Alt+B)" onClick={() => setInspectorClosed(true)}>»</button>}</div>
            <div className="side-body">
              {cur === 'next' && <WriteNextPanel ctx={ctx} rel={isChapter ? rel : null} />}
              {cur === 'scenes' && <ScenesPanel ctx={ctx} open={isChapter ? novel.chapters.findIndex(c => c.path === rel) + 1 : null} />}
              {cur === 'style' && <StylePanel flags={flags} lintIssues={lintIssues} stats={stats} prose={prose} onPick={pick} onFix={fix} onIgnore={ignore} enabled={highlight} setEnabled={setHighlight} />}
              {cur === 'notes' && <NotesPanel ctx={ctx} rel={rel} onPick={pickQuote} getSelection={selection} />}
              {cur === 'history' && <HistoryPanel ctx={ctx} rel={rel} stamp={loaded} onRestored={() => open(rel)} />}
              {cur === 'muse' && <MusePanel ctx={ctx} getSelection={selection} />}
              {cur === 'agent' && <AgentPanel ctx={ctx} />}
              {cur === 'codex' && <CodexPanel ctx={ctx} />}
              {cur === 'context' && <ContextPanel ctx={ctx} getText={() => (mode === 'write' && editor.current ? editor.current.text() : text)} />}
            </div>
          </aside>
        );
      })}

      {ask === 'note' && <Ask title="New note" label="Name of the new note" ok="Make the note" onClose={() => setAsk('')} onDone={n => call('novel.newReference', n).then(async r => { await refreshNovel(); open(r); }).catch(e => notify(e.message, 'error'))} />}
      {ask === 'rewrite' && <Ask title="Rewrite the selection" label="How should the selected passage change?" ok="Rewrite" onClose={() => setAsk('')} onDone={startRewrite} />}
      {rewrite && <div className="modal"><div className="modal-body">
        <header><h2>Rewrite</h2><span className="muted small">{rewrite.instruction}</span></header>
        <div className="compare"><div><h4>Before</h4><pre>{rewrite.passage}</pre></div><div><h4>After {rewrite.busy && <span className="spinner" />}</h4>{rewrite.busy ? <pre>{rewrite.out}</pre> : <ChangeList list={changes} left={rewrite.left} onLeft={left => setRewrite(r => r && { ...r, left })} focus />}</div></div>
        {!rewrite.busy && <p className="muted small">Click a coloured sentence to keep your own words there. Keys: J and K go on and back, A takes a change, R leaves it out.</p>}
        <div className="row">{rewrite.busy ? <button onClick={() => { rewrite.cancel?.(); setRewrite(null); }}>Stop</button> : <><button className="primary" disabled={some.startsWith('0 of')} onClick={acceptRewrite}>{some ? `Use ${some}` : 'Use it'}</button><button onClick={() => startRewrite(rewrite.instruction)}>Try again</button><button onClick={() => setRewrite(null)}>Discard</button></>}</div>
      </div></div>}
    </div>
  );
}
