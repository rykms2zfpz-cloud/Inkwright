import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import Globe from './Globe.jsx';
import { colours, direction, LAYERS, nearest, place, raster, rivers, tinted } from '../planetMap.js';
import { stateColour } from '../regionMap.js';
import { planetPictures } from '../mapPictures.js';
const PrintMap = lazy(() => import('./PrintMap.jsx'));

const LIVES = ['culture', 'state'], W = 1200, KNOBS = [['water', 'Water, % of the surface', 0, 100], ['plates', 'Plates (fewer make larger continents)', 2, 60], ['warmth', 'Warmer or colder, °C', -60, 60], ['rain', 'More or less rain', -50, 50]];

/**
 * A planet made from its seed, as a flat map (M16, ADR 079). A click tells what is there.
 * @param {{ node: any, stamp: number, change: (p: any) => void, notify: any, regions: any[], onOpen: (id: string) => void, onRegion: (at: { lat: number, lon: number, km: number }) => void }} props
 */
export default function PlanetMap({ node, stamp, change, notify, regions, onOpen, onRegion }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  const [layer, setLayer] = useState('biome');
  const [q, setQ] = useState(/** @type {any} */ (null));   // who lives here
  const [spot, setSpot] = useState(-1);
  const [showRivers, setShowRivers] = useState(true);
  const [round, setRound] = useState(true);
  const [print, setPrint] = useState(false);
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null));
  useEffect(() => {
    let here = true;
    Promise.all([call('world.planet', node.id), call('world.people', node.id)]).then(([x, y]) => { if (here) { setR(x); setQ(y); setSpot(-1); } }).catch(e => notify(e.message, 'error'));
    return () => { here = false; };
  }, [node.id, stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const p = r?.planet, disc = !!r?.disc, H = disc ? W : W / 2;
  const cells = useMemo(() => (p ? raster(p, W, H, disc) : null), [p, H, disc]);
  const globe = round && !disc;
  const biomes = r?.biomes, people = q?.people;
  const colour = useMemo(() => {   // the globe paints rivers as cells
    if (!p || !biomes) return null;
    let c = colours(p, LIVES.includes(layer) ? 'biome' : layer, biomes);
    if (people && LIVES.includes(layer)) c = tinted(p, c, people[layer], layer === 'state' ? k => stateColour(k - 1) : k => stateColour(k * 3));
    if (people && layer === 'state') for (const s of people.states) c.set([255, 255, 255], people.towns[s.capital].cell * 3);
    if (globe && showRivers && layer !== 'plate') for (let i = 0; i < p.count; i++) if (p.elevation[i] >= 0 && p.flow[i] > p.river) c.set([63, 127, 192], i * 3);
    return c;
  }, [p, layer, showRivers, biomes, people, globe]);
  useEffect(() => {
    const g = canvas.current?.getContext('2d');
    if (!g || !cells || !colour) return;
    const c = colour, img = g.createImageData(W, H);
    for (let i = 0; i < cells.length; i++) { const k = cells[i]; if (k < 0) continue; img.data[i * 4] = c[k * 3]; img.data[i * 4 + 1] = c[k * 3 + 1]; img.data[i * 4 + 2] = c[k * 3 + 2]; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    const at = (/** @type {number} */ i) => { const [u, v] = place(p.points[i * 3], p.points[i * 3 + 1], p.points[i * 3 + 2], r.disc); return [u * W, v * H]; };
    if (showRivers && layer !== 'plate') { g.strokeStyle = '#3f7fc0'; g.lineCap = 'round'; for (const s of rivers(p)) { const [a, b] = at(s.from), [x, y] = at(s.to); if (Math.abs(a - x) > W / 4) continue; g.lineWidth = s.width * 1.6; g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); } }
    if (spot >= 0) { const [a, b] = at(spot); g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(a, b, 11, 0, 7); g.stroke(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.arc(a, b, 13, 0, 7); g.stroke(); }
  }, [cells, colour, layer, showRivers, spot, globe]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!r) return <p className="muted">Making the planet…</p>;
  if (!p) return <p className="muted">{r.why}</p>;
  const pick = (/** @type {any} */ e) => { const b = e.currentTarget.getBoundingClientRect(), d = direction((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, r.disc); setSpot(d ? nearest(p, d[0], d[1], d[2]) : -1); };
  const set = (/** @type {string} */ path, /** @type {any} */ value) => change({ edits: [...node.edits.filter((/** @type {any} */ x) => x.path !== path), ...(value === null ? [] : [{ path, value }])] });
  const own = (/** @type {string} */ path) => node.edits.find((/** @type {any} */ x) => x.path === path)?.value;
  const here = () => { const d = 180 / Math.PI; onRegion({ lat: Math.asin(Math.max(-1, Math.min(1, p.points[spot * 3 + 1]))) * d, lon: Math.atan2(p.points[spot * 3 + 2], p.points[spot * 3]) * d, km: 1200 }); };
  const biome = spot >= 0 ? r.biomes[p.biome[spot]] : null;
  const lives = people && spot >= 0 ? [people.states[people.state[spot] - 1]?.name, people.races[people.culture[spot] - 1], people.towns.filter((/** @type {any} */ t) => t.cell === spot).map((/** @type {any} */ t) => `${t.capital ? 'the capital ' : ''}${t.name}, about ${t.population.toLocaleString('en')} people`)[0]].filter(Boolean).join('; ') : '';
  return (
    <div className="planet">
      <div className="row wrap">
        <label className="row small">Show<select value={layer} onChange={e => setLayer(e.target.value)}>{[...LAYERS, ...(people ? [['culture', 'Peoples'], ['state', 'States']] : [])].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        {!disc && <label className="row small">As<select value={round ? 'globe' : 'flat'} onChange={e => setRound(e.target.value === 'globe')}><option value="globe">Globe</option><option value="flat">Flat map</option></select></label>}
        <label className="check small"><input type="checkbox" checked={showRivers} onChange={e => setShowRivers(e.target.checked)} /> Rivers</label>
        <span className="grow" />
        <button className="small" title="The same settings with another seed" onClick={() => { if (window.confirm('Make a different planet here? The one you see now is replaced.')) change({ seed: Math.floor(Math.random() * 0x7fffffff) }); }}>Another planet</button>
      </div>
      {globe ? <><Globe planet={p} colour={/** @type {any} */ (colour)} spot={spot} onPick={setSpot} label={`Globe of ${node.name}: ${Math.round(r.summary.water * 100)}% water`} /><p className="muted small globe-hint">Drag to turn, scroll to come closer. Arrow keys, + and − work too.</p></>
        : <canvas ref={canvas} width={W} height={H} className={r.disc ? 'disc' : ''} onClick={pick} role="img" aria-label={`Map of ${node.name}: ${Math.round(r.summary.water * 100)}% water; mostly ${r.summary.biomes.slice(0, 4).map((/** @type {any} */ b) => b.name).join(', ')}`} />}
      <p className="small" role="status">{biome ? <><b>{biome.name}</b>: {biome.description} {Math.round(p.temperature[spot])} °C{p.elevation[spot] < 0 ? '' : `, ${p.rain[spot] < 0.12 ? 'almost no rain' : p.rain[spot] < 0.27 ? 'little rain' : p.rain[spot] < 0.5 ? 'some rain' : 'much rain'}`}. Magic: {r.density[Math.max(0, r.density.findLastIndex((/** @type {any} */ d) => d.value <= p.energy[spot] + 0.12))].name.toLowerCase()}.{lives && ` Here: ${lives}.`}</> : <span className="muted">Click the map to see what is there.</span>}</p>
      <div className="row wrap"><button className="small" disabled={spot < 0} title={spot < 0 ? 'Click the map first' : undefined} onClick={here}>Make a map of the region here</button>{regions.map(n => <button key={n.id} className="chip" onClick={() => onOpen(n.id)}>{n.name}</button>)}</div>
      <details onToggle={e => setPrint(e.currentTarget.open)}><summary>Map for the book</summary>{print && <Suspense fallback={<p className="muted">Loading…</p>}><PrintMap id={node.id} key={`${node.id} ${stamp}`} name={node.name} notify={notify} make={() => ({ tall: disc ? 1 : 0.5, km: 40030, lines: [], states: [], ...planetPictures(r, q, { type: disc ? 'image/png' : 'image/jpeg', wide: 2400 }) })} /></Suspense>}</details>
      <div className="planet-knobs">{KNOBS.map(([path, label, min, max]) => (
        <label key={path} className="small">{label}<span className="row"><input type="range" min={min} max={max} value={own(/** @type {string} */ (path)) ?? Math.round(r.input[path])} onChange={e => set(/** @type {string} */ (path), Number(e.target.value))} /><output>{own(/** @type {string} */ (path)) ?? Math.round(r.input[path])}</output>
          {own(/** @type {string} */ (path)) !== undefined && <button className="link small" aria-label={`${label}: back to the planet's own`} onClick={() => set(/** @type {string} */ (path), null)}>↺</button>}</span></label>))}</div>
      <p className="muted small">{Math.round(r.summary.water * 100)}% water. On land and sea: {r.summary.biomes.slice(0, 9).map((/** @type {any} */ b) => `${b.name} ${b.share < 0.01 ? '<1' : Math.round(b.share * 100)}%`).join(', ')}.</p>
    </div>
  );
}
