// Who reads aloud: a voice of Windows (ADR 139) or Kokoro, a more natural one run on this PC (ADR 147). Both say one
// sentence at a time: `say` starts it and gives back the way to stop it.
import { call } from './api.js';

export const KOKORO = 'kokoro:';   // before the name of a Kokoro voice in the settings

/** @typedef {{ voice: any, speed: number, onEnd: () => void, onError: (why: string) => void, onWait?: (waiting: boolean) => void }} How */

/** @param {string} text @param {How} how @returns {() => void} */
function windows(text, { voice, speed, onEnd, onError }) {
  const u = new window.SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.rate = speed;
  u.onend = onEnd; u.onerror = (/** @type {any} */ e) => onError(String(e.error));
  window.speechSynthesis.speak(u);
  return () => window.speechSynthesis.cancel();
}

/** The last few sentences as sound, so the next one is ready when this one ends. @type {Map<string, Promise<Blob>>} */
const sounds = new Map();
/** @param {string} text @param {string} id */
function sound(text, id) {
  const key = `${id}|${text}`;
  let s = sounds.get(key);
  if (!s) {
    s = call('voice.say', text, id).then(b => new Blob([b], { type: 'audio/wav' }));
    s.catch(() => sounds.delete(key));   // the next try asks again
    sounds.set(key, s);
    for (const k of sounds.keys()) { if (sounds.size <= 8) break; sounds.delete(k); }
  }
  return s;
}

/** What to make ready next, in order. One at a time, so a jump to another place waits for one sentence at most. @type {[string, string][]} */
let ahead = [];
let making = false;
async function make() {
  if (making) return;
  making = true;
  for (let next = ahead.shift(); next; next = ahead.shift()) await sound(...next).catch(() => {});   // reading it aloud will say what is wrong
  making = false;
}

/** @param {string} text @param {How} how @returns {() => void} */
function kokoro(text, { voice, speed, onEnd, onError, onWait }) {
  let on = true;
  /** @type {HTMLAudioElement | null} */
  let a = null;
  let url = '';
  const stop = () => { on = false; ahead = []; clearTimeout(slow); onWait?.(false); a?.pause(); if (url) URL.revokeObjectURL(url); url = ''; };
  const slow = setTimeout(() => { if (on) onWait?.(true); }, 600);
  sound(text, voice.kokoro).then(b => {
    if (!on) return undefined;
    clearTimeout(slow); onWait?.(false);
    url = URL.createObjectURL(b); a = new Audio(url); a.playbackRate = speed;   // KoboldCpp has no speed of its own; the pitch stays
    a.onended = () => { if (on) { stop(); onEnd(); } };
    return a.play();
  }).catch(e => { if (on) { stop(); onError(e?.message || 'no sound'); } });
  return stop;
}

/** @param {string} text @param {How} how */
export const speak = (text, how) => (how.voice.kokoro ? kokoro : windows)(text, how);
/** Makes the next sentences ready while one is read. @param {string[]} texts @param {any} voice */
export const prepare = (texts, voice) => { ahead = voice?.kokoro ? texts.map(t => [t, voice.kokoro]) : []; make(); };
