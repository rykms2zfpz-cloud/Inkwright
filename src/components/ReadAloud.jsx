import { useEffect, useRef, useState } from 'react';
import { call, on } from '../api.js';
import { MAC } from '../edition.js';
import { localVoices, nextAt, pickVoice, pieces, spokenAs } from '../readAloud.js';
import { KOKORO, prepare, speak } from '../speakers.js';
import SpokenNames from './SpokenNames.jsx';

/** The voices of Kokoro as the list shows them; none until it can speak. @param {any} k @returns {any[]} */
const natural = k => (k?.ready ? k.voices.map((/** @type {any} */ v) => ({ name: KOKORO + v.id, label: v.label, kokoro: v.id })) : []);

/**
 * Reads the open chapter with a voice of this PC and marks the sentence it is at (ADR 139). The text is not changed.
 * Besides the voices of Windows there is Kokoro, a more natural one the author can download (ADR 147).
 * @param {{ editor: { current: any }, settings: any, saveSettings: (p: any) => Promise<any>, notify: (m: string, k?: string) => void, onClose: () => void }} props
 */
export default function ReadAloud({ editor, settings, saveSettings, notify, onClose }) {
  const [voices, setVoices] = useState(/** @type {any[] | null} */ (null));
  const [playing, setPlaying] = useState(false);
  const [name, setName] = useState(settings.readVoice || ''), [speed, setSpeed] = useState(settings.readSpeed || 1);
  const run = useRef(0);   // goes up whenever something else is to be read: what an older sentence reports no longer counts
  const closed = useRef(false);   // an answer from the main process can come after the bar is gone: it must not start to read
  const how = useRef({ voice: /** @type {any} */ (null), speed });

  const halt = useRef(/** @type {null | (() => void)} */ (null)), [waiting, setWaiting] = useState(false);
  const [kokoro, setKokoro] = useState(/** @type {any} */ (null)), [offer, setOffer] = useState(false), [getting, setGetting] = useState(/** @type {any} */ (null));

  const said = useRef(spokenAs([])), [names, setNames] = useState(/** @type {{ list: any[], names: string[] } | null} */ (null)), [spelling, setSpelling] = useState(false);
  const keep = (/** @type {any} */ n) => { said.current = spokenAs(n.list); setNames(n); };

  const quiet = () => { halt.current?.(); halt.current = null; window.speechSynthesis.cancel(); };
  const stop = () => { run.current++; quiet(); setPlaying(false); };
  /** Reads the sentence at this place in the text, then the next. The text is cut anew each time, so writing meanwhile is fine. @param {number} offset */
  const say = offset => {
    const ed = editor.current, mine = ++run.current;
    quiet();
    if (!ed) return;
    const list = pieces(ed.text()), p = list[nextAt(list, offset)];
    if (!p) { ed.mark(0, 0); setPlaying(false); return; }
    ed.mark(p.index, p.length);
    setPlaying(true);
    halt.current = speak(said.current(p.say), { ...how.current, onWait: setWaiting,
      onEnd: () => { if (mine === run.current) say(editor.current?.marked()?.end ?? p.index + p.length); },
      onError: why => { if (mine === run.current) { stop(); notify(`The voice stopped (${why}). Try another one.`, 'error'); } } });
    const at = nextAt(list, offset);
    prepare(list.slice(at + 1, at + 4).map(x => said.current(x.say)), how.current.voice);
  };
  const here = () => editor.current?.marked()?.start ?? editor.current?.cursor() ?? 0;
  const step = (/** @type {number} */ by) => { const list = pieces(editor.current?.text() || ''), p = list[Math.max(0, nextAt(list, here()) + by)]; if (p) say(p.index); };
  const fromCursor = () => { const at = editor.current?.cursor() ?? 0; say(nextAt(pieces(editor.current?.text() || ''), at) < 0 ? 0 : at); };

  useEffect(() => {
    const synth = window.speechSynthesis, ed = editor.current, count = run;
    closed.current = false;
    let begun = false, more = /** @type {any[] | null} */ (null);
    const load = () => {
      const own = localVoices(synth.getVoices());
      if (closed.current || !more || begun || (!own.length && !more.length)) return;   // the chosen voice may be a Kokoro one: first know whether it is there
      const list = [...own, ...more];
      begun = true; setVoices(list); how.current.voice = pickVoice(list, settings.readVoice); fromCursor();
    };
    const known = (/** @type {any} */ k) => { if (closed.current) return; setKokoro(k); more = natural(k); load(); };
    synth.addEventListener('voiceschanged', load); call('spoken.list').then(keep, () => {}).then(() => call('voice.state')).then(known, () => known(null));   // the names first: the first sentence may hold one
    const none = setTimeout(() => { if (!begun) setVoices([]); }, 4000);   // Windows can take a moment to name them
    return () => { closed.current = true; synth.removeEventListener('voiceschanged', load); clearTimeout(none); count.current++; halt.current?.(); synth.cancel(); ed?.mark(0, 0); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (/** @type {any} */ v) => { setName(v.name); how.current.voice = v; saveSettings({ readVoice: v.name }); if (playing) say(here()); };
  // the download runs as a task; when it is done, the new voice reads on from here
  useEffect(() => on('job', async (/** @type {any} */ j) => {
    if (j.id !== getting?.id) return;
    setGetting(j);
    if (j.status !== 'done' || getting.status === 'done') return;
    const k = await call('voice.state').catch(() => null), mine = natural(k);
    if (closed.current) return;
    setKokoro(k); setOffer(false);
    if (mine.length) { setVoices(v => [...(v || []).filter(x => !x.kokoro), ...mine]); choose(mine[0]); }
  }), [getting]);   // eslint-disable-line react-hooks/exhaustive-deps
  const get = () => call('voice.get').then(setGetting).catch((/** @type {any} */ e) => notify(e.message, 'error'));
  const loading = getting?.status === 'running';

  return (
    <div className="read-aloud row wrap" role="group" aria-label="Read aloud">
      {voices === null ? <span className="muted small" role="status">Looking for the voices of this PC…</span>
        : !voices.length ? <span className="small" role="status">{MAC ? 'This Mac has no voice yet. Add one in System Settings › Accessibility › Read & Speak › System Voice.' : 'This PC has no voice yet. Windows adds one under Settings › Time & language › Speech › Manage voices.'}</span> : <>
          <button className="icon" title="The sentence before" aria-label="The sentence before" onClick={() => step(-1)}>⏮</button>
          <button className="primary small" onClick={() => (playing ? stop() : say(here()))}>{playing ? 'Pause' : 'Read on'}</button>
          <button className="icon" title="The next sentence" aria-label="The next sentence" onClick={() => step(1)}>⏭</button>
          <button className="small" title="Starts at the sentence with the cursor" onClick={fromCursor}>From the cursor</button>
          <label className="row small">Voice<select value={pickVoice(voices, name)?.name} onChange={e => choose(pickVoice(voices, e.target.value))}>
            {voices.filter(v => !v.kokoro).map(v => <option key={v.name} value={v.name}>{v.name.replace(/^Microsoft /, '')}</option>)}
            {voices.some(v => v.kokoro) && <optgroup label="Kokoro (more natural)">{voices.filter(v => v.kokoro).map(v => <option key={v.name} value={v.name}>{v.label}</option>)}</optgroup>}
          </select></label>
          <label className="row small">Speed<select value={speed} onChange={e => { const n = Number(e.target.value); setSpeed(n); how.current.speed = n; saveSettings({ readSpeed: n }); if (playing) say(here()); }}>{[0.75, 1, 1.25, 1.5, 1.75, 2].map(n => <option key={n} value={n}>{n}×</option>)}</select></label>
        </>}
      {names && !!voices?.length && <button className="small" aria-expanded={spelling} onClick={() => { stop(); setSpelling(!spelling); }}>Say names right…</button>}
      {waiting && <span className="muted small" role="status"><i className="spinner" /> The voice is getting ready. The first time takes about half a minute.</span>}
      {kokoro && !kokoro.ready && !offer && <button className="small" onClick={() => setOffer(true)}>A more natural voice…</button>}
      <span className="grow" />
      <button className="icon" title="Stop reading" aria-label="Stop reading" onClick={onClose}>×</button>
      {spelling && names && <SpokenNames names={names} picked={(t => (t.length <= 80 && !/[.!?]\s/.test(t) ? t : ''))(editor.current?.marking() || '')} notify={notify} onChange={(/** @type {any[]} */ list) => keep({ ...names, list })}
        listen={(/** @type {string} */ text) => { stop(); const mine = ++run.current; halt.current = speak(text, { ...how.current, onWait: setWaiting, onEnd: () => {}, onError: why => { if (mine === run.current) notify(`The voice stopped (${why}).`, 'error'); } }); }} />}
      {offer && !kokoro?.ready && <div className="row wrap small offer" role="status">
        {!kokoro?.kobold ? <span>Kokoro is a free voice that sounds more natural. It runs in KoboldCpp, which is not set up yet: Settings › AI › KoboldCpp.</span>
          : loading ? <span>{getting.stage}. You can go on writing or listening.</span>
            : <><span>{getting?.status === 'error' ? `${getting.error} ` : ''}Kokoro is a free voice that sounds more natural. It is a download of {kokoro.mb} MB, once, and reads on this PC without the graphics card.</span><button onClick={get}>Download the voice</button></>}
        {!loading && <button onClick={() => setOffer(false)}>Not now</button>}
      </div>}
    </div>
  );
}
