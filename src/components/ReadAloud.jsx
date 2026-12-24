import { useEffect, useRef, useState } from 'react';
import { localVoices, nextAt, pickVoice, pieces } from '../readAloud.js';

/**
 * Reads the open chapter with a voice of this PC and marks the sentence it is at (ADR 139). The text is not changed.
 * @param {{ editor: { current: any }, settings: any, saveSettings: (p: any) => Promise<any>, notify: (m: string, k?: string) => void, onClose: () => void }} props
 */
export default function ReadAloud({ editor, settings, saveSettings, notify, onClose }) {
  const [voices, setVoices] = useState(/** @type {any[] | null} */ (null));
  const [playing, setPlaying] = useState(false);
  const [name, setName] = useState(settings.readVoice || ''), [speed, setSpeed] = useState(settings.readSpeed || 1);
  const run = useRef(0);   // goes up whenever something else is to be read: what an older sentence reports no longer counts
  const how = useRef({ voice: /** @type {any} */ (null), speed });

  const stop = () => { run.current++; window.speechSynthesis.cancel(); setPlaying(false); };
  /** Reads the sentence at this place in the text, then the next. The text is cut anew each time, so writing meanwhile is fine. @param {number} offset */
  const say = offset => {
    const ed = editor.current, mine = ++run.current;
    window.speechSynthesis.cancel();
    if (!ed) return;
    const list = pieces(ed.text()), p = list[nextAt(list, offset)];
    if (!p) { ed.mark(0, 0); setPlaying(false); return; }
    ed.mark(p.index, p.length);
    const u = new window.SpeechSynthesisUtterance(p.say);
    u.voice = how.current.voice; u.lang = how.current.voice.lang; u.rate = how.current.speed;
    u.onend = () => { if (mine === run.current) say(editor.current?.marked()?.end ?? p.index + p.length); };
    u.onerror = (/** @type {any} */ e) => { if (mine === run.current) { stop(); notify(`The voice stopped (${e.error}). Try another one.`, 'error'); } };
    setPlaying(true);
    window.speechSynthesis.speak(u);
  };
  const here = () => editor.current?.marked()?.start ?? editor.current?.cursor() ?? 0;
  const step = (/** @type {number} */ by) => { const list = pieces(editor.current?.text() || ''), p = list[Math.max(0, nextAt(list, here()) + by)]; if (p) say(p.index); };
  const fromCursor = () => { const at = editor.current?.cursor() ?? 0; say(nextAt(pieces(editor.current?.text() || ''), at) < 0 ? 0 : at); };

  useEffect(() => {
    const synth = window.speechSynthesis, ed = editor.current, count = run;
    let begun = false;
    const load = () => {
      const list = localVoices(synth.getVoices());
      if (!list.length || begun) return;
      begun = true; setVoices(list); how.current.voice = pickVoice(list, settings.readVoice); fromCursor();
    };
    synth.addEventListener('voiceschanged', load); load();
    const none = setTimeout(() => { if (!begun) setVoices([]); }, 4000);   // Windows can take a moment to name them
    return () => { synth.removeEventListener('voiceschanged', load); clearTimeout(none); count.current++; synth.cancel(); ed?.mark(0, 0); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="read-aloud row wrap" role="group" aria-label="Read aloud">
      {voices === null ? <span className="muted small" role="status">Looking for the voices of this PC…</span>
        : !voices.length ? <span className="small" role="status">This PC has no voice yet. Windows adds one under Settings › Time &amp; language › Speech › Manage voices.</span> : <>
          <button className="icon" title="The sentence before" aria-label="The sentence before" onClick={() => step(-1)}>⏮</button>
          <button className="primary small" onClick={() => (playing ? stop() : say(here()))}>{playing ? 'Pause' : 'Read on'}</button>
          <button className="icon" title="The next sentence" aria-label="The next sentence" onClick={() => step(1)}>⏭</button>
          <button className="small" title="Starts at the sentence with the cursor" onClick={fromCursor}>From the cursor</button>
          <label className="row small">Voice<select value={pickVoice(voices, name)?.name} onChange={e => { const v = pickVoice(voices, e.target.value); setName(v.name); how.current.voice = v; saveSettings({ readVoice: v.name }); if (playing) say(here()); }}>{voices.map(v => <option key={v.name} value={v.name}>{v.name.replace(/^Microsoft /, '')}</option>)}</select></label>
          <label className="row small">Speed<select value={speed} onChange={e => { const n = Number(e.target.value); setSpeed(n); how.current.speed = n; saveSettings({ readSpeed: n }); if (playing) say(here()); }}>{[0.75, 1, 1.25, 1.5, 1.75, 2].map(n => <option key={n} value={n}>{n}×</option>)}</select></label>
        </>}
      <span className="grow" />
      <button className="icon" title="Stop reading" aria-label="Stop reading" onClick={onClose}>×</button>
    </div>
  );
}
