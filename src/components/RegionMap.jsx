import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { labels, paintRegion, pathOn, scaleBar, stateColour } from '../regionMap.js';
import { regionPictures } from '../mapPictures.js';
import { PINS, pinOf, readPins, scenesAt, shows } from '../placeScenes.js';
import PlaceScenes, { useScenes } from './PlaceScenes.jsx';
const PrintMap = lazy(() => import('./PrintMap.jsx'));

const ZOOM = 3, SHOWN = 40, TIER = /** @type {Record<string, string>} */ ({ city: 'City', town: 'Town', village: 'Village' }), DOT = /** @type {Record<string, number>} */ ({ city: 2.6, town: 1.9, village: 1.2 });

/**
 * A region's map: ground, rivers, roads, towns and, if there are any, states (M16 item 22, ADR 081).
 * @param {{ node: any, nodes: any[], stamp: number, change: (p: any) => void, notify: any, onOpen: (id: string) => void, onKeep: (r: any) => void }} props
 */
export default function RegionMap({ node, nodes, stamp, change, notify, onOpen, onKeep }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  const [layer, setLayer] = useState(/** @type {'biome' | 'height'} */ ('biome'));
  const [show, setShow] = useState({ rivers: true, roads: true, towns: true, states: true, path: true });
  const [stops, setStops] = useState(/** @type {any[]} */ ([]));   // the main character's path (ADR 084)
  const [upTo, setUpTo] = useState(/** @type {number | null} */ (null));   // null: the whole path
  const [sel, setSel] = useState(-1);
  const [find, setFind] = useState('');
  const [print, setPrint] = useState(false);
  const [pins, setPins] = useState(() => readPins(localStorage.getItem('map.pins')));   // the groups that are hidden (ADR 159)
  const table = useScenes(stamp);
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null));
  useEffect(() => { let here = true; call('world.region', node.id).then(x => { if (here) setR(x); }).catch(e => { if (here) setR({ map: null, why: e.message }); }); return () => { here = false; }; }, [node.id, stamp]);
  useEffect(() => { let here = true; call('path.view').then(x => { if (here) setStops(x.stops); }).catch(() => {}); return () => { here = false; }; }, [stamp]);   // without the path the map still shows
  const m = r?.map, played = useMemo(() => new Set(/** @type {string[]} */ ((m?.towns || []).filter((/** @type {any} */ t) => t.id && scenesAt(table, nodes, t.id).length).map((/** @type {any} */ t) => t.id))), [m, table, nodes]);
  const names = useMemo(() => (m ? labels(m.towns, m.w, m.h) : new Map()), [m]);
  useEffect(() => {
    const g = canvas.current?.getContext('2d');
    if (!g || !m) return;
    const img = g.createImageData(m.w * ZOOM, m.h * ZOOM);
    paintRegion(m, r.biomes, layer, show.states, img.data, ZOOM);
    g.putImageData(img, 0, 0);
  }, [m, r, layer, show.states]);
  if (!r) return <p className="muted">Making the map…</p>;
  if (!m) return <p className="warn">{r.why}</p>;
  const town = m.towns.find((/** @type {any} */ t) => t.key === sel), q = find.trim().toLowerCase(), hits = m.towns.filter((/** @type {any} */ t) => !q || t.name.toLowerCase().includes(q)), bar = scaleBar(m.km);
  const path = (/** @type {number[][]} */ p) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const box = (/** @type {'rivers' | 'roads' | 'towns' | 'states' | 'path'} */ k, /** @type {string} */ label) => <label className="check small"><input type="checkbox" checked={show[k]} onChange={e => setShow({ ...show, [k]: e.target.checked })} /> {label}</label>;
  const all = pathOn(m, node.id, nodes, stops, null), way = upTo === null ? all : pathOn(m, node.id, nodes, stops, upTo);
  const pin = (/** @type {{ off: string[], played: boolean }} */ next) => { localStorage.setItem('map.pins', JSON.stringify(next)); setPins(next); };
  const groups = PINS.map(([k, label]) => ({ k, label, count: m.towns.filter((/** @type {any} */ t) => pinOf(t) === k).length })).filter(g => g.count);
  const state = (/** @type {any} */ t) => (t.state ? m.states?.[t.state - 1]?.name : '');
  return (
    <div className="region">
      <div className="row wrap">
        <label className="row small">Show<select value={layer} onChange={e => setLayer(/** @type {any} */ (e.target.value))}><option value="biome">Landscapes</option><option value="height">Heights</option></select></label>
        {box('rivers', 'Rivers')}{box('roads', 'Roads')}{box('towns', 'Towns')}{m.states?.length > 0 && box('states', 'States')}{all.towns.length > 0 && box('path', 'Path')}
        {show.path && all.last > 1 && <label className="row small">Up to chapter<input type="range" min={1} max={all.last} value={upTo ?? all.last} aria-valuetext={upTo === null ? 'the whole path' : `chapter ${upTo}`} onChange={e => { const n = Number(e.target.value); setUpTo(n >= all.last ? null : n); }} /><span className="map-upto">{upTo ?? 'all'}</span></label>}
        <span className="grow" />
        {!r.imported && <label className="row small">Width<select value={m.km} onChange={e => change({ at: { lat: 0, lon: 0, ...(m.at || {}), km: Number(e.target.value) } })}>{[...new Set([300, 600, 1200, 2000, 3500, m.km])].sort((a, b) => a - b).map(k => <option key={k} value={k}>{k.toLocaleString('en')} km</option>)}</select></label>}
        {!r.imported && <button className="small" title="The same spot with other hills, coasts and towns" onClick={() => change({ seed: Math.floor(Math.random() * 0x7fffffff), ...(m.at ? { at: m.at } : {}) })}>Another map</button>}
      </div>
      {show.towns && m.towns.length > 0 && <div className="row wrap small map-pins"><span role="group" aria-label="Towns on the map" className="row wrap">{groups.map(g => { const on = !pins.off.includes(g.k); return <button key={g.k} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pin({ ...pins, off: on ? [...pins.off, g.k] : pins.off.filter(x => x !== g.k) })}>{g.label} {g.count}</button>; })}</span>
        {(played.size > 0 || pins.played) && <label className="check"><input type="checkbox" checked={pins.played} onChange={e => pin({ ...pins, played: e.target.checked })} /> Only where a scene plays</label>}</div>}
      <div className="region-map" style={{ aspectRatio: `${m.w} / ${m.h}` }}>
        <canvas ref={canvas} width={m.w * ZOOM} height={m.h * ZOOM} />
        <svg viewBox={`0 0 ${m.w} ${m.h}`} role="img" aria-label={`Map of ${node.name}, ${m.km.toLocaleString('en')} km wide, with ${m.towns.length} towns: ${m.towns.slice(0, 5).map((/** @type {any} */ t) => t.name).join(', ')}`}>
          {show.rivers && m.rivers.map((/** @type {any} */ x, /** @type {number} */ i) => <path key={i} d={path(x.points)} stroke="#2f6fb0" strokeWidth={x.width * 0.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          {show.roads && m.roads.map((/** @type {any} */ x, /** @type {number} */ i) => <path key={i} d={path(x.points)} stroke="#5b2d14" strokeWidth={x.kind === 'road' ? 0.8 : 0.5} strokeDasharray={x.kind === 'road' ? undefined : '1.6 1.3'} fill="none" strokeLinejoin="round" />)}
          {show.towns && m.towns.map((/** @type {any} */ t) => { const n = names.get(t.key), d = DOT[t.tier] || 1.5; return t.key === sel || (shows(t, pins, played) && (n || m.towns.length < 80)) ? (
            <g key={t.key} className="town" onClick={() => setSel(t.key)}>
              {t.key === sel && <circle cx={t.x} cy={t.y} r={d + 2.4} fill="none" stroke="#fff" strokeWidth={1.2} />}
              {t.capital ? <rect x={t.x - d} y={t.y - d} width={2 * d} height={2 * d} fill="#fff" stroke="#111" strokeWidth={0.7} /> : <circle cx={t.x} cy={t.y} r={d} fill={t.id ? '#ffd76a' : '#fff'} stroke="#111" strokeWidth={0.7} />}
              {n && <text x={n.x} y={n.y} fontSize={n.size} textAnchor={n.anchor} fontWeight={t.id || t.tier === 'city' ? 700 : 500}>{t.name}</text>}
            </g>) : null; })}
          {show.path && <g className="region-path" pointerEvents="none">{way.lines.map((p, i) => <path key={i} d={path(p)} stroke="#ffb347" strokeWidth={1.4} strokeDasharray="3.5 2.2" fill="none" />)}{way.towns.map(t => <circle key={t.key} cx={t.x} cy={t.y} r={4.6} fill="none" stroke="#ffb347" strokeWidth={1.3} />)}</g>}
          <g className="scale-bar"><path d={`M8 ${m.h - 9}v3h${(bar / m.km * m.w).toFixed(1)}v-3`} fill="none" stroke="#111" strokeWidth={0.9} /><text x={10} y={m.h - 9} fontSize={5.5}>{bar.toLocaleString('en')} km</text></g>
        </svg>
      </div>
      {show.path && all.towns.length > 0 && <p className="small path-so-far">{upTo === null ? 'The path here' : `The path up to chapter ${upTo}`}: {way.towns.map(t => `${t.name}${t.when.length ? ` (chapter ${t.when.join(', ')})` : ''}`).join(' → ') || 'nowhere in this region yet'}.</p>}
      <p className="small" role="status">{town ? <><b>{town.name}</b>: {TIER[town.tier] || town.tier}{town.capital ? ', capital' : ''}{state(town) ? ` of ${state(town)}` : ''}, about {town.population.toLocaleString('en')} people{town.race ? `, mostly ${town.race.toLowerCase()}` : ''}{town.port ? ', with a harbour' : ''}.{town.orgs?.length > 0 && ` Here: ${town.orgs.map((/** @type {string} */ o) => r.organizations[o]).join(', ')}.`} {town.id ? <button className="small" onClick={() => onOpen(town.id)}>Open {town.name}</button> : <button className="small" onClick={() => call('world.keepTown', node.id, town.key).then(onKeep).catch(e => notify(e.message, 'error'))}>Keep this town</button>}</> : <span className="muted">Click a town to see more. The white ones are ideas; keep one, and it is yours to name and change.</span>}</p>
      {town?.id && <PlaceScenes table={table} nodes={nodes} node={nodes.find((/** @type {any} */ x) => x.id === town.id) || town} />}
      {show.states && m.states?.length > 0 && <ul className="orbits">{m.states.map((/** @type {any} */ s, /** @type {number} */ i) => <li key={s.id}><span className="dot" style={{ background: s.colour || stateColour(s.k ?? i) }} aria-hidden="true" />{s.name}</li>)}</ul>}
      <details onToggle={e => setPrint(e.currentTarget.open)}><summary>Map for the book</summary>{print && <Suspense fallback={<p className="muted">Loading…</p>}><PrintMap id={node.id} key={`${node.id} ${stamp}`} name={node.name} notify={notify} make={() => ({ tall: m.h / m.w, km: m.km, states: m.states || [], ...regionPictures(m, r.biomes, { type: 'image/jpeg', zoom: 6, all: true }) })} /></Suspense>}</details>
      <details open={m.towns.length <= SHOWN}><summary>Towns ({m.towns.length})</summary>
        {m.towns.length > SHOWN && <label className="small">Find a town<input value={find} onChange={e => setFind(e.target.value)} /></label>}
        <ul className="orbits">{hits.slice(0, SHOWN).map((/** @type {any} */ t) => <li key={t.key} className={t.key === sel ? 'on' : ''}><button className="link" aria-pressed={t.key === sel} onClick={() => setSel(t.key === sel ? -1 : t.key)}>{t.id ? <b>{t.name}</b> : t.name}</button> <span className="muted small">{TIER[t.tier] || t.tier}{t.id ? '' : ' · an idea'}</span></li>)}</ul>
        {hits.length > SHOWN && <p className="muted small">{hits.length - SHOWN} more. Type a part of the name to find one.</p>}
      </details>
    </div>
  );
}
