import { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import { nextRegion, REGIONS } from './keyboard.js';
import { call, on } from './api.js';
import { CLAUDE_ONLY, command, hasPage, local, refsTitle } from './edition.js';
import DropZone from './components/DropZone.jsx';
import { answerFlush, flushAll } from './flush.js';
import { lazyPage, pageSwitch } from './lazyPage.js';
import Home from './views/Home.jsx';
const Planner = lazyPage(() => import('./views/Planner.jsx'));
const Today = lazyPage(() => import('./views/Today.jsx'));
const Write = lazyPage(() => import('./views/Write.jsx'));
const Roadmap = lazyPage(() => import('./views/Roadmap.jsx'));
const StoryOutline = lazyPage(() => import('./views/StoryOutline.jsx'));
const Cast = lazyPage(() => import('./views/Cast.jsx'));
const Powers = lazyPage(() => import('./views/Powers.jsx'));
const World = lazyPage(() => import('./views/World.jsx'));
const StyleLab = lazyPage(() => import('./views/StyleLab.jsx'));
const Notes = lazyPage(() => import('./views/Notes.jsx'));
const Publish = lazyPage(() => import('./views/Publish.jsx'));
const Book = lazyPage(() => import('./views/Book.jsx'));
const Images = lazyPage(() => import('./views/Images.jsx'));
const Graph = lazyPage(() => import('./views/Graph.jsx'));
import Settings from './views/Settings.jsx';
import JobDock from './components/JobDock.jsx';
import { dockJob } from './jobLanes.js';
import { withNovel } from './jobResult.js';
import { useJobDone } from './useJobDone.js';
import { askForPlace } from './jump.js';
import { askPage } from './askPage.js';
import { forgetSpots, scrollBack, scrolled, spotOf, stepOf, useSpot, visits } from './visits.js';
import { AIBadge } from './components/AISetup.jsx';
import { applyTheme, nativeSource } from './theme.js';
import { isUltrawide, LAYOUTS, UI_SIZES } from './layout.js';
import Palette from './components/Palette.jsx';
import Icon from './components/Icon.jsx';
import Menu from './components/Menu.jsx';
import { PAGES as MENU } from './menu.js';
import Tour from './components/Tour.jsx';
const References = lazyPage(() => import('./views/References.jsx'));
const Help = lazyPage(() => import('./views/Help.jsx'));
const Revise = lazyPage(() => import('./views/Revise.jsx'));
import { TOURS } from './tour/tours.js';
import { HELP_PAGES, VIEW_HELP as HELP_FOR, whatsNewNote } from './help.js';
import Wizard from './components/Wizard.jsx';
import { saveLabel, windowTitle } from './titlebar.js';
import { focusKey } from './focus.js';
import { add as addToast, drop as dropToast } from './toasts.js';
import Toasts from './components/Toasts.jsx';
import PageNet from './components/PageNet.jsx';
import { report } from './report.js';
import { ownStep, tellUndone, undoKey } from './undo.js';
import { DoorNames } from './components/Door.jsx';
import { canPair, chosen, opened as openedPair, Pane, partner } from './pane.js';

const NO_CHAPTERS = /** @type {any[]} */ ([]);
/** The views of an open novel, in the order the work happens. */
/** The page each view shows; Library and Settings are part of the start. */
const PAGES = { plan: Planner, write: Write, roadmap: Roadmap, outline: StoryOutline, cast: Cast, powers: Powers, world: World, graph: Graph, style: StyleLab, notes: Notes, revise: Revise, publish: Publish, book: Book, images: Images, refs: References, help: Help };

/** One page of the open novel, on either side. @param {{ id: string, ctx: any }} props */
function NovelPage({ id, ctx }) {
  if (id === 'today') return <Today ctx={ctx} />;
  const Page = id === 'refs' || id === 'help' ? null : PAGES[/** @type {keyof typeof PAGES} */ (id)];
  return Page ? <Page key={id === 'plan' ? ctx.novel.root : id} ctx={ctx} /> : null;
}

/** Shows the theme in the window and matches the title bar and menus to it. @param {string} theme */
function showTheme(theme) {
  applyTheme(theme);
  call('window.theme', nativeSource(theme), document.documentElement.dataset.theme).catch(() => {});
}

/** The area something stands in; the second page is one area, whatever is in it. @param {HTMLElement} el */
const areaOf = el => (el.closest('.beside') ? 'beside' : el.dataset.region || '');
/** The innermost visible element of each main area, in F6 order. */
function regions() {
  /** @type {Record<string, HTMLElement>} */
  const found = {};
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-region]')))
    if ((!el.closest('.beside') || el.matches('.beside')) && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') found[areaOf(el)] = el;   // later = deeper
  return REGIONS.filter(r => found[r]).map(r => ({ id: r, el: found[r] }));
}

/** F6 / Shift+F6: move the keyboard focus to the next main area (menu, chapters, page, side panel, task dock). */
function onRegionKey(/** @type {KeyboardEvent} */ e) {
  if (e.key !== 'F6' || e.ctrlKey || e.altKey || e.metaKey) return;
  e.preventDefault();
  const list = regions();
  const at = /** @type {HTMLElement | null} */ (document.activeElement?.closest('[data-region]')), current = at ? areaOf(at) : null;
  const next = list.find(r => r.id === nextRegion(list.map(x => x.id), current, e.shiftKey));
  if (!next) return;
  // The editor first, then the selected item, then the first visible control (hidden ones can't take focus).
  const visible = (/** @type {string} */ sel) => [.../** @type {NodeListOf<HTMLElement>} */ (next.el.querySelectorAll(sel))].find(x => x.getClientRects().length);
  const target = visible('.ProseMirror') || visible('.on[role="button"], button.on') || visible('[role="button"], button:not(:disabled), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (target) target.focus();
  else { next.el.tabIndex = -1; next.el.focus(); }
}

export default function App() {
  const [settings, setSettings] = useState(null);
  const [ai, setAI] = useState(null);
  const [novel, setNovel] = useState(null);
  const [view, askView] = useState('home');   // the page asked for: the menu, and what a reload brings back
  const [shown, showView] = useState('home');   // the page on screen, a moment behind while a page loads (ADR 125)
  // the visited pages (ADR 152): every change of page goes through here, so Back and Forward know it
  const [road] = useState(() => visits('home')), [ways, setWays] = useState({ back: false, on: false }), scrolling = useRef(/** @type {(() => void) | null} */ (null)), page = useRef(/** @type {HTMLElement | null} */ (null));
  // two pages side by side (ADR 162): the second one, '' without; and the side the author last did something on
  const [second, setSecond] = useState(/** @type {string | null} */ (null)), side = useRef('main'), panes = useRef(/** @type {import('./pane.js').Pair} */ ({ main: 'home', beside: '' }));
  const pair = useRef((/** @type {string} */ _to) => {});   // a page opens as the first one: the two may change places
  const [{ setView, goBack }] = useState(() => {
    const go = pageSwitch(PAGES, showView), turn = (/** @type {string} */ v) => { askView(v); go(v); setWays({ back: road.back, on: road.on }); };
    const keep = () => { scrolling.current?.(); scrolling.current = null; road.keep({ spot: spotOf(road.now.page), scroll: page.current ? scrolled(page.current) : [] }); };
    return {
      /** `anew`: a new step also on the same page, for another thing on it */
      setView: (/** @type {string} */ v, /** @type {{ anew?: boolean } | undefined} */ o = undefined) => { keep(); pair.current(v); road.go(v, o?.anew === true); turn(v); },
      goBack: (/** @type {number} */ by) => {
        keep();
        const to = road.step(by);
        if (!to) return;
        if (to.spot) askPage(`${to.page}/spot`, to.spot);
        pair.current(to.page);
        turn(to.page);
        if (to.scroll?.length && page.current) scrolling.current = scrollBack(page.current, to.scroll);
      },
    };
  });
  const [job, setJob] = useState(null);
  // downloads and installs run next to the main job (ADR 032)
  const [bgJob, setBgJob] = useState(null);
  const [dockPick, setDockPick] = useState(null);   // the job whose status-bar button was clicked
  const [toasts, setToasts] = useState(/** @type {import('./toasts.js').Toast[]} */ ([])), toastId = useRef(0);
  const notify = useCallback((msg, kind = 'info') => { const id = ++toastId.current; setToasts(list => addToast(list, { id, msg: local(msg), kind })); }, []);
  // undo on the pages outside the editor (ADR 151): the message after a change has a button, and Ctrl+Z goes back step by step
  const offer = useCallback((/** @type {{ id: number, says: string }} */ s, again = false) => { const id = ++toastId.current; setToasts(list => addToast(list, { id, msg: s.says, step: { id: s.id, again } })); }, []);
  const undo = useCallback(async (/** @type {{ page?: string, id?: number, again?: boolean }} */ o) => {
    const here = o.id ? null : ownStep(!!o.again, o.page);
    if (here) return notify(here);
    await flushAll();
    try {
      const s = await call('undo.step', o);
      if (!s) return notify(o.again ? 'There is nothing to do again here.' : 'There is nothing to undo here.');
      tellUndone();
      offer({ id: s.id, says: `${s.again ? 'Done again' : 'Undone'}: ${s.says}` }, !s.again);
    } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); }
  }, [notify, offer]);
  useEffect(() => on('undo', (/** @type {any} */ s) => offer(s)), [offer]);
  const [openFile, setOpenFile] = useState(null);
  const [update, setUpdate] = useState(null);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [palette, setPalette] = useState(false);
  const [tour, setTour] = useState(/** @type {{ id: string, step: number } | null} */ (null));
  const [helpPage, setHelpPage] = useState('index');
  useSpot('help', { page: helpPage }, true, s => setHelpPage(s.page));
  const [version, setVersion] = useState('');
  useEffect(() => { call('app.version').then(setVersion).catch(() => {}); }, []);
  // a problem since the last start: say so once, and where the report is (M11)
  const crashChecked = useRef(false);
  useEffect(() => {
    if (!settings || crashChecked.current) return;
    crashChecked.current = true;
    call('crash.list').then(list => {
      const newest = list[0]?.at;
      if (!newest || (settings.crashSeen && newest <= settings.crashSeen)) return;
      call('settings.set', { crashSeen: newest }).catch(() => {});
      notify('Inkwright had a problem last time. A report is kept on this PC only: Settings › Crash reports.', 'keep');   // said once, so it waits to be seen
    }).catch(() => {});
  }, [settings, notify]);
  // cold-start budget (HANDOFF 8.3): the first frame with the real app, not the splash, measured by test/e2e/perf
  const readyMarked = useRef(false);
  useEffect(() => {
    if (!settings || readyMarked.current) return;
    readyMarked.current = true;
    requestAnimationFrame(() => performance.mark('inkwright-ready'));
  }, [settings]);
  // a tour step that waits for the palette moves on once it was opened and closed again (so the tour never sits on
  // top of the palette or takes its keyboard focus)
  const paletteWasOpen = useRef(false);
  useEffect(() => {
    if (palette) paletteWasOpen.current = true;
    else if (paletteWasOpen.current) { paletteWasOpen.current = false; window.dispatchEvent(new Event('tour:palette-tried')); }
  }, [palette]);
  const [dockOpen, setDockOpen] = useState(true);
  const [focus, setFocus] = useState(false);   // focus mode: only the page (HANDOFF 8.1)
  const touched = useCallback(() => (side.current === 'beside' && panes.current.beside) || panes.current.main, []);
  const focusRef = useRef({ focus: false, novel: false, palette: false });
  useEffect(() => { focusRef.current = { focus, novel: !!novel, palette }; }, [focus, novel, palette]);
  const setFocusMode = useCallback((/** @type {{ focus: boolean, fullscreen: boolean }} */ f) => {
    setFocus(f.focus);
    if (f.focus) setView('write');
    call('window.fullscreen', f.fullscreen).catch(() => {});
  }, [setView]);
  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      const st = focusRef.current;
      // Esc closes the window on top, like its ×
      const cross = e.key === 'Escape' && !e.defaultPrevented && !st.palette && /** @type {HTMLElement | null | undefined} */ ([...document.querySelectorAll('.modal')].pop()?.querySelector('header button.icon'));
      if (cross) { e.preventDefault(); cross.click(); return; }
      if (!st.novel || e.defaultPrevented || (e.key === 'Escape' && st.palette)) return;
      const step = !st.palette && !document.querySelector('.modal') && undoKey(e, touched());
      if (step) { e.preventDefault(); undo({ page: touched(), again: step === 'again' }); return; }
      const f = focusKey(e, st.focus);
      if (f) { e.preventDefault(); setFocusMode(f); }
    };
    // Alt+Left and Alt+Right, or the side buttons of the mouse: the page before, and the next one again
    const onStep = (/** @type {any} */ e) => {
      const by = stepOf(e);
      if (!by || e.defaultPrevented || focusRef.current.focus || focusRef.current.palette || document.querySelector('.modal')) return;
      e.preventDefault(); goBack(by);
    };
    window.addEventListener('keydown', onStep); window.addEventListener('mouseup', onStep);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onRegionKey);
    const off = on('focus', () => setFocusMode(focusRef.current.focus ? { focus: false, fullscreen: false } : { focus: true, fullscreen: true }));
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keydown', onRegionKey); window.removeEventListener('keydown', onStep); window.removeEventListener('mouseup', onStep); off(); };
  }, [setFocusMode, undo, goBack, touched]);
  const [saveState, setSaveState] = useState(null);   // the Write view reports it; the title bar shows it
  // F1: help for the view you are in
  useEffect(() => {
    const onF1 = (/** @type {KeyboardEvent} */ e) => { if (e.key === 'F1') { e.preventDefault(); setHelpPage(HELP_FOR[touched()] || 'index'); setView('help'); } };
    window.addEventListener('keydown', onF1);
    return () => window.removeEventListener('keydown', onF1);
  }, [setView, touched]);
  useEffect(() => answerFlush(), []);
  useEffect(() => { call('window.info').then(i => document.documentElement.classList.toggle('mica', !!i.mica)).catch(() => {}); }, []);
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    // Ctrl+K opens the command palette from anywhere.
    const onKey = (/** @type {KeyboardEvent} */ e) => { if (command(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); } };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); };
  }, []);

  const refreshAI = useCallback(() => call('ai.status').then(setAI).catch(() => {}), []);
  const refreshNovel = useCallback(() => call('novel.info').then(setNovel).catch(() => setNovel(null)), []);
  const now = useRef(/** @type {{ novel: any, job: any }} */ ({ novel: null, job: null }));
  useEffect(() => { now.current = { novel, job }; }, [novel, job]);

  useEffect(() => {
    call('settings.get').then(s => { setSettings(s); showTheme(s.theme); call('window.zoom', s.uiScale || 1).catch(() => {}); });
    refreshAI();
    // news of a job can come before these answers, and is newer than they are
    call('job.current').then(j => setJob(was => was || j));
    call('job.background').then(j => setBgJob(was => was || j));
    const offJob = on('job', j => { if (j.lane === 'background') setBgJob(j); else setJob(was => withNovel(was, j, now.current.novel?.root)); });
    const offFiles = on('files-changed', () => refreshNovel());
    const offUpd = on('update', setUpdate);
    return () => { offJob(); offFiles(); offUpd(); };
  }, [refreshAI, refreshNovel]);

  useJobDone(job, ['write', 'loop', 'plan', 'map', 'revise', 'agent', 'draft'], refreshNovel);
  // a finished download may have changed the writer or helper model (main sets them)
  useJobDone(bgJob, 'download', done => { if (done.status === 'done') { call('settings.get').then(setSettings).catch(() => {}); refreshAI(); } });

  const saveSettings = async patch => { const s = await call('settings.set', patch); setSettings(s); showTheme(s.theme); if ('uiScale' in patch) call('window.zoom', s.uiScale || 1).catch(() => {}); return s; };
  const dark = document.documentElement.dataset.theme === 'dark';

  const opened = useCallback(/** @param {any} info @param {string} [at] */ (info, at) => {
    forgetSpots(); road.reset('home');
    setNovel(info);
    setView(at || (info.planning && !info.planning.done && !info.chapters.length ? 'plan' : info.chapters.length ? (settings?.startPage === 'write' ? 'write' : 'today') : 'plan'));
  }, [setView, road, settings?.startPage]);
  const restoring = useRef(false);
  // After a reload (an update of the window's code, Ctrl+R) the open novel and view come back. sessionStorage lives
  // as long as the window, so a fresh start of the app still begins in the Library.
  useEffect(() => {   // runs before the effect below, which would clear the entry while no novel is open yet
    const last = (() => { try { return JSON.parse(sessionStorage.getItem('open.novel') || 'null'); } catch { return null; } })();
    if (!last?.root) return;
    restoring.current = true;
    call('library.open', last.root).then(info => opened(info, last.view)).catch(() => sessionStorage.removeItem('open.novel')).finally(() => { restoring.current = false; });
  }, [opened]);
  // A novel picked in the taskbar menu, at the start or while Inkwright runs (ADR 090).
  const openAsked = async () => {
    const dir = await call('library.asked');
    if (!dir || now.current.novel?.root === dir) return;
    if (now.current.job?.status === 'running') return notify('Inkwright is still working on this novel. Open the other one when it is done.');
    if (now.current.novel) await flushAll();
    opened(await call('library.open', dir), '');
  };
  useEffect(() => on('open-novel', () => { openAsked().catch(e => notify(e.message, 'error')); }), []);   // eslint-disable-line react-hooks/exhaustive-deps
  // An overnight run that was going when the app stopped (crash, Windows restart): open its novel and carry on (M10).
  useEffect(() => {
    call('night.pending').then(p => {
      if (!p) return openAsked();
      return call('library.open', p.root).then(info => { opened(info, 'write'); return call('night.resume'); })
        .then(() => notify(`Continuing the overnight run in “${p.title}” (${p.done} of ${p.chapters} chapters done). Stop it in Write › Write next.`));
    }).catch(e => notify(e.message, 'error'));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (novel) sessionStorage.setItem('open.novel', JSON.stringify({ root: novel.root, view }));
    else if (!restoring.current) sessionStorage.removeItem('open.novel');
  }, [novel?.root, view]);   // eslint-disable-line react-hooks/exhaustive-deps
  const close = async () => { await flushAll(); try { await call('library.close'); } catch (e) { return notify(e.message, 'error'); } setNovel(null); setView('home'); if (focus) setFocusMode({ focus: false, fullscreen: false }); };
  const ultrawide = !!settings && isUltrawide(settings.ultrawide, size.w, size.h);
  const beside = second ?? settings?.beside ?? '', wide = ultrawide && !!novel && !focus, two = wide && canPair(beside) && beside !== shown && shown !== 'home';
  useEffect(() => { panes.current = { main: view, beside: two ? beside : '' }; if (!two) side.current = 'main'; }, [view, two, beside]);
  const setBeside = useCallback((/** @type {string} */ v) => { setSecond(v); call('settings.set', { beside: v }).then(setSettings).catch(() => {}); }, []);
  useEffect(() => { pair.current = to => { const now = panes.current; if (now.beside && to === now.beside) setBeside(openedPair(now, to).beside); }; }, [setBeside]);
  // a page is opened by something on `from`: with two pages it appears on the other side
  const openFrom = useCallback((/** @type {string} */ from, /** @type {string} */ to, /** @type {{ anew?: boolean } | undefined} */ o = undefined) => {
    const now = panes.current, next = chosen(now, from, to);
    if (next.beside !== now.beside) setBeside(next.beside);
    else if (next.main !== now.main || to === now.main) setView(to, o);
  }, [setView, setBeside]);
  // what was changed on one side is read again on the other; anything still being typed there is saved first
  const settle = useCallback((/** @type {string | undefined} */ which) => { if (panes.current.beside) flushAll().then(() => tellUndone(which)); }, []);
  const left = useRef('');   // the side just left, while what was still being typed there is saved: a change that is told now was made on it
  useEffect(() => on('changed', () => settle((left.current || side.current) === 'beside' ? 'main' : 'beside')), [settle]);
  useJobDone(job, job?.kind || '', () => settle(undefined));
  const touch = (/** @type {string} */ which) => { if (side.current === which) return;
    const was = /** @type {'main' | 'beside'} */ (side.current), now = panes.current;
    side.current = which;
    if (!now.beside) return;
    left.current = was;
    flushAll().then(() => { if (left.current === was) left.current = ''; if (now[was] === 'write' && panes.current[/** @type {'main' | 'beside'} */ (which)] === 'revise') tellUndone(which); });   // a saved chapter is no step, but Revise points at its lines
  };
  const title = windowTitle(novel);
  useEffect(() => { document.title = title; call('window.title', title).catch(() => {}); }, [title]);
  // Help (HANDOFF 16.3): F1 opens the page of the current view.
  const openHelp = (/** @type {string} */ page = HELP_FOR[touched()] || 'index') => { setHelpPage(page); setView('help'); };
  // a name or a chapter was clicked anywhere (ADR 152): a step of its own, so Back returns to where it stood
  const go = useCallback((/** @type {string} */ from, /** @type {any} */ t) => { if (t.open) { openFrom(from, 'write', { anew: true }); setOpenFile(t.open); } else if (t.ask) { openFrom(from, t.ask.page, { anew: true }); askPage(t.ask.page, t.ask); } }, [openFrom]);
  const through = useCallback((/** @type {any} */ t) => go('', t), [go]), throughMain = useCallback((/** @type {any} */ t) => go('main', t), [go]), throughBeside = useCallback((/** @type {any} */ t) => go('beside', t), [go]);
  const ctx = { ultrawide: ultrawide && !two, settings, saveSettings, ai, refreshAI, novel, refreshNovel, job, bgJob, notify, setView: (/** @type {string} */ v) => openFrom('', v), openHelp, openFile, setOpenFile, setSaveState };

  const mainCtx = { ...ctx, setView: (/** @type {string} */ v) => openFrom('main', v) }, besideCtx = { ...ctx, setView: (/** @type {string} */ v) => openFrom('beside', v) };

  if (!settings) return <div className="splash">Inkwright</div>;

  // Tour (HANDOFF 16.2): a fresh copy of the sample novel, then the overlay. Progress is kept in settings.tour.
  async function startTour(/** @type {string} */ id) {
    try { opened(await call('tour.start')); setTour({ id, step: 0 }); }
    catch (e) { notify(`Couldn't start the tour: ${e.message}`, 'error'); }
  }
  function endTour(/** @type {boolean} */ done) {
    if (tour) saveSettings({ tour: { ...(settings.tour || {}), [tour.id]: done ? 'done' : tour.step } });
    setTour(null);
  }

  function paletteItems() {
    const zoom = settings.uiScale || 1;
    const i = UI_SIZES.indexOf(zoom);
    return [
      { id: 'v:home', label: 'Library', group: 'Go to', run: () => setView('home') },
      ...(novel ? MENU.map(({ id, label }) => ({ id: `v:${id}`, label, group: 'Go to', run: () => setView(id) })) : []),
      ...(hasPage('refs') ? [{ id: 'v:refs', label: refsTitle(), group: 'Go to', run: () => setView('refs') }] : []),
      { id: 'v:settings', label: 'Settings', group: 'Go to', run: () => setView('settings') },
      ...HELP_PAGES.map(p => ({ id: `h:${p.id}`, label: p.title, group: 'Help', run: () => openHelp(p.id) })),
      ...TOURS.map(t => ({ id: `t:${t.id}`, label: `Tour: ${t.title}`, group: 'Help', run: () => startTour(t.id) })),
      ...(novel ? novel.chapters.map((c, n) => ({ id: `c:${c.path}`, label: `${n + 1} · ${c.title}`, group: 'Chapter', run: () => { setOpenFile(c.path); openFrom('', 'write'); } })) : []),
      ...(novel ? novel.references.map(r => ({ id: `r:${r.path}`, label: r.name, group: 'Note', run: () => { setOpenFile(r.path); openFrom('', 'write'); } })) : []),
      ...(wide ? [{ id: 'a:two', label: two ? 'One page again' : 'Two pages side by side', group: 'Action', run: () => setBeside(two ? '' : partner(view)) }] : []),
      { id: 'a:theme', label: dark ? 'Switch to light mode' : 'Switch to dark mode', group: 'Action', run: () => saveSettings({ theme: dark ? 'light' : 'dark' }) },
      ...LAYOUTS.map(l => ({ id: `a:layout:${l.id}`, label: `Layout: ${l.label}`, group: 'Action', run: () => saveSettings({ ultrawide: l.id }) })),
      { id: 'a:bigger', label: 'Bigger interface', group: 'Action', hint: `${Math.round(zoom * 100)}%`, run: () => saveSettings({ uiScale: UI_SIZES[Math.min(UI_SIZES.length - 1, i + 1)] || 1 }) },
      { id: 'a:smaller', label: 'Smaller interface', group: 'Action', hint: `${Math.round(zoom * 100)}%`, run: () => saveSettings({ uiScale: UI_SIZES[Math.max(0, i - 1)] || 1 }) },
      ...(novel ? [{ id: 'a:focus', label: focus ? 'Leave focus mode' : 'Focus mode', group: 'Action', hint: 'F11 · Ctrl+.', run: () => setFocusMode({ focus: !focus, fullscreen: false }) }] : []),
      { id: 'a:typewriter', label: settings?.typewriter ? 'Typewriter off' : 'Typewriter: keep the line in the middle', group: 'Action', run: () => saveSettings({ typewriter: !settings?.typewriter }) },
      { id: 'a:dim', label: settings?.dimOthers ? 'Focus mode: don’t dim other paragraphs' : 'Focus mode: dim the other paragraphs', group: 'Action', run: () => saveSettings({ dimOthers: !settings?.dimOthers }) },
      ...(novel ? [{ id: 'a:close', label: 'Close novel', group: 'Action', run: close }] : []),
    ];
  }

  return (
    <div className={`app${ultrawide && !two ? ' ultrawide' : ''}${two ? ' two' : ''}${focus && novel ? ' focus-mode' : ''}`}>
      <TitleBar novel={novel} save={saveLabel(view === 'write' || (two && beside === 'write') ? saveState : null)} onSearch={() => setPalette(true)} ways={ways} onStep={goBack} />
      <div className="frame">
      <aside className="nav" data-region="nav" data-tour="nav" aria-label="Main menu">
        <div className="nav-views">
        <button className={view === 'home' ? 'on' : ''} title="Library" onClick={() => setView('home')}><Icon name="library" /><span className="lbl">Library</span></button>
        {hasPage('refs') && <button className={view === 'refs' ? 'on' : ''} title={refsTitle()} onClick={() => setView('refs')}><Icon name="refs" /><span className="lbl">{refsTitle()}</span></button>}
        {novel && <>
          <div className="nav-title" title={novel.root}>{novel.title}</div>
          <Menu settings={settings} save={saveSettings} view={view} setView={setView} />
        </>}
        </div>
        {update?.state === 'ready' && <button className="update-ready" title="The new version also installs by itself when you close Inkwright" onClick={() => call('update.install')}><Icon name="update" /><span className="lbl">Update to {update.version}</span></button>}
        <AIBadge ai={ai} settings={settings} onClick={() => setView('settings')} />
        <button data-tour="help" className={view === 'help' ? 'on' : ''} title="Help (F1)" onClick={() => openHelp()}><Icon name="help" /><span className="lbl">Help</span></button>
        <button data-tour="theme" title="Switch between light and dark (more choices in Settings)" onClick={() => saveSettings({ theme: dark ? 'light' : 'dark' })}><Icon name={dark ? 'sun' : 'moon'} /><span className="lbl">{dark ? 'Light mode' : 'Dark mode'}</span></button>
        <button className={view === 'settings' ? 'on' : ''} title="Settings" onClick={() => setView('settings')}><Icon name="settings" /><span className="lbl">Settings</span></button>
        {novel && <button title="Close novel" onClick={close}><Icon name="close" /><span className="lbl">Close novel</span></button>}
      </aside>
      <div className="workspace">
      <DropZone notify={notify} onResult={async r => { try { if (r.open) { if (novel) await flushAll(); opened(await call('library.open', r.open), ''); } if (r.refresh) await refreshNovel(); if (r.message) notify(r.message); } catch (e) { notify(e.message, 'error'); } }} />
      <div className="pages">
      <main className="main" data-region="page" ref={page} onPointerDownCapture={() => touch('main')} onFocusCapture={() => touch('main')}>
        {novel?.warnings?.filter(w => !dismissed.has(w.key)).map(w => (
          <div key={w.key} className={`warning-bar ${w.kind}`} role="status">
            <span>{w.text}</span>
            {w.path && <button className="link" onClick={() => { setOpenFile(w.path); openFrom('', 'write'); }}>Open it</button>}
            <button className="link" title="Hide until the novel is opened again" onClick={() => setDismissed(d => new Set(d).add(w.key))}>Hide</button>
          </div>
        ))}
        <DoorNames root={novel?.root || ''} stamp={`${shown} ${novel?.chapters.length} ${job?.status}`} chapters={novel?.chapters || NO_CHAPTERS} onGo={throughMain}>
        <PageNet page={shown} report={report}>
        <Suspense fallback={<div className="view-loading" aria-busy="true" />}>
        {shown === 'home' && <Home ctx={mainCtx} onOpen={opened} onTour={() => startTour('basics')} />}
        {shown === 'refs' && <References ctx={mainCtx} />}
        {shown === 'settings' && <Settings ctx={mainCtx} />}
        {shown === 'help' && <Help page={helpPage} setPage={setHelpPage} tours={TOURS} progress={settings.tour || {}} onTour={startTour} onWizard={() => saveSettings({ onboarded: false })} />}
        {novel && <NovelPage id={shown} ctx={mainCtx} />}
        </Suspense>
        </PageNet>
        </DoorNames>
      </main>
      {two && <section className="beside" aria-label="The second page" data-region="beside" onPointerDownCapture={() => touch('beside')} onFocusCapture={() => touch('beside')}>
        <header className="row"><select aria-label="Page on this side" value={beside} onChange={e => setBeside(e.target.value)}>{MENU.map(p => <option key={p.id} value={p.id} disabled={p.id === shown}>{p.label}</option>)}</select>
          <span className="grow" />
          <button className="small" onClick={() => setView(beside)}>Change sides</button>
          <button className="icon small" title="One page again" aria-label="Close the second page" onClick={() => setBeside('')}>×</button></header>
        <div className="main"><Pane.Provider value="beside"><DoorNames root={novel.root} stamp={`${beside} ${novel.chapters.length} ${job?.status}`} chapters={novel.chapters} onGo={throughBeside}>
          <PageNet page={beside} report={report}><Suspense fallback={<div className="view-loading" aria-busy="true" />}><NovelPage id={beside} ctx={besideCtx} /></Suspense></PageNet>
        </DoorNames></Pane.Provider></div>
      </section>}
      </div>
      <JobDock job={dockJob(job, bgJob, dockPick)} ctx={ctx} open={dockOpen} setOpen={setDockOpen} />
      <footer className="statusbar">
        {novel && <span title="Words written today / daily goal">Today {Math.max(0, novel.wordsToday.mine + novel.wordsToday.outside).toLocaleString('en')} / {(novel.dailyGoal || 1500).toLocaleString('en')}{novel.streak ? ` · ${novel.streak} ${novel.streak === 1 ? 'day' : 'days'} in a row` : ''}</span>}
        {novel && <span>{novel.totalWords.toLocaleString('en')} words · {novel.chapters.length} ch.</span>}
        {novel?.buffer && <button className={`link buffer ${novel.buffer.level}`} title={`${novel.buffer.message} Click for the release plan.`} onClick={() => setView('publish')}>{novel.buffer.level === 'ok' ? '' : '⚠ '}Buffer {novel.buffer.chapters}{novel.buffer.next ? ` · next ${new Date(`${novel.buffer.next}T12:00`).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}</button>}
        <span className="grow" />
        {version && whatsNewNote(settings, version) && <button className="link whats-new" onClick={() => { saveSettings({ seenVersion: version }); openHelp('whats-new'); }}>What’s new in {version}</button>}
        {[job, bgJob].filter(j => j?.status === 'running').map(j => <button key={j.id} className="job" title="Show the running task" onClick={() => { setDockPick(j.id); setDockOpen(true); }}><i className="spinner" /> {j.stage || j.kind}{j.progress > 0 ? ` · ${Math.round(j.progress * 100)}%` : ''}</button>)}
        {wide && <button className="link" aria-pressed={two} title="Show a second page next to this one" onClick={() => setBeside(two ? '' : partner(view))}>{two ? 'One page' : 'Two pages'}</button>}
        <label className="layout" data-tour="layout" title="Ultrawide mode uses the whole width of a 21:9 monitor. Automatic turns it on for wide windows (2560 px and wider).">Layout
          <select value={settings.ultrawide || 'auto'} onChange={e => saveSettings({ ultrawide: e.target.value })}>{LAYOUTS.map(l => <option key={l.id} value={l.id}>{l.id === 'auto' ? `Automatic (${ultrawide ? 'ultrawide' : 'normal'})` : l.label}</option>)}</select>
        </label>
      </footer>
      </div>
      </div>
      {!settings.onboarded && <Wizard ctx={ctx} onOpen={opened} onCreate={() => { sessionStorage.setItem('home.create', '1'); setView('home'); }} onTour={() => startTour('basics')} />}
      {palette && <Palette onClose={() => setPalette(false)} items={paletteItems()} find={novel ? q => call('find.text', q) : undefined}
        meaning={novel && !CLAUDE_ONLY ? q => call('find.meaning', q) : undefined} jobs={[job, bgJob]} onLearn={() => call('find.learn')} onModel={m => call('ollama.pull', m, {})}
        names={novel ? c => call('find.names', c) : undefined} chapters={novel?.chapters}
        onThing={through}
        onPlace={(h, pattern) => { askForPlace(h.path, pattern, h.nth); setOpenFile(h.path); openFrom('', 'write'); }} />}
      {tour && !palette && <Tour id={tour.id} step={tour.step} setView={setView} onStep={i => setTour(t => t && { ...t, step: i })} onEnd={done => endTour(done)} />}
      <Toasts list={toasts} onClose={id => setToasts(list => dropToast(list, id))} onStep={undo} />
    </div>
  );
}

/** The custom title bar: draggable, with the novel's name, the save state and search. Windows draws the window buttons on the right. */
function TitleBar({ novel, save, onSearch, ways, onStep }) {
  return (
    <header className="titlebar">
      <span className="tb-steps" data-tour="back">
        <button aria-label="Back" title="Back to the page before (Alt+←)" disabled={!ways.back} onClick={() => onStep(-1)}>‹</button>
        <button aria-label="Forward" title="Forward again (Alt+→)" disabled={!ways.on} onClick={() => onStep(1)}>›</button>
      </span>
      <span className="tb-app">Inkwright</span>
      {novel && <span className="tb-novel" title={novel.root}>{novel.title}</span>}
      {save && <span className={`tb-save ${save.kind}`} role="status">{save.text}</span>}
      <span className="grow" />
      <button className="tb-search" data-tour="search" title="Search chapters, notes and actions (Ctrl+K)" onClick={onSearch}>Search… <kbd>Ctrl+K</kbd></button>
    </header>
  );
}
