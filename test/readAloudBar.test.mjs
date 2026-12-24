// The "Read aloud" bar itself, with stand-ins for React's hooks, the voice of Windows and the main process:
// what is still on its way when the bar closes must not start to speak.
import { test, vi, beforeEach } from 'vitest';
import assert from 'node:assert/strict';

/** @type {any} */
const H = vi.hoisted(() => ({ hooks: null }));
vi.mock('react', async real => ({ ...(await real()), useState: v => H.hooks.useState(v), useRef: v => H.hooks.useRef(v), useEffect: (f, d) => H.hooks.useEffect(f, d) }));

const wait = ms => new Promise(r => setTimeout(r, ms));
let said, notes, saved, answers, onJob;
beforeEach(() => {
  said = []; notes = []; saved = []; onJob = null;
  answers = { 'spoken.list': async () => ({ list: [], names: [] }), 'voice.state': async () => ({ ready: false, kobold: true, voices: [] }), 'voice.get': async () => ({ id: 'j1', status: 'running' }) };
  const synth = Object.assign(new EventTarget(), {
    cur: null, getVoices: () => [{ name: 'Microsoft Zira', lang: 'en-US', localService: true }],
    speak(u) { this.cur = u; said.push(u.text); },
    cancel() { const u = this.cur; this.cur = null; if (u) setTimeout(() => u.onerror?.({ error: 'interrupted' }), 0); },
  });
  globalThis.window = /** @type {any} */ ({ speechSynthesis: synth, SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } }, inkwright: {
    on: (_c, f) => { onJob = f; return () => {}; }, invoke: async (name, args) => ({ ok: true, value: answers[name] ? await answers[name](...(args || [])) : null }) } });
  globalThis.SpeechSynthesisUtterance = globalThis.window.SpeechSynthesisUtterance;
});

async function mount() {
  const { default: ReadAloud } = await import('../src/components/ReadAloud.jsx');
  const states = [], cleanups = [];
  const editor = { current: { text: () => 'One. Two.', mark() {}, marked: () => null, cursor: () => 0, marking: () => '' } };
  let tree;
  const render = () => {
    let i = 0, e = 0;
    const effects = [];
    H.hooks = {
      useState: v => { const k = i++; if (!(k in states)) states[k] = typeof v === 'function' ? v() : v; return [states[k], x => { states[k] = typeof x === 'function' ? x(states[k]) : x; }]; },
      useRef: v => { const k = i++; return (states[k] ||= { current: v }); },
      useEffect: (f, deps) => { const k = e++; if (!cleanups[k] || (deps || []).some((d, n) => d !== cleanups[k].deps[n])) effects.push([k, f, deps || []]); },
    };
    tree = ReadAloud({ editor, settings: {}, saveSettings: async p => { saved.push(p); }, notify: m => notes.push(m), onClose() {} });
    for (const [k, f, deps] of effects) { cleanups[k]?.end?.(); cleanups[k] = { deps, end: f() }; }
  };
  const find = (t, f) => { for (const x of [t].flat(9)) { if (!x || typeof x !== 'object') continue; if (x.props && f(x.props)) return x.props; const r = x.props && find(x.props.children, f); if (r) return r; } return null; };
  render();
  return { render, close: () => cleanups.forEach(c => c.end?.()), find: f => find(tree, f) };
}

test('the bar reads on its own once the voices are known', async () => {
  await mount(); await wait(20);
  assert.deepEqual(said, ['One.']);
});

for (const slow of ['spoken.list', 'voice.state']) test(`closed while ${slow} is on its way: nothing is read`, async () => {
  const real = answers[slow]; answers[slow] = async () => { await wait(30); return real(); };
  const bar = await mount();
  await wait(5); bar.close(); await wait(60);
  assert.deepEqual([said, notes], [[], []]);
});

test('closed while a downloaded voice is being looked up: it neither reads nor changes the setting', async () => {
  const bar = await mount(); await wait(20); bar.render();
  bar.find(p => p.children === 'A more natural voice…').onClick(); bar.render();
  bar.find(p => p.children === 'Download the voice').onClick(); await wait(5); bar.render();
  answers['voice.state'] = async () => { await wait(30); return { ready: true, voices: [{ id: 'bm_george', label: 'George' }] }; };
  onJob({ id: 'j1', status: 'done' });
  await wait(5); bar.close(); said.length = 0; await wait(60);
  assert.deepEqual([said, saved, notes], [[], [], []]);
});

test('“Listen” pressed twice is no error', async () => {
  const bar = await mount(); await wait(20); bar.render();
  bar.find(p => p['aria-expanded'] !== undefined).onClick(); await wait(5); bar.render();
  const { listen } = bar.find(p => p.listen);
  listen('Zay-lith'); await wait(5); listen('Zay-lith'); await wait(5);
  assert.deepEqual(notes, []);
  globalThis.window.speechSynthesis.cur.onerror({ error: 'audio-hardware' });
  assert.match(notes[0], /The voice stopped \(audio-hardware\)/, 'a real failure is still said');
});
