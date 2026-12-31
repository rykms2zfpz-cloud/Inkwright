// Which Inkwright this is (ADR 173). The Claude edition is the Mac app: the same code and the same novel folders, without anything
// that needs a program or a model on this computer (Ollama, KoboldCpp, ComfyUI, Unreal, Blender). The build writes
// `inkwrightEdition` into package.json; INKWRIGHT_EDITION does the same for a copy started from the project folder.
const { appError } = require('./storage/atomic.cjs');

const name = () => process.env.INKWRIGHT_EDITION || /** @type {any} */ (require('../package.json')).inkwrightEdition || 'full';
const claudeOnly = () => name() === 'claude';

/** Settings the Claude edition doesn't offer. They hold whatever a settings file says, so nothing local is ever looked for. */
const FIXED = Object.freeze({ backend: 'claude', writeWith: 'claude', director: 'claude', directorModel: '', ollamaModel: '', helperModel: '', writerBackend: 'ollama',
  koboldExe: '', koboldModel: '', claudeLimit: 'wait', references: false, comfyPath: '', blenderPath: '', studioProject: '', studioEngine: '', voiceLabRoot: '',
  overnightNovel: '', autoUpdate: false });

// Everything that looks for, starts, downloads or trains something on this computer. The pages leave its buttons out; this holds
// also when one is forgotten. Drafts a PC made can still be read and decided here.
const REFUSED = [/^(ollama|kobold|models|setup|studio|voiceLab|imagebake|bakeoff|compare|rehearsal|night|update|hardware)\./,
  /^images\.(start|status|models|install|portrait|repaint|moment|clip|clipQueue|clipRun|model3d)$/, /^cover\.(paint|title3d)$/, /^refs\.(import|notes|ratings|try)$/,
  /^draft\.(start|again|words)$/, /^voice\.(state|get|say)$/, /^find\.(meaning|learn)$/, /^(talk\.send|memory\.refresh|chapter\.summarize)$/];
// asked at every start, and harmless: they only say that nothing is there
const ANSWERS = new Set(['night.pending', 'update.state']);

/** @param {string} call */
const refused = call => !ANSWERS.has(call) && REFUSED.some(r => r.test(call));
/** Throws when the Claude edition doesn't have this. @param {string} call */
function check(call) { if (claudeOnly() && refused(call)) throw appError('NOT_IN_EDITION', 'This needs a program or a model on your own computer. It is part of Inkwright on Windows, not of this app.'); }

module.exports = { claudeOnly, FIXED, refused, check };
