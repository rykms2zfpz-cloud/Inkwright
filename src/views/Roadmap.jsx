import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EmptyPage from '../components/EmptyPage.jsx';
import { CommaField } from '../components/CommaField.jsx';
import { asButton } from '../keyboard.js';
import Resizer, { usePanelWidth } from '../components/Resizer.jsx';
import { ReactFlow, Background, Controls, MiniMap, Handle, Panel, Position, useNodesState } from '@xyflow/react';
import { call } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';
import { useJobDone } from '../useJobDone.js';
import { onFlush } from '../flush.js';
import { useUndone } from '../undo.js';
import { forgetGone } from '../forget.js';
import { startCards } from '../roadmapStart.js';
import LongList from '../components/LongList.jsx';
import StoryOrder, { HappensField } from '../components/StoryOrder.jsx';
import { useSpot } from '../visits.js';
import { ChapterDoor, Door, Named } from '../components/Door.jsx';
import BoardLock, { useLock } from '../components/BoardLock.jsx';
import { useAsked } from '../askPage.js';
const StoryMemory = lazy(() => import('../components/StoryMemory.jsx'));
const StoryLanes = lazy(() => import('../components/StoryLanes.jsx'));
const PlotLines = lazy(() => import('../components/PlotLines.jsx'));
const WhoIsWhere = lazy(() => import('../components/WhoIsWhere.jsx'));

const COLORS = { event: '#c0603a', thread: '#7a5bb5', character: '#2f7d6d', place: '#5a7d2f', item: '#b08a2a', lore: '#4a6fa5' };
const LABEL = { event: 'Event', thread: 'Setup / mystery', character: 'Character', place: 'Place', item: 'Item', lore: 'Lore' };
const chName = p => (p ? p.split('/').pop().replace(/\.md$/i, '') : '');

function defaultLink(a, b) {
  const ent = k => ['character', 'place', 'item', 'lore'].includes(k);
  if (ent(a.kind) && b.kind === 'event') return a.kind === 'place' ? 'at' : a.kind === 'item' ? 'uses' : 'involves';
  if (a.kind === 'event' && b.kind === 'thread') return 'plants';
  if (a.kind === 'thread' && b.kind === 'event') return 'paysOff';
  return 'causes';
}

