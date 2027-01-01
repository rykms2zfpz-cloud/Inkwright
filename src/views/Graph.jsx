import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } from 'd3-force';
import { call } from '../api.js';
import { settle } from '../graphLayout.js';
import { area, fold, inside } from '../graphFold.js';
import { during, linksAt, mood } from '../relationships.js';
import FactionForm from '../components/FactionForm.jsx';
import { useAsked } from '../askPage.js';
import { useUndone } from '../undo.js';
import { useSpot } from '../visits.js';
import { Door, Named } from '../components/Door.jsx';
import BoardLock, { useLock } from '../components/BoardLock.jsx';

// Story graph (ADR 031): every chapter, character, place, item, piece of lore, event and thread, and how they connect,
// drawn like Obsidian's graph view. The same graph can be saved as Obsidian notes in the "Story Notes" folder.
export const KINDS = [
  ['chapter', 'Chapters'], ['character', 'Characters'], ['faction', 'Factions'], ['place', 'Places'], ['event', 'Events'], ['thread', 'Threads'], ['item', 'Items'], ['lore', 'Lore'],
];
const MANY = 40;   // chapters from which on the arcs start folded (ADR 142)
const NONE = new Set();
const KIND_ONE = { arc: 'Arc', chapter: 'Chapter', character: 'Character', faction: 'Faction', place: 'Place', event: 'Event', thread: 'Thread', item: 'Item', lore: 'Lore' };
const LINK_WORDS = { involves: 'involves', at: 'takes place at', plants: 'plants', paysOff: 'pays off', causes: 'leads to', before: 'comes before', in: 'is in', mentions: 'mentions' };
/** The lines between characters and factions (ADR 083). */
const TIES = ['relation', 'member'];
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function Graph({ ctx }) {
  const { notify, setView, setOpenFile, novel } = ctx;
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [ties, setTies] = useState(false);   // only characters, factions and how they stand with each other
  const [chapter, setChapter] = useState(0);   // relationships as they are in this chapter; 0 is all of them
  const [arcs, setArcs] = useState(/** @type {{ on: boolean, open: Set<string> } | null} */ (null));   // folded chapters; null: by the length of the book
  const [sel, setSel] = useState(null);
  const [hover, setHover] = useState(null);
  const [view, setViewBox] = useState({ x: 0, y: 0, k: 1 });
  const [pos, setPos] = useState(() => new Map());   // id → { x, y }, a fresh map every frame
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [fresh, setFresh] = useState('');   // the name of a new faction
  const svg = useRef(null);
  const sim = useRef(null);
  const drag = useRef(null), pick = useRef(''), [free, setFree] = useLock(!!data);
  const touched = useRef(false);   // the author moved or zoomed: don't fit again by itself
  const sizeRef = useRef(size);
  useEffect(() => { sizeRef.current = size; }, [size]);

  const load = () => call('graph.state').then(setData).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [novel?.root]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [anew, setAnew] = useState(0);   // after an undo the form of a faction starts from what is saved
  useUndone(() => load().then(() => setAnew(n => n + 1)));
  useEffect(() => {
    const el = svg.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);

  useSpot('graph', { sel }, !!data, s => { if (data.nodes.some(n => n.id === s.sel)) setSel(s.sel); });
  // Ctrl+K: a name in the graph, or how somebody stands with the others in a chapter (ADR 145)
  useAsked('graph', !!data, a => {
    const want = a.name.toLowerCase(), n = data.nodes.find(x => x.kind !== 'chapter' && [x.title, ...x.aliases].some(t => t.toLowerCase() === want));
    if (!n) { notify(`${a.name} is not in the story graph yet.`, 'info'); return; }
    // nobody they are tied to: then the whole graph says more than an empty one
    const tied = !!a.chapter && linksAt(data.links, a.chapter).some(l => TIES.includes(l.kind) && (l.from === n.id || l.to === n.id));
    if (a.chapter && !tied) notify(`${n.title} has no relationships in chapter ${a.chapter}. This is everything the graph knows.`, 'info');
    touched.current = false;
    // without dates there is no chapter to choose, and no slider to undo it with
    setTies(tied); setChapter(tied && data.links.some(l => l.fromChapter || l.untilChapter) ? a.chapter : 0); setQuery('');
    setHidden(h => { const x = new Set(h); x.delete(n.kind); return x; });
    setSel(n.id);
  });

  // the shown kinds, each point with its number of connections
  const long = !!data && data.nodes.filter(n => n.kind === 'chapter').length > MANY;
  const folded = arcs?.on ?? long, open = arcs?.open || NONE;
  const g = useMemo(() => {
    if (!data) return null;
    const { nodes: all, links: lines, at } = fold(data.nodes, linksAt(data.links, chapter), folded ? data.arcs : [], open);
    const now = lines.filter(l => !ties || TIES.includes(l.kind));
    const tied = new Set(now.flatMap(l => [l.from, l.to]));
    const keep = all.filter(n => (ties ? n.kind === 'faction' || (n.kind === 'character' && tied.has(n.id)) : !hidden.has(n.kind === 'arc' ? 'chapter' : n.kind)));
    const ids = new Set(keep.map(n => n.id));
    const links = now.filter(l => ids.has(l.from) && ids.has(l.to));
    const degree = new Map();
    for (const l of links) { degree.set(l.from, (degree.get(l.from) || 0) + 1); degree.set(l.to, (degree.get(l.to) || 0) + 1); }
    return { nodes: keep.map(n => /** @type {import('../graphFold.js').Node & { degree: number }} */ ({ ...n, degree: degree.get(n.id) || 0 })), links, at };
  }, [data, hidden, ties, chapter, folded, open]);

  // The layout runs on its own copies (d3 moves them); React gets a snapshot of the positions each frame.
  useEffect(() => {
    if (!g) return undefined;
    const old = new Map((sim.current?.nodes() || []).map(n => [n.id, n]));   // points keep their place when kinds change
    // chapters come out of their arc where it stands, and an arc closes where its chapters were
    const from = n => old.get(n.id) || old.get(n.arc) || n.chapters?.map(c => old.get(c)).find(Boolean);
    const nodes = g.nodes.map((n, i) => { const p = from(n), off = p && !old.has(n.id) && n.arc ? 1 : 0; return { id: n.id, kind: n.kind, degree: n.degree, x: p && p.x + off * Math.cos(i) * 20, y: p && p.y + off * Math.sin(i) * 20 }; });
    const links = g.links.map(l => ({ source: l.from, target: l.to, kind: l.kind, weight: l.weight }));
    sim.current?.stop();
    const s = forceSimulation(nodes)
      .force('link', forceLink(links).id(n => n.id).distance(l => (l.kind === 'mentions' ? 70 : ties ? 110 : 50)).strength(l => (l.kind === 'mentions' ? Math.min(0.6, 0.1 + 0.05 * l.weight) : 0.5)))
      .force('charge', forceManyBody().strength(-160))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.04)).force('y', forceY(0).strength(0.04))
      .force('collide', forceCollide(n => radius(n) + 4));
    sim.current = s;
    const post = () => setPos(new Map(nodes.map(n => [n.id, { x: n.x, y: n.y }])));
    let ticks = 0;
    s.on('tick', () => { post(); if (++ticks === 120 && !touched.current) setViewBox(fit(nodes, sizeRef.current)); });
    s.on('end', () => { if (!touched.current) setViewBox(fit(nodes, sizeRef.current)); });
    // Drawn once it is laid out (ADR 125); points that already have a place still move to their new one in front of the author.
    let frame = 0;
    if (reduced() || !old.size) {
      s.stop();
      const still = reduced() ? !!s.tick(300) : settle(s, 100);
      frame = requestAnimationFrame(() => { post(); if (!touched.current) setViewBox(fit(nodes, sizeRef.current)); if (!still) s.restart(); });
    }
    return () => { cancelAnimationFrame(frame); s.stop(); };
  }, [g, ties]);

  const near = useMemo(() => {
    const focus = g && (hover || g.at(sel));
    if (!focus) return null;
    const set = new Set([focus]);
    for (const l of g.links) { if (l.from === focus) set.add(l.to); if (l.to === focus) set.add(l.from); }
    return set;
  }, [hover, sel, g]);
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q && data ? data.nodes.filter(n => [n.title, ...n.aliases].some(a => a.toLowerCase().includes(q))).map(n => n.id) : []), [q, data]);
  const hits = useMemo(() => new Set(g ? matches.map(g.at) : []), [matches, g]);
  // what is drawn changes only when the screen has moved by a step (ADR 142)
  const boxKey = area(view, size).join(' '), box = useMemo(() => boxKey.split(' ').map(Number), [boxKey]);
  const grab = useCallback((e, id) => {
    const node = sim.current?.nodes().find(x => x.id === id);
    if (!node) return;
    if (!free) { pick.current = id; return; }   // locked: goes on to `down`, so a drag that begins on a point moves the picture
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { node, moved: false };
    node.fx = node.x; node.fy = node.y; sim.current.alphaTarget(0.2).restart();
  }, [free]);
  const turn = useCallback((id, show) => setArcs(a => { const x = new Set(a?.open); if (show) x.add(id); else x.delete(id); return { on: true, open: x }; }), []);

  if (!data) return <div className="view graph-view"><h1>Story graph</h1><p className="muted" aria-busy="true">Reading your story…</p></div>;

  const toWorld = (cx, cy) => { const r = svg.current.getBoundingClientRect(); return { x: (cx - r.left - r.width / 2 - view.x) / view.k, y: (cy - r.top - r.height / 2 - view.y) / view.k }; };
  const onWheel = e => { touched.current = true; const k = Math.max(0.2, Math.min(4, view.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); setViewBox({ ...view, k }); };
  // held on a point the pointer is caught only once it moves: else a double-click would not reach the point
  const down = e => { const id = pick.current; pick.current = ''; if (!id) e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { pan: true, id, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false }; };
  const move = e => {
    const d = drag.current;
    if (!d || (d.id && !d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4)) return;
    if (d.id && !d.moved) e.currentTarget.setPointerCapture?.(e.pointerId);
    d.moved = true;
    touched.current = true;
    if (d.pan) setViewBox(v => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    else { const p = toWorld(e.clientX, e.clientY); d.node.fx = p.x; d.node.fy = p.y; }
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.node) { d.node.fx = null; d.node.fy = null; sim.current?.alphaTarget(0); if (!d.moved) setSel(d.node.id); }
    else if (d && !d.moved) setSel(d.id || null);
  };
  const center = id => { const p = pos.get(g.at(id)); if (p) setViewBox(v => ({ ...v, x: -p.x * v.k, y: -p.y * v.k })); setSel(id); };
  const toggle = kind => setHidden(h => { const x = new Set(h); if (x.has(kind)) x.delete(kind); else x.add(kind); return x; });
  const save = keep => call('graph.export', keep).then(r => { notify(`Saved ${r.notes} notes in the “${r.folder}” folder${r.removed ? `, removed ${r.removed} that are no longer in the story` : ''}.`, 'info'); load(); }).catch(e => notify(e.message, 'error'));
  const counts = Object.fromEntries(KINDS.map(([k]) => [k, data.nodes.filter(n => n.kind === k).length]));
  const s = sel && (data.nodes.find(n => n.id === sel) || g.nodes.find(n => n.id === sel));
  const foldable = fold(data.nodes, [], data.arcs, NONE).nodes.some(n => n.kind === 'arc'), openArc = s && g.nodes.find(n => n.id === s.id)?.arc;
  const dated = Math.max(0, ...data.links.map(l => Math.max(l.fromChapter || 0, l.untilChapter || 0))), last = dated ? Math.max(counts.chapter, dated) : 0;
  const faction = s?.kind === 'faction' && data.people.factions.find(f => f.name.toLowerCase() === s.title.toLowerCase());
  const addFaction = () => { const name = fresh.trim(); if (name) call('factions.add', name).then(() => call('graph.state')).then(d => { setData(d); setFresh(''); setSel(d.nodes.find(n => n.kind === 'faction' && n.title.toLowerCase() === name.toLowerCase())?.id || null); }).catch(e => notify(e.message, 'error')); };

  return (
    <div className="view graph-view">
      <div className="graph-head row wrap">
        <h1>Story graph</h1>
        <span className="small muted">{g.nodes.length} entries · {g.links.length} connections</span>
        <span className="grow" />
        <BoardLock free={free} setFree={setFree} what="Points" />
        <button onClick={() => { touched.current = false; setViewBox(fit([...pos.values()], size)); }} title="Show the whole map">Fit</button>
        <input type="search" className="graph-search" placeholder="Find a name…" aria-label="Find in the story graph" value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && matches[0]) center(matches[0]); }} />
      </div>
      <div className="graph-kinds row wrap" role="group" aria-label="Show in the graph">
        <button className={`chip graph-ties${ties ? ' on' : ''}`} aria-pressed={ties} title="Only characters and factions, and how they stand with each other" onClick={() => { touched.current = false; setTies(!ties); }}>Relationships only</button>
        {last > 0 && <label className="row small graph-when">Relationships in chapter <input type="range" min={0} max={last} value={chapter} aria-valuetext={chapter ? `chapter ${chapter}` : 'all chapters'} onChange={e => setChapter(Number(e.target.value))} /> <span className="graph-now">{chapter || 'all'}</span></label>}
        {!ties && foldable && <button className={`chip graph-ties${folded ? ' on' : ''}`} aria-pressed={folded} title="One point for all chapters of an arc. Double-click an arc to open it." onClick={() => { touched.current = false; setArcs({ on: !folded, open: NONE }); }}>Fold chapters into arcs</button>}
        {!ties && KINDS.filter(([k]) => counts[k]).map(([k, label]) => (
          <button key={k} className={`chip kind-${k}${hidden.has(k) ? '' : ' on'}`} aria-pressed={!hidden.has(k)} onClick={() => toggle(k)}><i aria-hidden="true" />{label} {counts[k]}</button>
        ))}
      </div>
      <div className="graph-body" data-tour="story-graph">
        {!data.nodes.some(n => n.kind !== 'chapter') ? <div className="graph-empty"><EmptyPage start="Add people in Cast" onStart={() => ctx.setView('cast')} onExample={() => ctx.openHelp('graph')}>The Story graph draws your people, places and events as points, with a line to every chapter they are in. It fills by itself as your story grows.</EmptyPage></div>
          : <svg ref={svg} className="graph-canvas" role="img" aria-label={`Story graph with ${g.nodes.length} entries. Use the list on the right to move through it with the keyboard.`}
            onWheel={onWheel} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
            <g transform={`translate(${size.w / 2 + view.x} ${size.h / 2 + view.y}) scale(${view.k})`}>
              <Drawing g={g} pos={pos} box={box} k={view.k} near={near} focus={hover || g.at(sel)} sel={g.at(sel)} hits={hits} onGrab={grab} onHover={setHover} onOpen={turn} />
            </g>
          </svg>}
        <aside className="graph-side" aria-label="Details">
          {data.people.problem && <p className="warn">Your factions can’t be read and were left alone. Is the file from a newer version of Inkwright?</p>}
          {s ? <>{s.kind === 'arc' && <button onClick={() => turn(s.id, true)}>Show its chapters</button>}{openArc && <button onClick={() => { setSel(openArc); turn(openArc, false); }}>Fold this arc again</button>}<Details n={s} data={data} onPick={center} onOpen={p => { setOpenFile(p); setView('write'); }} />{faction && <FactionForm key={`${faction.id} ${anew}`} faction={faction} people={data.people} notify={notify} onSaved={load} onRemoved={() => { setSel(null); load(); }} />}</>
            : <div>
              <p className="small muted">Click a point to see it here. Drag to move, scroll to zoom. Chapters are squares, arcs are big ones; the thicker a line, the more often a chapter mentions a name.</p>
              <form className="row" onSubmit={e => { e.preventDefault(); addFaction(); }}><input className="grow" aria-label="Name of a new faction" placeholder="A realm, guild or clan…" value={fresh} onChange={e => setFresh(e.target.value)} /><button className="small" disabled={!fresh.trim()}>Add a faction</button></form>
              <h3>All entries</h3>
              <ul className="graph-list">
                {(q ? data.nodes.filter(n => matches.includes(n.id)) : data.nodes).slice(0, 400).map(n => <li key={n.id}><button className="link" onClick={() => center(n.id)}><i className={`dot kind-${n.kind}`} aria-hidden="true" />{n.title} <span className="small muted">· {KIND_ONE[n.kind]}</span></button></li>)}
              </ul>
            </div>}
          <section className="graph-notes" data-tour="story-notes">
            <h3>Obsidian notes</h3>
            <p className="small muted">Saves this graph as linked Markdown notes in the <b>Story Notes</b> folder of your novel. Open the novel folder as a vault in Obsidian and its graph view shows your story. Your own text below a note’s end line is kept.</p>
            <div className="row wrap">
              <button onClick={() => save()}>Save as Obsidian notes</button>
              <button onClick={() => call('graph.obsidian').then(ok => { if (!ok) notify('Obsidian did not open. Install it from obsidian.md, then open the novel folder as a vault.'); })}>Open in Obsidian</button>
              <button className="link" onClick={() => call('graph.reveal')}>Show folder</button>
            </div>
            <label className="check"><input type="checkbox" checked={data.storyNotes} onChange={e => save(e.target.checked)} /> Keep the notes up to date (each time you open the novel)</label>
            {data.exported && <p className="small muted">Last saved {new Date(data.exported).toLocaleString()}.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}

