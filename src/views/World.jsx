import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import { onFlush } from '../flush.js';
import Sections, { Section } from '../components/Sections.jsx';
import { inside, rows, scaleName, SCALES, TYPES } from '../world.js';
import { useUndone } from '../undo.js';
import { useSpot } from '../visits.js';
import { useAsked } from '../askPage.js';
import PlaceScenes, { useScenes } from '../components/PlaceScenes.jsx';
const StudioUniverse = lazy(() => import('../components/StudioUniverse.jsx'));
const PlaneMap = lazy(() => import('../components/PlaneMap.jsx'));
const SpaceView = lazy(() => import('../components/SpaceView.jsx'));
const ReaderMap = lazy(() => import('../components/ReaderMap.jsx'));
const RegionMap = lazy(() => import('../components/RegionMap.jsx'));
const Peoples = lazy(() => import('../components/Peoples.jsx'));
const Ideas = lazy(() => import('../components/Ideas.jsx'));
const StoryPath = lazy(() => import('../components/StoryPath.jsx'));
const PlanetMap = lazy(() => import('../components/PlanetMap.jsx'));

/** The picture of a place, by its scale: the tab's id and name. */
const PICTURE = /** @type {Record<string, [string, string]>} */ ({ universe: ['planes', 'Picture'], galaxy: ['space', 'Picture'], system: ['space', 'Orbits'], body: ['map', 'Map'], region: ['region', 'Map'] });

/**
 * The novel's universe (Builders M16, ADR 078): a tree of places from the whole universe down to one tower, with the
 * laws that hold in each. Changes are saved while the author types.
 * @param {{ ctx: any }} props
 */
