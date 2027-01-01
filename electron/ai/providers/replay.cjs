// Replay provider (HANDOFF Part 16.2): while the tour's sample novel is open, every AI call is answered from
// resources/sample-novel/recorded.json, keyed by guard.purpose. Works offline and never uses the author's Claude
// plan. claudeGuard runs first, as for a cloud provider, so the guard stays tested on the tour path.
const fs = require('fs');
const guard = require('../guard.cjs');
const { appError } = require('../../storage/atomic.cjs');

const NONE = 'There is no recorded answer for this in the tour. The tour uses recorded answers so it works offline and never uses your Claude plan; open one of your own novels to use the AI for real.';

/** @type {Record<string, any> | null} */
let recordings = null;

/** Turns replay on (path to recorded.json) or off (null). @param {string | null} file */
function use(file) { recordings = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; }
function active() { return recordings !== null; }

/**
 * Same shape as claude.once / llm.complete: returns { value }.
 * @param {{ guard?: { purpose?: string, sceneIds?: string[] }, system?: string | undefined, prompt?: string | undefined, history?: { content?: string }[] | undefined, schema?: any, onToken?: ((t: string) => void) | undefined }} opts
 */
async function once(opts) {
  const text = [opts.system || '', opts.prompt || '', ...(opts.history || []).map(h => h.content || '')].join('\n\n');
  guard.current().check({ text, ...(opts.guard?.purpose ? { purpose: opts.guard.purpose } : {}), ...(opts.guard?.sceneIds ? { sceneIds: opts.guard.sceneIds } : {}) });
  const rec = recordings && opts.guard?.purpose && !opts.guard.purpose.startsWith('_') ? recordings[opts.guard.purpose] : undefined;
  if (rec === undefined) {
    if (opts.schema) throw appError('TOUR_NO_RECORDING', NONE);
    opts.onToken?.(NONE);
    return { value: NONE };
  }
  if (typeof rec === 'string' && opts.onToken) for (const piece of rec.match(/\S+\s*/g) || []) opts.onToken(piece);
  return { value: typeof rec === 'string' ? rec : JSON.parse(JSON.stringify(rec)) };
}

const capabilities = { jsonSchema: true, sessions: false, fileTools: false, rawCompletion: false, minP: false, dry: false, xtc: false, phraseBan: false, logitBias: false, local: true };

module.exports = { id: 'replay', use, active, once, capabilities, NONE };