/** The points and lines on screen. It is not drawn anew while the map only moves a little. */
const Drawing = memo(function Drawing(/** @type {any} */ { g, pos, box, k, near, focus, sel, hits, onGrab, onHover, onOpen }) {
  return <>
    {g.links.map((l, i) => {
      const a = pos.get(l.from), b = pos.get(l.to);
      if (!inside(box, a, b)) return null;
      const lit = near && (l.from === focus || l.to === focus);
      return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`edge ${l.kind}${TIES.includes(l.kind) ? ` ${mood(l.type)}` : ''}${lit ? ' lit' : near ? ' dim' : ''}`} strokeWidth={l.kind === 'mentions' ? Math.min(3, 0.6 + l.weight / 8) : TIES.includes(l.kind) ? 2 : 1.2} />;
    })}
    {g.nodes.map(n => { const p = pos.get(n.id), r = radius(n); return inside(box, p) && (
      <g key={n.id} transform={`translate(${p.x} ${p.y})`} className={`node kind-${n.kind}${n.id === sel ? ' sel' : ''}${near && !near.has(n.id) ? ' dim' : ''}${hits.has(n.id) ? ' hit' : ''}`}
        onPointerDown={e => onGrab(e, n.id)} onPointerEnter={() => onHover(n.id)} onPointerLeave={() => onHover(h => (h === n.id ? null : h))} onDoubleClick={n.kind === 'arc' ? () => onOpen(n.id, true) : undefined}>
        {n.kind === 'chapter' || n.kind === 'arc' ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx="3" /> : <circle r={r} />}
        {(k > 3 || n.kind === 'arc' || n.degree >= 6 || near?.has(n.id) || hits.has(n.id)) && <text y={r + 12 / k + 2} textAnchor="middle" style={{ fontSize: 12 / k }}>{n.title}</text>}
      </g>); })}
  </>;
});

