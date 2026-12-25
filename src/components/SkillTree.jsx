import { createContext, Fragment, useContext, useEffect, useMemo, useState } from 'react';
import { ReactFlow, Background, Controls, Handle, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { call } from '../api.js';
import { outlook } from '../skillRules.js';
import { treeLayout } from '../skillTree.js';

const Pick = createContext(/** @type {any} */ (null));

/** @param {{ id: string, data: any }} props */
function SkillNode({ id, data: { name } }) {
  const { status, sel, setSel, setOver, leads, labels } = useContext(Pick);
  const st = status.get(id);
  return (
    <div className={`skill-node${st ? ` s-${st}` : ''}${sel === id ? ' sel' : ''}${leads.has(id) ? ' leads' : ''}`} onMouseEnter={() => setOver(id)} onMouseLeave={() => setOver('')}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <button className="nodrag nopan" aria-pressed={sel === id} aria-describedby="skill-outlook" onFocus={() => setOver(id)} onBlur={() => setOver('')} onClick={() => setSel(sel === id ? '' : id)}>{name}{st && <span className="small"> · {labels[st]}</span>}</button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
const nodeTypes = { skill: SkillNode };

/** Several things in one line. @param {any[]} list */
const row = (list, between = ', ') => list.map((x, i) => <Fragment key={i}>{i > 0 && between}{x}</Fragment>);

/**
 * What a skill would mean for this character (ADR 135): in time or too early, what it costs and what it opens.
 * @param {{ k: any, see: NonNullable<ReturnType<typeof outlook>>, held: string, name: (id: string) => any, sheet: any }} props
 */
function Outlook({ k, see, held, name, sheet }) {
  return <>
    {!held && (see.missing.length ? <span className="small"><b className="warn">Too early for {sheet.name}.</b> {see.missing.join(' ')}</span>
      : <span className="small"><b className="ok">{sheet.name} could learn it now.</b></span>)}
    {!held && see.unsure.length > 0 && <span className="small muted">Not checked: {see.unsure.join(' ')}</span>}
    {(k.cost?.amount || k.cost?.resource) && <span className="small">Costs: {[k.cost.amount, k.cost.resource].filter(Boolean).join(' ')}</span>}
    {see.opens.length > 0 && <span className="small">Opens the way to: {row(see.opens.map(name))}</span>}
    {see.towards.length > 0 && <span className="small">Also a step towards: {row(see.towards.map(t => <>{name(t.id)} (still needs {row(t.needs.map(name), ' and ')})</>))}</span>}
  </>;
}

/**
 * The skill trees: which skill leads to which, and which of them this character has.
 * @param {{ sheet: any, chapters: number, traits: { id: string, name: string }[], lib: any, mine: any[], labels: Record<string, string>, rank: (k: any) => string, onAdd: (id: string, status: string) => void }} props
 */
export default function SkillTree({ sheet, chapters, traits, lib, mine, labels, rank, onAdd }) {
  const status = useMemo(() => new Map(mine.map(s => [s.skill, s.status])), [mine]);
  const [every, setEvery] = useState(!mine.length);
  const [sel, setSel] = useState('');
  const have = useMemo(() => new Set(mine.map(s => s.skill)), [mine]);
  const g = useMemo(() => treeLayout(lib.skills, lib.ranks, have, every), [lib, have, every]);
  const byId = useMemo(() => new Map(lib.skills.map((/** @type {any} */ k) => [k.id, k])), [lib]);
  const nodes = useMemo(() => g.nodes.map(n => ({ id: n.id, type: 'skill', position: { x: n.x, y: n.y }, data: { name: byId.get(n.id)?.name } })), [g, byId]);
  const edges = useMemo(() => g.links.map(l => ({ id: `${l.from} ${l.to}`, source: l.from, target: l.to, className: `power-edge e-${l.kind === 'becomes' ? 'combine' : 'climb'}` })), [g]);
  const [over, setOver] = useState('');   // the skill under the mouse, or reached with Tab
  const [stats, setStats] = useState(/** @type {Record<string, number> | undefined} */ (undefined));
  useEffect(() => { let on = true; call('cast.preview', sheet, null).then(r => { if (on) setStats(r.stats); }).catch(() => { if (on) setStats(undefined); }); return () => { on = false; }; }, [sheet]);
  const look = (/** @type {string} */ id) => outlook(sheet, lib, id, { stats, chapters, traitName: t => traits.find(x => x.id === t)?.name || t });
  const see = useMemo(() => look(over || sel), [over, sel, sheet, lib, stats, chapters]);   // eslint-disable-line react-hooks/exhaustive-deps
  const leads = useMemo(() => new Set(see ? [...see.opens, ...see.towards.map(t => t.id), ...see.becomes] : []), [see]);
  const ctx = useMemo(() => ({ status, sel, setSel, setOver, leads, labels }), [status, sel, leads, labels]);
  const k = byId.get(sel), h = byId.get(over);
  const name = (/** @type {string} */ id) => byId.get(id)?.name || id;
  // a skill named on the open card is a door to its own card (ADR 152); one that is not in the picture stays text
  const drawn = new Set(nodes.map(n => n.id)), door = (/** @type {string} */ id) => (drawn.has(id) ? <button type="button" className="door" title={`Show ${name(id)} in the tree`} onClick={() => setSel(id)}>{name(id)}</button> : name(id));
  return (
    <div className="powers-graph">
      <p className="muted small">From the weakest rank on the left to the strongest. <span className="key" /> can turn into <span className="key needs" /> is needed first. Rest the mouse on a skill to see what it would change, click it to keep it open.</p>
      <label className="check"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} /> Show every tree, not only this character&apos;s</label>
      {!nodes.length ? <p className="muted">No trees to show yet.</p> : <div className="powers-flow skill-flow">
        <Pick.Provider value={ctx}>
          <ReactFlow key={String(every)} nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
            fitView fitViewOptions={{ minZoom: 0.7, maxZoom: 1 }} minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }} deleteKeyCode={null} aria-label="Skill trees">
            <Background gap={24} /><Controls showInteractive={false} />
          </ReactFlow>
        </Pick.Provider>
        <div className="skill-card" id="skill-outlook" role="tooltip" hidden={!h || over === sel}>{h && see && <>
          <b>{h.name}</b><span className="muted small">{h.type} · {rank(h)}{status.has(h.id) ? ` · ${labels[/** @type {string} */ (status.get(h.id))]}` : ''}</span>
          {h.effect && <span className="small">{h.effect}</span>}
          <Outlook k={h} see={see} held={status.get(h.id) || ''} name={name} sheet={sheet} /></>}</div>
      </div>}
      {k && <section className="skill-row" aria-label={k.name}>
        <div className="row"><b>{k.name}</b><span className="muted small grow">{k.type} · {rank(k)}</span>
          {status.has(k.id) ? <span className="tag">{labels[/** @type {string} */ (status.get(k.id))]}</span>
            : <><button className="small" onClick={() => onAdd(k.id, 'planned')}>Plan it</button><button className="small" onClick={() => onAdd(k.id, 'known')}>Knows it</button></>}</div>
        {k.effect && <span className="small">{k.effect}</span>}
        {k.limits.length > 0 && <span className="small">Limits: {k.limits.join('; ')}</span>}
        {(() => { const s = look(k.id); return s && <Outlook k={k} see={s} held={status.get(k.id) || ''} name={door} sheet={sheet} />; })()}
        {k.prerequisites.skills.length > 0 && <span className="small">Needs first: {row(k.prerequisites.skills.map(door))}</span>}
        {k.evolvesInto.length > 0 && <span className="small">Can turn into: {row(k.evolvesInto.map(door))}</span>}
      </section>}
    </div>
  );
}