function StoryNode({ data }) {
  const n = data.node;
  return (
    <div className={`rm-node ${n.proposed ? 'proposed' : ''} ${data.issue ? 'has-issue' : ''}`} style={{ '--c': COLORS[n.kind] }}>
      <Handle type="target" position={Position.Left} />
      <div className="rm-head"><span>{LABEL[n.kind]}</span>{n.status && n.kind !== 'event' && <em>{n.status}</em>}</div>
      <div className="rm-title">{n.title}</div>
      {n.summary && <div className="rm-sum">{n.summary.length > 110 ? n.summary.slice(0, 110) + '…' : n.summary}</div>}
      {n.states?.length > 0 && <div className="rm-states">{n.states.slice(0, 3).map((s, i) => <div key={i}>{data.title(s.entity)}: {s.key} → {s.value}</div>)}</div>}
      {n.proposed && <div className="rm-prop">proposed{n.origin === 'planning' ? ' · from planning' : ''}</div>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
function ChapterLabel({ data }) { return <div className="rm-chapter">{data.label}</div>; }
const nodeTypes = { story: StoryNode, chapter: ChapterLabel };
/** A node the author adds by hand. */
const newNode = kind => ({ id: `${kind.slice(0, 2)}-${Math.random().toString(36).slice(2, 8)}`, kind, title: `New ${LABEL[kind].toLowerCase()}`, summary: '', created: new Date().toISOString(), status: kind === 'character' ? 'alive' : kind === 'thread' ? 'open' : undefined });

export default function Roadmap({ ctx }) {
  const panel = usePanelWidth('roadmap', !ctx.ultrawide);
  const { notify, job, novel } = ctx;
  const [st, setSt] = useState(null);
  const [memory, setMemory] = useState(false);
  const [sel, setSel] = useState(null);
  const [view, setView] = useState('graph');
  const [filter, setFilter] = useState('');
  const [happening, setHappening] = useState(false);   // the timeline by story time instead of by chapter
  const [lanes, setLanes] = useState('');   // one lane per faction or region
  const [rfNodes, setRfNodes, onNodesChangeRF] = useNodesState([]);
  const [free, setFree] = useLock(view === 'graph' && !!st);
  const saveTimer = useRef(null);
  const mapRef = useRef(null);

  const [gone, setGone] = useState(null);   // what is left over from deleted chapters (ADR 046)
  const load = useCallback(() => { call('roadmap.state').then(s => { setSt(s); mapRef.current = s.map; }).catch(e => notify(e.message, 'error')); call('forget.plan').then(setGone).catch(() => setGone(null)); }, [notify]);
  const paths = novel.chapters.map((/** @type {any} */ c) => c.path).join('\n');   // a renamed chapter too: its cards point to the new name now
  useEffect(() => { load(); }, [load, paths]);
  useJobDone(job, 'map', load, { where: novel.root });
  useUndone(load);
  useAsked('roadmap', !!st, a => { setView('graph'); if (a.node) setSel({ type: 'node', id: a.node }); });
  useSpot('roadmap', { view, sel, happening, lanes }, !!st, s => { setView(s.view); setSel(s.sel); setHappening(!!s.happening); setLanes(s.lanes || ''); });

  const store = useCallback(() => {
    clearTimeout(saveTimer.current); saveTimer.current = null;
    return call('roadmap.save', mapRef.current).then(s => setSt(() => ({ ...s, map: mapRef.current }))).catch(e => notify(e.message, 'error'));
  }, [notify]);
  const save = useCallback((map, delay = 600) => {
    mapRef.current = map;
    setSt(s => ({ ...s, map }));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(store, delay);
  }, [store]);
  useEffect(() => onFlush(() => (saveTimer.current ? store() : Promise.resolve())), [store]);

  const issuesByNode = useMemo(() => { const o = {}; for (const i of st?.issues || []) for (const n of i.nodes || []) o[n] = true; return o; }, [st]);

  useEffect(() => {
    if (!st) return;
    const titleOf = id => st.map.nodes.find(n => n.id === id)?.title || id;
    const f = filter.toLowerCase();
    const shown = st.map.nodes.filter(n => !f || n.title.toLowerCase().includes(f) || (n.summary || '').toLowerCase().includes(f));
    const minY = Math.min(0, ...st.map.nodes.map(n => n.y ?? 0)) - 70;
    const labels = st.chapters.map((c, i) => ({ id: `chapter-${i}`, type: 'chapter', position: { x: i * 300, y: minY }, data: { label: `${i + 1}. ${chName(c)}` }, draggable: false, selectable: false }));
    setRfNodes([...labels, ...shown.map(n => ({ id: n.id, type: 'story', position: { x: n.x ?? 0, y: n.y ?? 0 }, data: { node: n, issue: issuesByNode[n.id], title: titleOf }, selected: sel?.type === 'node' && sel.id === n.id }))]);
  }, [st, filter, sel, issuesByNode, setRfNodes]);

  // where the map opens; later changes don't move it
  const start = useMemo(() => startCards(st?.chapters.length || 0, st?.map.nodes || []), [st]);

  const edges = useMemo(() => (st?.map.links || []).map(l => ({ id: l.id, source: l.from, target: l.to, label: st.links[l.kind], animated: !!l.proposed, className: l.proposed ? 'proposed' : '', style: { strokeDasharray: l.proposed ? '6 4' : undefined }, selected: sel?.type === 'link' && sel.id === l.id })), [st, sel]);

  const onNodesChange = useCallback(changes => {
    // @xyflow v13 hands over a NodeChangeset (older versions: an array).
    const list = Array.isArray(changes) ? changes : changes.toArray();
    if (!Array.isArray(changes)) for (const c of changes.getByType('remove')) changes.remove(c);
    onNodesChangeRF(Array.isArray(changes) ? list.filter(c => c.type !== 'remove') : changes);
    const moved = list.filter(c => c.type === 'position' && c.position && !c.id.startsWith('chapter-'));
    if (moved.length && mapRef.current) {
      const map = { ...mapRef.current, nodes: mapRef.current.nodes.map(n => { const m = moved.find(c => c.id === n.id); return m ? { ...n, x: Math.round(m.position.x), y: Math.round(m.position.y) } : n; }) };
      save(map, 800);
    }
  }, [onNodesChangeRF, save]);

  const onConnect = useCallback(c => {
    const map = mapRef.current;
    const a = map.nodes.find(n => n.id === c.source), b = map.nodes.find(n => n.id === c.target);
    if (!a || !b || a.id === b.id) return;
    const l = { id: 'l-' + Math.random().toString(36).slice(2, 10), from: a.id, to: b.id, kind: defaultLink(a, b) };
    save({ ...map, links: [...map.links, l] });
    setSel({ type: 'link', id: l.id });
  }, [save]);

  if (!st) return <div className="page">Loading…</div>;
  const map = st.map;
  const node = sel?.type === 'node' ? map.nodes.find(n => n.id === sel.id) : null;
  const link = sel?.type === 'link' ? map.links.find(l => l.id === sel.id) : null;
  const proposedNodes = map.nodes.filter(n => n.proposed);
  const proposedLinks = map.links.filter(l => l.proposed);
  const title = id => map.nodes.find(n => n.id === id)?.title || id;
  const updateNode = patch => save({ ...map, nodes: map.nodes.map(n => (n.id === node.id ? { ...n, ...patch } : n)) });
  const updateLink = patch => save({ ...map, links: map.links.map(l => (l.id === link.id ? { ...l, ...patch } : l)) });
  const addNode = kind => {
    const n = newNode(kind);
    save({ ...map, nodes: [...map.nodes, n] }, 0);
    setSel({ type: 'node', id: n.id });
  };
  // what was just typed or dragged is stored first, or the answer would bring the map from before it back
  const ask = async (name, ...args) => {
    try { if (saveTimer.current) await store(); const s = await call(name, ...args); mapRef.current = s.map; setSt(s); } catch (e) { notify(e.message, 'error'); }
  };
  const settle = (accept, reject) => ask('roadmap.settle', accept, reject);
  const running = job?.status === 'running';

  return (
    <div className="roadmap">
      <div className="toolbar">
        <h1>Roadmap</h1>
        <div className="seg"><button className={view === 'graph' ? 'on' : ''} onClick={() => setView('graph')}>Graph</button><button className={view === 'timeline' ? 'on' : ''} data-tour="timeline-open" onClick={() => setView('timeline')}>Timeline</button><button className={view === 'plots' ? 'on' : ''} data-tour="plots-open" onClick={() => setView('plots')}>Plot lines</button><button className={view === 'who' ? 'on' : ''} data-tour="who-open" onClick={() => setView('who')}>Who is where</button></div>
        <input className="search" placeholder="Find…" value={filter} onChange={e => setFilter(e.target.value)} />
        <div className="dropdown"><button>Add ▾</button><div className="menu">{Object.keys(LABEL).map(k => <button key={k} onClick={() => addNode(k)}>{LABEL[k]}</button>)}</div></div>
        {view === 'graph' && <BoardLock free={free} setFree={setFree} />}
        <span className="grow" />
        {st.unmapped.length > 0 && <button disabled={running} onClick={() => call('roadmap.map', st.unmapped).catch(e => notify(e.message, 'error'))} title="The AI reads each chapter and proposes its events, people and setups">Map {st.unmapped.length} chapter{st.unmapped.length === 1 ? '' : 's'} with AI</button>}
      </div>
      {gone && (gone.roadmap > 0 || gone.untied > 0) && <p className="warn small roadmap-gone">{gone.roadmap + gone.untied} entr{gone.roadmap + gone.untied === 1 ? 'y' : 'ies'} here came from chapters that are no longer in the book. <button className="link" onClick={() => forgetGone(ctx, load)}>Forget the deleted chapters…</button></p>}
      <div className={`roadmap-body${panel.sized ? ' sized' : ''}`} style={panel.style}>
        {view === 'graph' ? (
          <div className="flow">
            <ReactFlow nodes={rfNodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onConnect={onConnect} nodesDraggable={free} nodesConnectable={free}
              onNodeClick={(_, n) => !n.id.startsWith('chapter-') && setSel({ type: 'node', id: n.id })} onEdgeClick={(_, e) => setSel({ type: 'link', id: e.id })} onPaneClick={() => setSel(null)}
              fitView fitViewOptions={{ nodes: start, minZoom: 0.6, maxZoom: 1 }} minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }} deleteKeyCode={null} onlyRenderVisibleElements={rfNodes.length > 200}>
              {!map.nodes.length && <Panel position="top-center"><EmptyPage start={st.unmapped.length ? `Map ${st.unmapped.length} chapter${st.unmapped.length === 1 ? '' : 's'} with AI` : 'Add an event'} disabled={running} onStart={() => (st.unmapped.length ? call('roadmap.map', st.unmapped).catch(e => notify(e.message, 'error')) : addNode('event'))} onExample={() => ctx.openHelp('roadmap')}>The Roadmap shows what happens in each chapter, and what leads to what. Nothing is added until you accept it.</EmptyPage></Panel>}
              <Background gap={24} />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable nodeColor={(/** @type {any} */ n) => COLORS[n.data?.node?.kind] || '#ccc'} />
            </ReactFlow>
          </div>
        ) : view === 'who' ? (
          <Suspense fallback={<div className="who-page" />}><WhoIsWhere ctx={ctx} tick={st} filter={filter} /></Suspense>
        ) : view === 'plots' ? (
          <Suspense fallback={<div className="plot-lines" />}><PlotLines ctx={ctx} tick={st.issues} filter={filter} selected={sel?.type === 'node' ? sel.id : undefined} onSelect={id => setSel({ type: 'node', id })} /></Suspense>
        ) : (
          <div className="timeline-page">
            <div className="row"><div className="seg" role="group" aria-label="Order of the timeline">{[[false, 'As told'], [true, 'As it happens']].map(([on, label]) => <button key={String(label)} className={happening === on ? 'on' : ''} aria-pressed={happening === on} onClick={() => setHappening(!!on)}>{label}</button>)}</div>
              <label className="lanes-by">One lane per <select value={lanes} onChange={e => setLanes(e.target.value)}><option value="">–</option><option value="faction">faction</option><option value="place">region</option></select></label></div>
            {lanes ? <Suspense fallback={<div className="lanes" />}><StoryLanes st={st} by={/** @type {'faction' | 'place'} */ (lanes)} happening={happening} filter={filter} notify={notify} selected={sel?.type === 'node' ? sel.id : undefined} onSelect={id => setSel({ type: 'node', id })} /></Suspense> : happening ? <StoryOrder st={st} filter={filter} selected={sel?.type === 'node' ? sel.id : undefined} onSelect={id => setSel({ type: 'node', id })} /> : (
          <div className="timeline">
            {[{ path: null, label: 'Not tied to a chapter' }, ...st.chapters.map((c, i) => ({ path: c, label: `${i + 1}. ${chName(c)}` }))].map(col => {
              const ns = map.nodes.filter(n => ((novel.chapters.some(c => c.path === n.chapter) && n.chapter) || null) === col.path && (n.kind === 'event' || n.kind === 'thread') && (!filter || n.title.toLowerCase().includes(filter.toLowerCase())));
              if (!ns.length && col.path === null) return null;
              return (
                <div key={col.path || 'none'} className="tl-chapter">
                  <h4>{col.label}</h4>
                  {ns.sort((a, b) => (a.order ?? 0.5) - (b.order ?? 0.5)).map(n => <div key={n.id} className={`tl-item ${n.proposed ? 'proposed' : ''}`} style={{ borderColor: COLORS[n.kind] }} {...asButton} onClick={() => setSel({ type: 'node', id: n.id })}><b>{n.title}</b>{n.summary && <p>{n.summary}</p>}</div>)}
                  {!ns.length && <p className="muted small">Nothing mapped.</p>}
                </div>
              );
            })}
          </div>
            )}
          </div>
        )}

        <aside className="inspector" data-region="inspector">
        <Resizer panel={panel} />
          {node ? (
            <div className="panel">
              <div className="row"><h3 style={{ color: COLORS[node.kind] }}>{LABEL[node.kind]}</h3><span className="grow" /><button className="icon" onClick={() => setSel(null)}>×</button></div>
              {node.proposed && <div className="row"><button className="primary" onClick={() => settle([node.id], [])}>Accept</button><button onClick={() => { settle([], [node.id]); setSel(null); }}>Reject</button></div>}
              {(['character', 'place', 'item'].includes(node.kind) || node.chapter) && <p className="small">{!['event', 'thread'].includes(node.kind) && <Door name={node.title}>Open {node.title}</Door>} <ChapterDoor path={node.chapter}>Open its chapter</ChapterDoor></p>}
              <label>Title<input value={node.title} onChange={e => updateNode({ title: e.target.value })} /></label>
              <label>Summary<textarea rows={4} value={node.summary || ''} onChange={e => updateNode({ summary: e.target.value })} /></label>
              <label>Kind<select value={node.kind} onChange={e => updateNode({ kind: e.target.value })}>{Object.keys(LABEL).map(k => <option key={k} value={k}>{LABEL[k]}</option>)}</select></label>
              <label>Chapter<select value={node.chapter || ''} onChange={e => updateNode({ chapter: e.target.value || null })}><option value="">None (shelf)</option>{st.chapters.map((c, i) => <option key={c} value={c}>{i + 1}. {chName(c)}</option>)}</select></label>
              {node.kind === 'event' && <HappensField node={node} st={st} notify={notify} onSaved={s => setSt(x => ({ ...x, happens: s.happens, order: s.order, issues: s.issues }))} />}
              {node.kind !== 'event' && <label>Status<input value={node.status || ''} onChange={e => updateNode({ status: e.target.value })} placeholder={node.kind === 'thread' ? 'open / paid / dropped' : 'alive / dead / missing…'} /></label>}
              <label>Also called (comma separated)<CommaField key={node.id} value={node.aliases || []} onChange={aliases => updateNode({ aliases })} /></label>
              {node.anchor?.quote && <blockquote className="small">{node.anchor.quote}</blockquote>}
              {node.comment && <p className="small muted">{node.comment}</p>}
              <h4>Wires</h4>
              {map.links.filter(l => l.from === node.id || l.to === node.id).map(l => <div key={l.id} className="small link-row" {...asButton} onClick={() => setSel({ type: 'link', id: l.id })}>{l.from === node.id ? `→ ${st.links[l.kind]} ${title(l.to)}` : `← ${title(l.from)} ${st.links[l.kind]}`}{l.proposed && ' (proposed)'}</div>)}
              <p className="muted small">{free ? 'Drag from the right dot of one node to another to wire them.' : 'To wire two nodes, press E to unlock the cards. Then drag from the right dot of one to the other.'}</p>
              <button className="danger" onClick={() => { save({ ...map, nodes: map.nodes.filter(n => n.id !== node.id), links: map.links.filter(l => l.from !== node.id && l.to !== node.id) }, 0); setSel(null); }}>Delete node</button>
            </div>
          ) : link ? (
            <div className="panel">
              <div className="row"><h3>Wire</h3><span className="grow" /><button className="icon" onClick={() => setSel(null)}>×</button></div>
              <p><Door name={title(link.from)} /> <b>{st.links[link.kind]}</b> <Door name={title(link.to)} /></p>
              {link.proposed && <div className="row"><button className="primary" onClick={() => settle([link.id], [])}>Accept</button><button onClick={() => { settle([], [link.id]); setSel(null); }}>Reject</button></div>}
              <label>Kind<select value={link.kind} onChange={e => updateLink({ kind: e.target.value })}>{Object.entries(st.links).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Note<input value={link.note || ''} onChange={e => updateLink({ note: e.target.value })} /></label>
              <button className="danger" onClick={() => { save({ ...map, links: map.links.filter(l => l.id !== link.id) }, 0); setSel(null); }}>Delete wire</button>
            </div>
          ) : (
            <div className="panel">
              {(proposedNodes.length > 0 || proposedLinks.length > 0) && <>
                <h3>Proposals ({proposedNodes.length + proposedLinks.length})</h3>
                <p className="muted small">From the planning session and the continuity pass. Accept what’s true; reject the rest.</p>
                <div className="row"><button className="primary" onClick={() => settle([...proposedNodes.map(n => n.id), ...proposedLinks.map(l => l.id)], [])}>Accept all</button></div>
                <div className="prop-list">
                  {proposedNodes.slice(0, 60).map(n => <div key={n.id} className="prop" {...asButton} onClick={() => setSel({ type: 'node', id: n.id })}><span className="dot" style={{ background: COLORS[n.kind] }} /><span className="grow">{n.title}<small className="muted"> {chName(n.chapter)}</small></span><button className="link" onClick={e => { e.stopPropagation(); settle([n.id], []); }}>✓</button><button className="link" onClick={e => { e.stopPropagation(); settle([], [n.id]); }}>✕</button></div>)}
                  {proposedLinks.slice(0, 40).map(l => <div key={l.id} className="prop" {...asButton} onClick={() => setSel({ type: 'link', id: l.id })}><span className="grow small">{title(l.from)} <i>{st.links[l.kind]}</i> {title(l.to)}</span><button className="link" onClick={e => { e.stopPropagation(); settle([l.id], []); }}>✓</button><button className="link" onClick={e => { e.stopPropagation(); settle([], [l.id]); }}>✕</button></div>)}
                </div>
              </>}
              <h3>Continuity ({st.issues.length})</h3>
              {!st.issues.length && <p className="muted small">No continuity problems found in the accepted roadmap.</p>}
              <LongList items={st.issues} first={30}>{i => (
                <div key={i.id} className={`issue sev${i.severity}`}>
                  <Named>{i.text}</Named>
                  <div className="row small">{i.nodes?.[0] && <button className="link" onClick={() => setSel({ type: 'node', id: i.nodes[0] })}>Show</button>}<button className="link" onClick={e => { e.stopPropagation(); ask('roadmap.ignore', i.id); }}>Ignore</button><button className="link" onClick={e => { e.stopPropagation(); ask('roadmap.ignore', i.id, st.chapters.length + 5); }}>Snooze 5 chapters</button></div>
                </div>
              )}</LongList>
              <h3>Chapter plan</h3>
              <p className="muted small">The chapter cards “Write chapter” follows, one per chapter.</p>
              <button data-tour="outline-open" onClick={() => ctx.setView('outline')}>Story outline…</button>
              {!CLAUDE_ONLY && <><h3>Story so far</h3>
              <p className="muted small">Arc and book summaries the director reads instead of every chapter.</p>
              <button data-tour="memory-open" onClick={() => setMemory(true)}>Story so far…</button>
              {memory && <Suspense fallback={null}><StoryMemory ctx={ctx} onClose={() => setMemory(false)} /></Suspense>}</>}
              {(map.cards || []).length > 0 && <><h3>Chapter cards</h3>{map.cards.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(c => <div key={c.id} className="small card-item"><b>{c.title}</b> {c.synopsis}</div>)}</>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
