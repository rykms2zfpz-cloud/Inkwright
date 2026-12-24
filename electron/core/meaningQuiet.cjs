// New passages for search by meaning are read by themselves, but only in a quiet moment (ADR 146, addition): the author has
// had the novel read once, nobody touches the PC, it is plugged in and no task runs. It works on the processor, a few
// passages at a time, and stops as soon as one of these is no longer true.
const fs = require('fs');
const meaning = require('./meaning.cjs');

const IDLE = 60;       // seconds without mouse and keyboard
const PART = 4;        // passages at a time: a moment each, so it can stop quickly
const MOST = 600;      // more than this is a second first reading: that has its button, and uses the graphics card

/** Changes when a text of the novel does. @param {any} novel */
const stamp = novel => [...novel.chapters(), ...novel.references()].map(f => { try { const s = fs.statSync(novel.abs(f.path)); return `${f.path}:${s.size}:${s.mtimeMs}`; } catch { return f.path; } }).join('\n');

/**
 * @param {{ novel: () => any, busy: () => boolean, idle: () => number, battery: () => boolean, ready: () => Promise<boolean>,
 *   dir: string, model: string, embed: import('./meaning.cjs').Embed }} d ready: Ollama runs on this PC and has the model
 * @returns {() => Promise<string>} call it now and then; it says what it did
 */
function reader(d) {
  let running = false, seen = '';
  return async () => {
    const n = d.novel(), free = () => d.novel() === n && !d.busy() && !d.battery() && d.idle() >= IDLE;
    if (running || !n || !free()) return 'not now';
    running = true;
    try {
      const o = { dir: d.dir, model: d.model, embed: d.embed };
      if (!meaning.known(n, o).count) return 'never read';
      const now = `${n.root}\n${stamp(n)}`;
      if (now === seen) return 'nothing new';
      if (!(await d.ready()) || !free()) return 'not now';
      const r = await meaning.learn(n, { ...o, batch: PART, most: MOST, go: free });
      if (!r.stopped) seen = now;
      return r.stopped ? 'stopped' : r.read ? 'read' : 'nothing new';
    } catch { return 'failed'; }   // a guess in Ctrl+K is not worth a message
    finally { running = false; }
  };
}

module.exports = { reader, IDLE, MOST };