export default function World({ ctx }) {
  const { notify } = ctx;
  const [st, setSt] = useState(/** @type {any} */ (null));
  const [sel, setSel] = useState('');
  const [tab, setTab] = useState('about');
  const [path, setPath] = useState(false);   // the main character's path instead of the places
  const [closed, setClosed] = useState(/** @type {Set<string>} */ (new Set()));
  const [saved, setSaved] = useState(true);
  const pending = useRef(/** @type {any} */ (null));
  const timer = useRef(/** @type {any} */ (null));
  const [readers, setReaders] = useState(false);   // the window for the readers' map
  const [making, setMaking] = useState('');   // the offline map, while it is made
  const [stamp, setStamp] = useState(0);   // goes up after each save, so the laws are read again

  const show = useCallback((/** @type {any} */ r) => setSt((/** @type {any} */ s) => ({ ...s, ...r })), []);
  useEffect(() => { call('world.state').then(s => { setSt(s); setSel(s.nodes[0]?.id || ''); }).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const n = pending.current;
    if (!n) return;
    pending.current = null;
    try { await call('world.save', n); if (!pending.current) setSaved(true); setStamp(x => x + 1); } catch (e) { pending.current ||= n; notify(/** @type {Error} */ (e).message, 'error'); }
  }, [notify]);
  useEffect(() => { const off = onFlush(flush); return () => { off(); flush(); }; }, [flush]);
  useUndone(() => call('world.state').then(s => { setSt(s); setSel((/** @type {string} */ id) => (s.nodes.some((/** @type {any} */ n) => n.id === id) ? id : s.nodes[0]?.id || '')); setStamp(x => x + 1); }).catch(e => notify(e.message, 'error')));
  const change = (/** @type {any} */ patch) => {
    const n = { ...st.nodes.find((/** @type {any} */ x) => x.id === sel), ...patch };
    show({ nodes: st.nodes.map((/** @type {any} */ x) => (x.id === sel ? n : x)) });
    pending.current = n; setSaved(false); clearTimeout(timer.current); timer.current = setTimeout(flush, 500);
  };
  const open = useCallback((/** @type {string} */ id) => { flush().then(() => { setSel(id); setTab('about'); }); }, [flush]);
  // from one picture into the next: the plane, its star system, the planet
  const enter = useCallback((/** @type {string} */ id) => { flush().then(() => { setSel(id); setTab(PICTURE[st?.nodes.find((/** @type {any} */ n) => n.id === id)?.scale]?.[0] || 'about'); }); }, [flush, st]);
  const list = useMemo(() => rows(st?.nodes || [], closed), [st, closed]);
  useAsked('world', !!st, (/** @type {any} */ a) => { if (a.id && st.nodes.some((/** @type {any} */ n) => n.id === a.id)) open(a.id); });
  useSpot('world', { sel, tab }, !!st, s => { if (st.nodes.some((/** @type {any} */ n) => n.id === s.sel)) flush().then(() => { setSel(s.sel); setTab(s.tab); }); });

  if (!st) return <div className="page world" data-tour="world"><h1>Universe</h1><p className="muted">Loading…</p></div>;
  const node = st.nodes.find((/** @type {any} */ n) => n.id === sel);
  const add = (/** @type {any} */ o) => flush().then(() => call('world.add', { ...o, parent: node.id })).then(r => { show({ nodes: r.nodes }); setClosed(c => { const n = new Set(c); n.delete(node.id); return n; }); return r; }).catch(e => { notify(e.message, 'error'); return null; });
  const yours = (/** @type {any} */ r) => { show({ nodes: r.nodes }); setStamp(x => x + 1); notify(`${r.node.name} is yours now. Open it to name it and change it.`); };
  const goTo = (/** @type {any} */ r) => { if (!r) return; show({ nodes: r.nodes }); setClosed(new Set()); setSel(r.node.id); setTab('region'); };
  const importMap = () => flush().then(() => call('world.import', node.id)).then(goTo).catch(e => notify(e.message, 'error'));
  const remove = async () => {
    const held = rows(st.nodes, new Set()), i = held.findIndex(r => r.node.id === node.id), end = held.findIndex((r, k) => k > i && r.depth <= (held[i]?.depth ?? 0));
    const more = (end < 0 ? held.length : end) - i - 1;
    if (more && !window.confirm(`Remove ${node.name} and the ${more === 1 ? 'place' : `${more} places`} inside it? Copies go to the novel's backups.`)) return;
    clearTimeout(timer.current); pending.current = null; setSaved(true);
    call('world.remove', node.id).then(r => { show(r); setSel(r.nodes.some((/** @type {any} */ n) => n.id === node.parent) ? node.parent : r.nodes[0]?.id || ''); setTab('about'); }).catch(e => notify(e.message, 'error'));
  };
  const offline = async () => {
    setMaking('Making the map…');
    try {
      await flush();
      const { buildMap } = await import('../worldMapFile.js'), r = await buildMap(await call('world.state'), ctx.novel?.title || 'Universe', (i, of) => setMaking(`Place ${i} of ${of}`)), saved = await call('world.saveMap', r.html);
      if (saved) notify(`${saved.file} is saved (${saved.mb < 1 ? 'less than 1' : Math.round(saved.mb)} MB). Open it in any browser.${r.skipped.length ? ` No picture for: ${r.skipped.join(', ')}.` : ''}`);
    } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); }
    setMaking('');
  };
  const picture = PICTURE[node?.scale], up = st.nodes.find((/** @type {any} */ n) => n.id === node?.parent);
  const tabs = [['about', 'About'], ['laws', 'Laws'], ...(picture ? [picture] : []), ...(['body', 'system', 'galaxy'].includes(node?.scale) ? [['peoples', 'Peoples']] : []), ['ideas', 'Ideas']];
  return (
    <div className="page world" data-tour="world">
      <header className="page-head"><h1>Universe</h1>{st.nodes.length > 0 && <div className="row" role="group" aria-label="Places or path"><button className={`chip${path ? '' : ' on'}`} aria-pressed={!path} onClick={() => setPath(false)}>Places</button><button className={`chip${path ? ' on' : ''}`} aria-pressed={path} onClick={() => flush().then(() => setPath(true))}>Path</button></div>}{st.nodes.length > 0 && <button className="small" disabled={!!making} title="One file with every place, to zoom through in any browser, without internet" onClick={offline}>Offline map…</button>}{st.nodes.length > 0 && <button className="small" title="One file with only the places readers know by a chapter" onClick={() => flush().then(() => setReaders(true))}>Map for readers…</button>}{node && !path && !CLAUDE_ONLY && <Suspense fallback={null}><StudioUniverse node={node} title={ctx.novel?.title || 'Universe'} flush={flush} notify={notify} /></Suspense>}{making && <span className="muted small" role="status"><span className="spinner" /> {making}</span>}{node && !path && <span className="muted small" role="status">{saved ? 'Saved' : 'Saving…'}</span>}</header>
      {readers && <Suspense fallback={null}><ReaderMap st={st} title={ctx.novel?.title || 'Universe'} notify={notify} onClose={() => setReaders(false)} /></Suspense>}
      {st.problems.length > 0 && <p className="warn">{st.problems.length === 1 ? 'A place' : `${st.problems.length} places`} can’t be read and {st.problems.length === 1 ? 'was' : 'were'} left alone ({st.problems.join(', ')}). Is it from a newer version of Inkwright?</p>}
      {!st.nodes.length ? (st.problems.length ? null : <Start st={st} onStart={o => call('world.start', o).then(r => { show(r); setSel(r.nodes[0].id); }).catch(e => notify(e.message, 'error'))} />)
        : path ? <Suspense fallback={<p className="muted">Loading…</p>}><StoryPath nodes={st.nodes} notify={notify} onOpen={id => { setPath(false); open(id); }} /></Suspense>
        : <div className="world-grid">
          <nav className="world-tree" aria-label="Places">
            <ul>{list.map(({ node: n, depth, more }) => (
              <li key={n.id} style={{ paddingLeft: depth * 14 }}>
                {more ? <button className="icon small" aria-label={`${closed.has(n.id) ? 'Open' : 'Fold'} ${n.name}`} aria-expanded={!closed.has(n.id)} onClick={() => setClosed(c => { const s = new Set(c); if (!s.delete(n.id)) s.add(n.id); return s; })}>{closed.has(n.id) ? '▸' : '▾'}</button> : <span className="world-dot" aria-hidden="true">·</span>}
                <button className={`link grow${n.id === sel ? ' on' : ''}`} aria-current={n.id === sel ? 'true' : undefined} onClick={() => open(n.id)}>{n.name}</button>
              </li>
            ))}</ul>
          </nav>
          {node && <section className="cast-sheet" aria-label={node.name}>
            <div className="tabs" role="tablist" aria-label={`Parts of ${node.name}`}>
              {tabs.map(([id, label]) => <button key={id} role="tab" id={`world-tab-${id}`} aria-controls="world-panel" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(/** @type {string} */ (id))}>{label}</button>)}
            </div>
            <div className="cast-panel" role="tabpanel" id="world-panel" aria-labelledby={`world-tab-${tab}`}>
              {picture?.[0] === tab && up && PICTURE[up.scale] && <button className="link small" onClick={() => enter(up.id)}>↑ Out to {up.name}</button>}
              {tab === 'laws' ? <Laws key={node.id} st={st} node={node} stamp={stamp} change={change} notify={notify} />
                : tab === 'planes' ? <Suspense fallback={<p className="muted">Loading…</p>}><PlaneMap nodes={st.nodes} universe={node.id} onOpen={enter} /></Suspense>
                : tab === 'space' ? <Suspense fallback={<p className="muted">Loading…</p>}><SpaceView key={node.id} node={node} stamp={stamp} onOpen={enter} notify={notify} onKeep={yours} /></Suspense>
                : tab === 'map' ? <Suspense fallback={<p className="muted">Loading…</p>}><PlanetMap key={node.id} node={node} stamp={stamp} change={change} notify={notify} regions={st.nodes.filter((/** @type {any} */ n) => n.parent === node.id && n.scale === 'region')} onOpen={enter} onRegion={at => add({ scale: 'region', name: `Region of ${node.name}`, at }).then(goTo)} /></Suspense>
                : tab === 'peoples' ? <Suspense fallback={<p className="muted">Loading…</p>}><Peoples key={node.id} node={node} stamp={stamp} change={change} notify={notify} onMap={() => setTab(picture?.[0] || 'about')} /></Suspense>
                : tab === 'ideas' ? <Suspense fallback={<p className="muted">Loading…</p>}><Ideas key={node.id} node={node} ctx={ctx} change={change} save={flush} /></Suspense>
                : tab === 'region' ? <Suspense fallback={<p className="muted">Loading…</p>}><RegionMap key={node.id} node={node} nodes={st.nodes} stamp={stamp} change={change} notify={notify} onOpen={open} onKeep={yours} /></Suspense>
                : <About key={node.id} st={st} node={node} stamp={stamp} change={change} onAdd={add} onOpen={open} onRemove={remove} onImport={importMap} />}
            </div>
          </section>}
        </div>}
    </div>
  );
}