/** Zoom and offset that show every point with a margin. @param {{ x?: number, y?: number }[]} pts @param {{ w: number, h: number }} size */
function fit(pts, size) {
  const xs = pts.map(p => p.x).filter(Number.isFinite), ys = pts.map(p => p.y).filter(Number.isFinite);
  if (!xs.length) return { x: 0, y: 0, k: 1 };
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.max(0.2, Math.min(4, (size.w - 120) / Math.max(1, x1 - x0), (size.h - 120) / Math.max(1, y1 - y0)));
  return { x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k, k };
}

/** @param {{ degree?: number, kind: string }} n */
function radius(n) { return (n.kind === 'arc' ? 11 : n.kind === 'chapter' ? 6 : 5) + Math.sqrt(n.degree || 0) * 2.2; }

function Details({ n, data, onPick, onOpen }) {
  const by = new Map(data.nodes.map(x => [x.id, x]));
  if (n.kind === 'arc') return (
    <div className="graph-details">
      <p className="small muted"><i className="dot kind-arc" aria-hidden="true" />Arc · {n.words.toLocaleString()} words</p>
      <h3>{n.title}</h3>
      <h4>Chapters ({n.chapters.length})</h4>
      <ul className="graph-list">{n.chapters.map(c => <li key={c}><button className="link" onClick={() => onPick(c)}>{by.get(c)?.title}</button></li>)}</ul>
    </div>);
  const links = data.links.filter(l => l.from === n.id || l.to === n.id).sort((a, b) => (b.weight || 1) - (a.weight || 1));
  return (
    <div className="graph-details">
      <p className="small muted"><i className={`dot kind-${n.kind}`} aria-hidden="true" />{KIND_ONE[n.kind]}{n.words ? ` · ${n.words.toLocaleString()} words` : ''}</p>
      <h3>{n.kind === 'chapter' ? n.title : <Door name={n.title} />}</h3>
      {n.image && <img src={n.image} alt={`Reference picture of ${n.title}`} className="graph-pic" />}
      {n.pictures?.map(p => <img key={p} src={p} alt={`Picture of ${n.title}`} className="graph-pic" />)}
      {n.aliases.length > 0 && <p className="small">Also called {n.aliases.join(', ')}</p>}
      {Object.entries(n.fields).map(([k, v]) => <p key={k} className="small"><b>{k[0].toUpperCase() + k.slice(1)}:</b> <Named>{String(v)}</Named></p>)}
      {n.summary && <p><Named>{n.summary}</Named></p>}
      {n.kind === 'chapter' && <button onClick={() => onOpen(n.file)}>Open chapter</button>}
      <h4>Connections ({links.length})</h4>
      <ul className="graph-list">
        {links.map((l, i) => {
          const other = by.get(l.from === n.id ? l.to : l.from);
          if (!other) return null;
          const out = l.from === n.id, word = LINK_WORDS[l.kind] || l.kind;
          if (TIES.includes(l.kind)) return <li key={i}><button className="link" onClick={() => onPick(other.id)}>{l.kind === 'member' && !out ? <><b>{other.title}</b>: {l.word === 'member of' ? 'member' : l.word}</> : <>{out ? l.word : l.back || l.word}{l.kind === 'member' && l.word === 'member of' ? ' ' : ': '}<b>{other.title}</b></>}{during(l) ? ` (${during(l)})` : ''}</button></li>;
          return <li key={i}><button className="link" onClick={() => onPick(other.id)}>
            {l.from === n.id ? <>{word} <b>{other.title}</b></> : <><b>{other.title}</b> {word} this</>}{l.kind === 'mentions' ? ` (${l.weight}×)` : ''}
          </button></li>;
        })}
      </ul>
    </div>
  );
}
