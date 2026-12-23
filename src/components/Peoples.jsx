import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { stateColour } from '../regionMap.js';

/**
 * Who lives at a place: the peoples the author picks, and the states or realms that come of it (M16 item 23, ADR 082).
 * @param {{ node: any, stamp: number, change: (p: any) => void, notify: any, onMap: () => void }} props
 */
export default function Peoples({ node, stamp, change, notify, onMap }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  const [sel, setSel] = useState(-1);
  const [mine, setMine] = useState(/** @type {number[]} */ ([]));   // added to the story just now
  useEffect(() => { let here = true; call('world.people', node.id).then(x => { if (here) setR(x); }).catch(e => notify(e.message, 'error')); return () => { here = false; }; }, [node.id, stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <p className="muted">Working out who lives here…</p>;
  if (r.why) return <p className="muted">{r.why}</p>;
  const own = (/** @type {string} */ path) => node.edits.find((/** @type {any} */ e) => e.path === path)?.value;
  /** @param {Record<string, any>} set null takes the author's value out @param {boolean} [fresh] the states are others now, so names given to the old ones go */
  const edit = (set, fresh = false) => change({ edits: [...node.edits.filter((/** @type {any} */ e) => !(e.path in set) && !(fresh && /^(state|relation)\./.test(e.path))), ...Object.entries(set).filter(([, v]) => v !== null).map(([path, value]) => ({ path, value }))] });
  const named = node.edits.some((/** @type {any} */ e) => /^(state|relation)\./.test(e.path)), sure = () => !named || window.confirm('This makes new states. The names, forms and relations you changed here are lost. Go on?');
  const chosen = /** @type {string[]} */ (own('races') || []), pick = (/** @type {string[]} */ races) => { if (sure()) { edit({ races: races.length ? races : null }, true); setSel(-1); } };
  const states = r.people?.states || r.realms?.realms, planet = node.scale === 'body', word = planet ? 'states' : 'realms', kind = (/** @type {string} */ id) => r.polities.find((/** @type {any} */ p) => p.id === id);
  const s = states?.[sel], towns = r.people?.towns.filter((/** @type {any} */ t) => t.state === sel + 1) || [];
  const near = (r.people?.relations || []).filter((/** @type {any} */ x) => x.a === sel || x.b === sel);
  return (
    <div className="peoples">
      <p className="muted small">{planet ? 'Pick the peoples of this world. They spread from the land they like best, found states and build towns.' : 'Pick who lives among these stars. Leave it empty if nobody travels between worlds.'}</p>
      <div className="row wrap" role="group" aria-label="Peoples here">
        {chosen.map(id => <button key={id} className="chip" aria-label={`Take out ${r.races.find((/** @type {any} */ x) => x.id === id)?.name || id}`} onClick={() => pick(chosen.filter(x => x !== id))}>{r.races.find((/** @type {any} */ x) => x.id === id)?.name || id} ×</button>)}
        <select aria-label="Add a people" value="" onChange={e => { if (e.target.value) pick([...chosen, e.target.value]); }}><option value="">Add a people…</option>{r.races.filter((/** @type {any} */ x) => !chosen.includes(x.id)).map((/** @type {any} */ x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {!chosen.length && <button className="primary small" onClick={() => pick(r.suggested)}>Start with {r.suggested.map((/** @type {string} */ id) => r.races.find((/** @type {any} */ x) => x.id === id).name.toLowerCase()).join(', ')}</button>}
      </div>
      {states && <>
        <div className="row wrap">
          {planet && <label className="row small">How many states<input type="number" min={1} max={40} key={states.length} defaultValue={states.length} onBlur={e => { const n = Math.min(40, Math.max(1, Math.round(Number(e.target.value)) || states.length)); if (n !== states.length && sure()) { edit({ states: n }, true); setSel(-1); } else e.target.value = String(states.length); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>}
          <button className="small" title="The same peoples with other homelands, borders and names" onClick={() => { if (sure()) { edit({ history: Math.floor(Math.random() * 0x7fffffff) }, true); setSel(-1); } }}>Another history</button>
          <span className="grow" /><button className="link small" onClick={onMap}>{planet ? 'See them on the map: Show → States' : 'See them in the picture'}</button>
        </div>
        <h3>{planet ? `States (${states.length})` : `Realms (${states.length})`}</h3>
        {!states.length && <p className="muted">Nobody found a place to live here. Try other peoples, or another history.</p>}
        <ul className="orbits">{states.map((/** @type {any} */ x, /** @type {number} */ i) => <li key={i} className={i === sel ? 'on' : ''}><button className="link" aria-pressed={i === sel} onClick={() => setSel(i === sel ? -1 : i)}><span className="dot" style={{ background: stateColour(i) }} aria-hidden="true" />{x.name}</button> <span className="muted small">{r.chosen[x.race - 1]?.name}</span></li>)}</ul>
        {s && <section className="card inset cast-form" aria-label={s.name}>
          <div className="row wrap"><label className="grow">Name<input value={own(`state.${sel}.name`) ?? s.name} onChange={e => edit({ [`state.${sel}.name`]: e.target.value })} onBlur={e => { if (!e.target.value.trim()) edit({ [`state.${sel}.name`]: null }); }} /></label>
            <label>Kind<select value={s.type} onChange={e => edit({ [`state.${sel}.type`]: e.target.value })}>{!kind(s.type) && <option value={s.type}>{s.type}</option>}{r.polities.map((/** @type {any} */ p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
          <p className="small">{kind(s.type)?.description} {kind(s.type) ? `Titles: ${kind(s.type).titles.join(', ')}. What strains it: ${kind(s.type).tensions.join(', ')}.` : ''}</p>
          {planet && <p className="small">Mostly {r.chosen[s.race - 1].name.toLowerCase()}, about {s.population.toLocaleString('en')} people. Towns: {towns.slice(0, 6).map((/** @type {any} */ t) => `${t.name}${t.capital ? ' (capital)' : ''}`).join(', ')}{towns.length > 6 ? ` and ${towns.length - 6} more` : ''}.{towns[0]?.orgs.length > 0 && ` In the capital: ${towns[0].orgs.map((/** @type {string} */ o) => r.organizations[o]).join(', ')}.`}</p>}
          <p className="small">{[...(r.inStory || []), ...mine].includes(sel) ? <span className="muted">In your story. Change it on the Story graph page.</span> : <button className="small" onClick={() => call('factions.adopt', node.id, sel).then(() => { setMine(m => [...m, sel]); notify(`${s.name} is in your story now. Find it on the Story graph page.`); }).catch(e => notify(e.message, 'error'))}>Add to the story</button>}</p>
          {near.length > 0 && <div><b className="small">To its neighbours, {s.name} is</b><ul className="relations">{near.map((/** @type {any} */ x) => {
            const other = x.a === sel ? x.b : x.a, turn = (/** @type {string} */ t) => (x.a === sel ? t : ({ vassal: 'overlord', overlord: 'vassal' })[t] || t);
            return <li key={other}><label className="row small"><span className="grow">{states[other].name}</span><select aria-label={`${s.name} and ${states[other].name}`} value={turn(x.type)} onChange={e => edit({ [`relation.${x.a}.${x.b}`]: turn(e.target.value) })}>{r.relations.map((/** @type {any} */ k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label></li>; })}</ul></div>}
        </section>}
      </>}
      {!states && chosen.length === 0 && <p className="muted small">Nobody lives here yet, so the {word} are empty.</p>}
    </div>
  );
}