/** How the universe is built and which laws hold in it. @param {{ st: any, onStart: (o: any) => void }} props */
function Start({ st, onStart }) {
  const [cosmology, setCosmology] = useState(/** @type {string} */ (st.suggested || ''));
  const [preset, setPreset] = useState('');
  const [world, setWorld] = useState('');
  const cards = (/** @type {any[]} */ list, /** @type {string} */ on, /** @type {(id: string) => void} */ pick, /** @type {string} */ label) => (
    <div className="powers-cards" role="group" aria-label={label}>{list.map(x => (
      <button key={x.id} className={`setup-card${on === x.id ? ' on' : ''}`} aria-pressed={on === x.id} onClick={() => pick(x.id)}>
        <b>{x.name}</b>{x.id === st.suggested && <span className="tag">from your story setup</span>}<span className="small">{x.description}</span><span className="muted small">{x.more}</span>
      </button>))}</div>);
  return (
    <section aria-label="Start your universe">
      <p>Where does your story happen? Pick how the universe is built and which laws hold in it. You get one star system with a first world, and can change or remove everything later.</p>
      <h3>How it is built</h3>
      {cards(st.cosmologies, cosmology, setCosmology, 'How the universe is built')}
      <h3>Which laws hold</h3>
      {cards(st.presets, preset, setPreset, 'Laws')}
      <label>Name of the first world<input value={world} placeholder="The first world" onChange={e => setWorld(e.target.value)} /></label>
      <button className="primary" disabled={!cosmology || !preset} onClick={() => onStart({ cosmology, preset, world })}>{cosmology && preset ? 'Start this universe' : 'Pick one of each'}</button>
    </section>
  );
}

