import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * "Import cast" (ADR 073): characters the codex, the plan, the Story Bible or the roadmap know and that have no sheet.
 * The author ticks who gets a draft sheet and can correct the race. Nothing else in the novel changes.
 * @param {{ lib: any, notify: (m: string, kind?: string) => void, onDone: () => void, onClose: () => void }} props
 */
export default function CastImport({ lib, notify, onDone, onClose }) {
  const [rows, setRows] = useState(/** @type {any[] | null} */ (null));
  const [on, setOn] = useState(/** @type {Record<string, boolean>} */ ({}));
  const [race, setRace] = useState(/** @type {Record<string, string>} */ ({}));   // '' or missing: as found
  const [busy, setBusy] = useState(false);
  useEffect(() => { call('cast.known').then(setRows).catch(e => { notify(e.message, 'error'); setRows([]); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const name = (/** @type {string} */ id) => lib.races.find((/** @type {any} */ r) => r.id === id)?.name || id;
  const isOn = (/** @type {any} */ r) => on[r.name] ?? r.suggested;
  const picks = (rows || []).filter(isOn);
  const make = () => {
    setBusy(true);
    call('cast.import', picks.map(r => ({ name: r.name, ...(race[r.name] ? { race: race[r.name] } : {}) })))
      .then(n => { notify(`${n === 1 ? 'One draft sheet' : `${n} draft sheets`} made. Open each one, check it and save it.`, 'info'); onDone(); })
      .catch(e => { notify(e.message, 'error'); setBusy(false); });
  };
  return (
    <section className="panel cast-import" aria-label="Import cast">
      <header className="row"><b className="grow">Import cast</b><button className="icon small" aria-label="Close" onClick={onClose}>×</button></header>
      {!rows ? <p className="muted">Looking for your characters…</p>
        : !rows.length ? <p className="muted">Every character Inkwright knows has a sheet. New ones are found in the codex, the plan, the Story Bible (under a “Characters” heading) and the roadmap.</p> : <>
          <p className="small">These characters have no sheet yet. The ticked ones get a draft for you to check. Your codex and Story Bible are not changed.</p>
          {rows.map(r => (
            <div key={r.name} className="setup-change cast-import-row">
              <input type="checkbox" id={`import-${r.name}`} checked={isOn(r)} onChange={e => setOn({ ...on, [r.name]: e.target.checked })} />
              <span className="grow">
                <label htmlFor={`import-${r.name}`}><b>{r.name}</b>{r.role ? `, ${r.role}` : ''}</label>
                <span className="muted">{r.from.join(', ')} · {r.age != null ? `age ${r.age}` : r.ageText ? `age “${r.ageText}”, not a number` : 'no age'}{r.look ? '' : ' · no look'}</span>
                {r.look && <span>{r.look.length > 180 ? `${r.look.slice(0, 180)}…` : r.look}</span>}
              </span>
              <label>Race
                <select aria-label={`Race of ${r.name}`} value={race[r.name] || ''} onChange={e => setRace({ ...race, [r.name]: e.target.value })}>
                  <option value="">{r.ancestry.map((/** @type {any} */ a) => name(a.race)).join(' / ')} ({r.raceWord ? `from “${r.raceWord}”` : 'none named'})</option>
                  {lib.races.map((/** @type {any} */ x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
            </div>
          ))}
          <button className="primary" disabled={!picks.length || busy} onClick={make}>Make {picks.length === 1 ? 'one draft sheet' : `${picks.length} draft sheets`}</button>
        </>}
    </section>
  );
}
