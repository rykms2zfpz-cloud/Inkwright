// A more natural voice for reading aloud (ADR 147): Kokoro, a small free voice model, run by KoboldCpp on this PC's
// processor. A KoboldCpp of its own with only the voice in it, so the writer and the graphics card are left alone.
// Seen with KoboldCpp 1.126.2: "speed" is ignored (the player does it), and a text of 136 words ends the program.
const path = require('path');
const { appError } = require('../storage/atomic.cjs');
const { runner } = require('./koboldRun.cjs');
const { isLocalHost } = require('./providers/ollama.cjs');

/** One fixed file: its address names the version, and the SHA-256 is checked after the download. */
const FILE = { name: 'Kokoro_no_espeak_Q4.gguf', mb: 198, size: 198096736, sha256: '70c1c2afa5f2ca60008b180ac942ddaab011371372745e6f45265da3d2a7a852',
  url: 'https://huggingface.co/koboldcpp/tts/resolve/1e11c4d9ae4df7c648287344e65c2b9e6f9e6ba1/Kokoro_no_espeak_Q4.gguf' };
const PEOPLE = { af: 'American, female', am: 'American, male', bf: 'British, female', bm: 'British, male' };
/** The English voices in that file. @type {{ id: string, label: string }[]} */
const VOICES = Object.entries({ af: 'heart alloy aoede bella jessica kore nicole nova river sarah sky', am: 'michael adam echo eric fenrir liam onyx puck santa', bf: 'emma alice isabella lily', bm: 'george daniel fable lewis' })
  .flatMap(([k, names]) => names.split(' ').map(n => ({ id: `${k}_${n}`, label: `${n[0]?.toUpperCase()}${n.slice(1)} (${/** @type {any} */ (PEOPLE)[k]})` })));
const MOST = 40;              // words in one piece
const IDLE = 5 * 60 * 1000;   // then the voice gives its 1.6 GB of memory back

/** @param {string} userData */
const fileIn = userData => path.join(userData, 'voices', FILE.name);

/** A long sentence in pieces, at a comma where there is one in the second half. @param {string} text @returns {string[]} */
function cut(text, most = MOST) {
  const words = text.trim().split(/\s+/), out = [];
  while (words.length > most) {
    let n = most;
    for (let i = most; i > most / 2; i--) if (/[,;:—–.!?…]["'”’)]*$/.test(words[i - 1] || '')) { n = i; break; }
    out.push(words.splice(0, n).join(' '));
  }
  return [...out, words.join(' ')].filter(Boolean);
}

/** Several WAV files of the same kind as one. @param {Buffer[]} parts */
function join(parts) {
  const first = parts[0];
  if (!first || parts.some(p => p.length < 44 || p.toString('latin1', 0, 4) !== 'RIFF')) throw new Error('The voice gave no sound.');
  if (parts.length === 1) return first;
  const from = (/** @type {Buffer} */ p) => { const i = p.indexOf('data', 12, 'latin1'); return i < 0 ? 44 : i + 8; };
  const head = Buffer.from(first.subarray(0, from(first))), body = Buffer.concat(parts.map(p => p.subarray(from(p))));
  head.writeUInt32LE(head.length - 8 + body.length, 4); head.writeUInt32LE(body.length, head.length - 4);
  return Buffer.concat([head, body]);
}

/** @param {{ model: string, port?: number }} o */
const args = ({ model, port = 5011 }) => ['--ttsmodel', model, '--nomodel', '--usecpu', '--host', '127.0.0.1', '--port', String(port), '--skiplauncher', '--quiet'];

/** @param {{ spawn?: any, kill?: (pid: number) => void, sleep?: (ms: number) => Promise<void>, fetchFn?: any, idle?: number }} [deps] */
function speaker({ fetchFn = fetch, idle = IDLE, ...deps } = {}) {
  const facts = async (/** @type {string} */ host) => { try { const j = await (await fetchFn(`${host}/api/extra/version`, { signal: AbortSignal.timeout(3000) })).json(); return j?.result === 'KoboldCpp' ? j : null; } catch { return null; } };
  const run = runner({ ...deps, args, version: async (/** @type {string} */ host) => (await facts(host))?.version || null });
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  let busy = 0;
  /** @type {Promise<any> | null} */
  let starting = null;
  let line = Promise.resolve();   // one sentence at a time: the next one is asked for while this one is read
  const rest = () => { clearTimeout(timer); timer = setTimeout(() => { if (!busy) run.stop(); }, idle); timer.unref?.(); };

  /** @param {{ exe: string, model: string, host: string }} o */
  async function ready({ exe, model, host }) {
    if (!isLocalHost(host)) throw appError('VOICE_REMOTE', 'The voice has to run on this PC: your text is not sent to another one.');
    await (starting ||= run.ensure({ exe, model, host }).finally(() => { starting = null; }));
    if (!(await facts(host))?.tts) throw appError('VOICE_PORT', `Another KoboldCpp without a voice is running at ${host}. Close it, then try again.`);
  }
  return {
    /** Is a voice running already? Then nothing has to be installed. @param {string} host */
    running: async host => isLocalHost(host) && !!(await facts(host))?.tts,
    ready,
    /** The text as a WAV file. @param {string} text @param {{ exe: string, model: string, host: string, voice: string }} o @returns {Promise<Buffer>} */
    async say(text, o) {
      if (!VOICES.some(v => v.id === o.voice)) throw appError('VOICE_NAME', 'Kokoro has no such voice.');
      clearTimeout(timer); busy++;
      const before = line;
      let done = () => {};
      line = new Promise(r => { done = () => r(undefined); });
      await before;
      try {
        /** @type {Buffer[]} */
        const parts = [];
        for (const input of cut(text)) for (let go = 0; ; go++) {
          await ready(o);
          try {
            const r = await fetchFn(`${o.host}/v1/audio/speech`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ input, voice: o.voice, response_format: 'wav' }), signal: AbortSignal.timeout(120000) });
            if (!r.ok) throw new Error(`error ${r.status}`);
            parts.push(Buffer.from(await r.arrayBuffer())); break;
          } catch (e) { if (go) throw appError('VOICE_STOPPED', 'The voice stopped twice at this sentence. Try the next one, or another voice.', { cause: e }); }
        }
        return join(parts);
      } finally { done(); busy--; rest(); }
    },
    stopNow() { clearTimeout(timer); run.stopNow(); },
  };
}

/** @type {ReturnType<typeof speaker> | null} */
let one = null;
const shared = () => (one ||= speaker());

module.exports = { FILE, VOICES, fileIn, cut, join, args, speaker, shared };