/** @param {{ st: any, node: any, stamp: number, change: (p: any) => void, onAdd: (o: any) => Promise<any>, onOpen: (id: string) => void, onRemove: () => void, onImport: () => void }} props */
function About({ st, node, stamp, change, onAdd, onOpen, onRemove, onImport }) {
  const kids = st.nodes.filter((/** @type {any} */ n) => n.parent === node.id), can = inside(node.scale);
  const [scale, setScale] = useState(/** @type {string} */ (SCALES.find(s => s.id === node.scale)?.next || ''));
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const types = (/** @type {string} */ s) => st.celestial.filter((/** @type {any} */ c) => TYPES[s]?.includes(c.kind));
  const own = types(node.scale), fresh = types(scale), table = useScenes(stamp);
  const add = () => { if (name.trim()) onAdd({ scale, name, template: type || fresh[0]?.id }).then(r => { if (r) { setName(''); } }); };
  return (
    <div className="cast-form">
      <label>Name<input value={node.name} onChange={e => change({ name: e.target.value })} /></label>
      <p className="muted small">{scaleName(node.scale)}{node.kind ? ` · ${node.kind}` : ''}{node.inhabitants.length ? ` · lives here: ${node.inhabitants.join(', ')}` : ''}</p>
      {own.length > 0 && <label>Type<select value={node.template || ''} onChange={e => change({ template: e.target.value })}>{!node.template && <option value="">Not set</option>}{own.map((/** @type {any} */ c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <span className="muted small">{own.find((/** @type {any} */ c) => c.id === node.template)?.description}</span></label>}
      <label>Notes<textarea rows={5} value={node.notes} onChange={e => change({ notes: e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={node.canon} onChange={e => change({ canon: e.target.checked })} /> This place is in the story</label>
      {node.canon && <p className="muted small">The codex knows it now, and it has a page in Reference Material › World.</p>}
      {node.links.length > 0 && <div><b>Ways out</b><ul className="world-links">{node.links.map((/** @type {any} */ l, /** @type {number} */ i) => <li key={i}><button className="link" onClick={() => onOpen(l.to)}>{st.nodes.find((/** @type {any} */ n) => n.id === l.to)?.name || l.to}</button> <span className="muted small">{l.via}{l.twoWay === false ? ' (one way)' : ''}</span></li>)}</ul></div>}
      {can.length > 0 && <fieldset><legend>Inside</legend>
        {!kids.length && <p className="muted small">Nothing yet.</p>}
        {kids.length > 0 && <ul className="world-links">{kids.map((/** @type {any} */ k) => <li key={k.id}><button className="link" onClick={() => onOpen(k.id)}>{k.name}</button> <span className="muted small">{scaleName(k.scale)}</span></li>)}</ul>}
        <div className="row wrap">
          <label>What<select value={scale} onChange={e => { setScale(e.target.value); setType(''); }}>{can.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {fresh.length > 0 && <label>Type<select value={type || fresh[0].id} onChange={e => setType(e.target.value)}>{fresh.map((/** @type {any} */ c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <label className="grow">Name<input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></label>
          <button disabled={!name.trim()} onClick={add}>Add</button>
        </div>
        {['plane', 'body'].includes(node.scale) && <p className="small"><button className="link small" onClick={onImport}>Import a map from Azgaar’s Fantasy Map Generator…</button> <span className="muted">There: Export, JSON, Full.</span></p>}
      </fieldset>}
      <PlaceScenes table={table} nodes={st.nodes} node={node} />
      <div><button className="danger small" onClick={onRemove}>Remove {node.name}…</button></div>
    </div>
  );
}

const CATEGORY = /** @type {Record<string, string>} */ ({ physical: 'Nature', magical: 'Magic', metaphysical: 'Deeper laws', soul: 'Souls', divine: 'Gods', life: 'Life and death', spatial: 'Space', temporal: 'Time' });
const PARAM = /** @type {Record<string, string>} */ ({ gravityG: 'Gravity (Earth = 1)', dayHours: 'Hours in a day', yearDays: 'Days in a year', moons: 'Moons', tiltDeg: 'Tilt of the axis, in degrees', cycleDays: 'Days in a cycle', price: 'The price', monsterThreshold: 'Monsters appear from this density', windowHours: 'Hours after death', ratio: 'One day here is this many outside' });

/** The laws at a place: from above, switched off, and its own. @param {{ st: any, node: any, stamp: number, change: (p: any) => void, notify: any }} props */
function Laws({ st, node, stamp, change, notify }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  useEffect(() => { call('world.laws', node.id).then(setR).catch(e => notify(e.message, 'error')); }, [node.id, stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <p className="muted">Loading…</p>;
  const by = new Map(st.laws.map((/** @type {any} */ l) => [l.id, l])), held = new Map(r.laws.map((/** @type {any} */ l) => [l.id, l]));
  const from = (/** @type {any} */ l) => (l.from === node.id ? 'set here' : `from ${st.nodes.find((/** @type {any} */ n) => n.id === l.from)?.name || 'above'}`);
  const without = (/** @type {string} */ id) => Object.fromEntries(Object.entries(node.params).filter(([k]) => !k.startsWith(`${id}.`)));
  const off = (/** @type {string} */ id) => change(node.laws.includes(id) ? { laws: node.laws.filter((/** @type {string} */ x) => x !== id), without: node.without, params: without(id) } : { without: [...node.without, id], params: without(id) });
  const on = (/** @type {string} */ id) => change(node.without.includes(id) ? { without: node.without.filter((/** @type {string} */ x) => x !== id) } : { laws: [...node.laws, id] });
  const groups = Object.keys(CATEGORY).map(c => [c, st.laws.filter((/** @type {any} */ l) => l.category === c)]).filter(([, l]) => /** @type {any[]} */ (l).length);
  const sorts = [...new Set([...Object.keys(CATEGORY), ...st.laws.map((/** @type {any} */ l) => l.category)])];
  const kinds = sorts.map(id => ({ id, laws: r.laws.filter((/** @type {any} */ l) => /** @type {any} */ (by.get(l.id)).category === id) })).filter(k => k.laws.length);
  return (
    <div className="world-laws">
      <p className="muted small">A place has the laws of the place it is in. Change one here, and it holds here and in everything inside.</p>
      {r.laws.length === 0 && <p className="muted">No laws here yet.</p>}
      <Sections page="world.laws" label="Kinds of law" level="h3" parts={kinds.map(k => ({ id: k.id, title: CATEGORY[k.id] || k.id }))}>
      {kinds.map(k => <Section key={k.id} id={k.id} note={String(k.laws.length)}><ul>{k.laws.map((/** @type {any} */ l) => { const law = /** @type {any} */ (by.get(l.id)); return (
        <li key={l.id}>
          <div className="row"><b className="grow">{law.name}</b><span className="muted small">{from(l)}</span><button className="link small" aria-label={`Switch off ${law.name}`} onClick={() => off(l.id)}>Switch off here</button></div>
          <span className="small">{law.statement}</span>
          <div className="row wrap">{Object.entries(l.params).filter(([k, v]) => PARAM[k] && typeof v !== 'boolean').map(([k, v]) => (
            <label key={k} className="row small">{PARAM[k]}<input type={typeof v === 'number' ? 'number' : 'text'} step="any" min={0} key={`${l.id}.${k}`} defaultValue={/** @type {any} */ (v)}
              onChange={e => { const x = typeof v === 'number' ? Number(e.target.value) : e.target.value; if (e.target.value !== '' && (typeof x === 'string' || x >= 0)) change({ params: { ...node.params, [`${l.id}.${k}`]: x } }); }} /></label>))}</div>
        </li>); })}</ul></Section>)}
      </Sections>
      {r.off.length > 0 && <p className="small">Switched off here: {r.off.map((/** @type {string} */ id) => <button key={id} className="chip" onClick={() => on(id)}>{/** @type {any} */ (by.get(id)).name} ↺</button>)}</p>}
      <details><summary>Add a law</summary>{groups.map(([c, laws]) => <div key={/** @type {string} */ (c)}><b className="small">{CATEGORY[/** @type {string} */ (c)]}</b>
        <ul>{/** @type {any[]} */ (laws).filter(l => !held.has(l.id)).map(l => <li key={l.id}><button className="link" onClick={() => on(l.id)}>{l.name}</button> <span className="muted small">{l.statement}</span></li>)}</ul></div>)}</details>
    </div>
  );
}
