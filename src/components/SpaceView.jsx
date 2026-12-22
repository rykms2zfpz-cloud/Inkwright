import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { skyPoint, systemLayout, yearText } from '../globe.js';
import { stateColour } from '../regionMap.js';
import { hex } from '../planetMap.js';
import { useEye } from '../useEye.js';

/** A star system or a galaxy made from its seed (M16, ADR 080). @param {{ node: any, stamp: number, onOpen: (id: string) => void, onKeep: (r: any) => void, notify: any }} props */
export default function SpaceView({ node, stamp, onOpen, onKeep, notify }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  useEffect(() => { let here = true; Promise.all([call('world.space', node.id), call('world.people', node.id)]).then(([x, q]) => { if (here) setR({ ...x, lives: q.realms, chosen: q.chosen }); }).catch(e => notify(e.message, 'error')); return () => { here = false; }; }, [node.id, stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <p className="muted">Loading…</p>;
  return r.system ? <System r={r} node={node} onOpen={onOpen} onKeep={(/** @type {any} */ o) => call('world.keep', node.id, o.slot).then(onKeep).catch(e => notify(e.message, 'error'))} /> : <Galaxy r={r} node={node} onOpen={onOpen} />;
}

/** @param {{ r: any, node: any, onOpen: (id: string) => void, onKeep: (o: any) => void }} props */
function System({ r, node, onOpen, onKeep }) {
  const [real, setReal] = useState(false);
  const [sel, setSel] = useState(-1);
  const W = 1000, H = 300, mid = H / 2, g = useMemo(() => systemLayout(r.system, real, W), [r, real]);
  const colour = (/** @type {string} */ t) => r.types[t]?.colour || '#999', o = r.system.orbits.find((/** @type {any} */ x) => x.slot === sel);
  const who = (/** @type {number} */ slot) => { const w = r.lives?.worlds.find((/** @type {any} */ x) => x.slot === slot); return w ? { ...w, race: r.chosen[w.race - 1].name, realm: r.lives.realms[w.realm].name } : null; }, here = o && who(o.slot);
  return (
    <div className="space">
      <div className="row wrap"><label className="check small"><input type="checkbox" checked={real} onChange={e => setReal(e.target.checked)} /> Real distances and sizes</label>
        <span className="muted small">{real ? 'True to scale: the planets are nearly too small to see.' : 'Shortened: distances and sizes are pulled together so that you see everything.'} The green band is where water stays liquid.</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="sky" role="img" aria-label={`${node.name}: ${r.system.orbits.map((/** @type {any} */ x) => x.name).join(', ')}`}>
        <rect x={g.warm[0]} width={Math.max(0, g.warm[1] - g.warm[0])} y={0} height={H} fill="#2f7a4a" opacity={0.28} />
        <circle cx={0} cy={mid} r={real ? 6 : 60} fill={r.star.colour === '#000000' ? '#222' : r.star.colour} stroke={r.star.colour === '#000000' ? '#ffb36b' : 'none'} />
        {g.orbits.map(p => <g key={p.slot} onClick={() => setSel(p.slot)} style={{ cursor: 'pointer' }}>
          <path d={`M ${p.x} 0 Q ${p.x + (real ? 4 : 16)} ${mid} ${p.x} ${H}`} fill="none" stroke={p.slot === sel ? '#fff' : '#7a86a8'} strokeWidth={p.type === 'asteroid-belt' ? 7 : 1} strokeDasharray={p.type === 'asteroid-belt' ? '2 5' : undefined} opacity={p.type === 'asteroid-belt' ? 0.6 : 0.5} />
          {p.r > 0 && <circle cx={p.x + (real ? 2 : 8)} cy={mid} r={p.r} fill={colour(p.type)} stroke={p.body ? '#fff' : 'none'} strokeWidth={2} />}
        </g>)}
      </svg>
      <ul className="orbits">{r.system.orbits.map((/** @type {any} */ p) => (
        <li key={p.slot} className={p.slot === sel ? 'on' : ''}><button className="link" aria-pressed={p.slot === sel} onClick={() => setSel(p.slot === sel ? -1 : p.slot)}><span className="dot" style={{ background: colour(p.type) }} aria-hidden="true" />{p.body ? <b>{p.name}</b> : p.name}</button> <span className="muted small">{r.types[p.type]?.name}{p.body ? '' : ' · an idea'}{who(p.slot) ? ` · ${who(p.slot)?.race}` : ''}</span></li>))}</ul>
      {o && <section className="card inset" aria-label={o.name}>
        <div className="row wrap"><b className="grow">{o.name}</b>{o.body ? <button className="small" onClick={() => onOpen(o.body)}>Open {o.name}</button> : o.type !== 'asteroid-belt' && <button className="small" onClick={() => onKeep(o)}>Keep this planet</button>}</div>
        <p className="small">{r.types[o.type]?.description} {o.au.toFixed(2)} times as far from its star as the Earth from the Sun. A year: {yearText(o.days)}.{o.radiusKm ? ` Radius: ${o.radiusKm.toLocaleString('en')} km.` : ''}{o.moons ? ` Moons: ${o.moons}.` : ''}</p>
        {here && <p className="small">{here.kind === 'outpost' ? 'An outpost' : 'A settled world'} of the {here.realm}: about {here.population.toLocaleString('en')} people, mostly {here.race.toLowerCase()}.</p>}
        {!o.body && o.type !== 'asteroid-belt' && <p className="muted small">An idea from the seed of this system. Keep it, and it becomes a place of yours that you can name and change.</p>}
      </section>}
      {r.system.extra.length > 0 && <p className="small">No orbit left for: {r.system.extra.map((/** @type {any} */ x) => <button key={x.id} className="link small" onClick={() => onOpen(x.id)}>{x.name}</button>)}</p>}
    </div>
  );
}

const TONES = ['255,214,160', '255,248,240', '160,190,255'];
/** @param {{ r: any, node: any, onOpen: (id: string) => void }} props */
function Galaxy({ r, node, onOpen }) {
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null)), { eye, props } = useEye({ yaw: 0, pitch: 0.95, zoom: 0.72 }, { min: 0.4, max: 6, low: 0.25, high: Math.PI / 2 });
  const W = 1100, H = 640, S = 520;
  useEffect(() => {
    const c = canvas.current?.getContext('2d'), g = r.galaxy;
    if (!c) return;
    c.globalCompositeOperation = 'source-over'; c.fillStyle = '#07070f'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (const k of g.clouds) { const [x, y] = skyPoint(k.x, k.y, 0, eye), R = k.size * S * eye.zoom, px = W / 2 + x * S, py = H / 2 - y * S, f = c.createRadialGradient(px, py, 0, px, py, R); f.addColorStop(0, k.tone ? 'rgba(90,120,255,.20)' : 'rgba(255,110,170,.20)'); f.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = f; c.fillRect(px - R, py - R, 2 * R, 2 * R); }
    for (let t = 0; t < 3; t++) { c.fillStyle = `rgba(${TONES[t]},.55)`; for (let i = 0; i < g.count; i++) if (g.tone[i] === t) { if (r.lives) { const k = r.lives.realm[i]; c.fillStyle = k ? `rgba(${hex(stateColour(k - 1)).join(',')},.75)` : `rgba(${TONES[t]},.3)`; } const [x, y] = skyPoint(g.at[i * 3], g.at[i * 3 + 1], g.at[i * 3 + 2], eye), s = i % 9 ? 1.2 : 2; c.fillRect(W / 2 + x * S, H / 2 - y * S, s, s); } }
  }, [r, eye]);
  const at = (/** @type {number[]} */ p) => { const [x, y] = skyPoint(p[0], p[1], 0, eye); return { left: `${50 + x * S / W * 100}%`, top: `${50 - y * S / H * 100}%` }; };
  return (
    <div className="space">
      <p className="muted small">Drag to turn, scroll to come closer. Arrow keys, + and − work too.</p>
      <div className="galaxy"><canvas ref={canvas} width={W} height={H} tabIndex={0} role="img" aria-label={`${node.name}, ${r.star.name}`} {...props} />
        {r.places.map((/** @type {any} */ p) => <button key={p.id} className="star-name" style={at(p.at)} onClick={() => onOpen(p.id)}>{p.name}</button>)}</div>
      {r.lives && <ul className="orbits">{r.lives.realms.map((/** @type {any} */ x, /** @type {number} */ i) => <li key={x.k}><span className="dot" style={{ background: stateColour(i) }} aria-hidden="true" />{x.name} <span className="muted small">{r.chosen[x.race - 1].name}</span></li>)}</ul>}
      {!r.places.length && <p className="muted small">No named places in it yet. Add a sector or a star system under About, and it shows up here.</p>}
    </div>
  );
}
