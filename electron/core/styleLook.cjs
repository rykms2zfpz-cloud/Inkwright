// Everything the Style tab shows about a text, worked out in short parts (ADR 175). In one go a long chapter kept the main process
// busy for 75 ms, and the keys the author types meanwhile come through it. A thread of its own would cost 25 MB for the same.
const style = require('./style.cjs');
const lint = require('./lint.cjs');
const checks = require('./checks.cjs');
const roadmap = require('./roadmap.cjs');
const sheets = require('../builders/sheets.cjs');
const { ownNames } = require('./ownNames.cjs');

/** Lets everything else that waits go first. @returns {Promise<void>} */
const breathe = () => new Promise(resolve => { setImmediate(resolve); });
const SHEETS = 10;   // character sheets read in one part

/**
 * @param {any} novel @param {string} text @param {() => any} [templates] the ready-made skills, only read when a sheet has one
 * @returns {Promise<{ flags: any[], canon: any[], lint: any[], stats: any, prose: any }>}
 */
async function look(novel, text, templates) {
  const cast = [], ids = sheets.ids(novel);
  for (let i = 0; i < ids.length; i += SHEETS) {
    cast.push(...ids.slice(i, i + SHEETS).map(id => sheets.get(novel, id)).filter(Boolean));
    await breathe();
  }
  const own = ownNames(novel, templates, cast), setup = novel.load('setup.json', null);
  const canon = checks.canonHits(text, checks.canonFrom(setup, roadmap.normalize(novel.load('roadmap.json', null))));
  await breathe();
  const flags = style.run(novel, text, { own });
  await breathe();
  const issues = lint.check(text, lint.countWords(text), { banned: (setup?.lists?.banned || []).map((/** @type {any} */ e) => e.name), own });
  await breathe();
  const stats = style.stats(text, novel.settings);
  await breathe();
  return { flags, canon, lint: issues, stats, prose: require('./proseEval.cjs').metrics(text) };
}

module.exports = { look };
