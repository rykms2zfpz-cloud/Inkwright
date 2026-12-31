// The research documents from Lorewright: the story-bible workflow (what gets settled, in which order) and
// The Fantasy Writer's Reference (the test the finished plan has to pass, plus the anti-AI style sheet).
const fs = require('fs');
const path = require('path');
const { say } = require('./cost.cjs');

const dir = path.join(__dirname, '..', '..', 'resources', 'knowledge');
/** @param {string} n */
const read = n => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch { return ''; } };
/** @type {string | null} */
let workflow = null;
/** @type {string | null} */
let reference = null;
const W = () => (workflow ??= read('workflow.md'));
const R = () => (reference ??= read('reference.md'));

/** Text from the line starting with `from` up to (not including) the line starting with `to`. */
/** @param {string} doc @param {string} from @param {string} [to] */
function cut(doc, from, to) {
  let a = doc.indexOf('\n' + from);
  if (a < 0) { if (doc.startsWith(from)) a = 0; else return ''; }
  const rest = doc.slice(a);
  if (to) { const b = rest.indexOf('\n' + to, 1); if (b > 0) return rest.slice(0, b).trim(); }
  return rest.trim();
}

/** @param {string} from @param {string} [to] */
const ref = (from, to) => cut(R(), from, to);

function antiAISheet() {
  const s = ref('## 9. ANTI-AI', '## 10.');
  const m = s.match(/```\n([\s\S]*?)```/);
  return say(m?.[1] ?? s, { cost: false, wins: false }).trim();
}

function genreModules() { return cut(W(), '### Genre modules', '### Serial practices'); }

const bannedNames = ['Elara', 'Elena', 'Clara', 'Lyra', 'Kael', 'Kaelen', 'Theron', 'Seraphine', 'Thorne', 'Vance', 'Voss', 'Aria', 'Nova', 'Luna', 'Sage', 'Zephyr', 'Rowan', 'Eldoria', 'Whispering Woods', 'Shadowfell'];
const bannedWords = ['tapestry', 'testament', 'delve', 'symphony of', 'kaleidoscope', 'myriad', 'plethora', 'intricate', 'pivotal', 'profound', 'palpable', 'visceral', 'undeniable', 'resonate', 'embark', 'unwavering', 'beacon', 'crucible', 'labyrinthine', 'ethereal', 'a sense of'];

/** The four areas of the final check, each with the part of the Reference it is judged against; what it says about a price only when the author wants one. @param {import('./cost.cjs').Marks} [on] */
function areas(on = { cost: false, wins: false }) {
  return [
    { id: 'power', title: 'Magic & power',
      focus: "The power system and the protagonist's power: Sanderson's laws, [[cost:costs and ]]limits, the design checklist, power creep, ceiling and endpoint, tier gaps, rival progression, its footprint on economy, war, law and religion.",
      reference: ref('## 2. Magic systems', '## 3.') + '\n\n' + ref('## 6. Balance', '## 7.') },
    { id: 'world', title: 'World & politics',
      focus: 'World and societies: legitimacy, force, money, succession, factions with conflicting wants and leverage, news, religion, change over time, history layers, geography logic, cultures with inner disagreement, claimed vs shown values, lore that changes no choice.',
      reference: ref('## 3. Politics', '## 5.') + '\n\n' + ref('## 6. Balance', '## 7.') },
    { id: 'story', title: 'Story, cast & serial',
      focus: 'Premise, cast and arcs: promise/progress/payoff, MICE match between start and ending, agency, antagonists with their own reasons and plans, told-vs-shown competence, POV count, middle sag, promises with at least two plants, arcs with their own climax, a planned end, a sustainable serial plan.',
      reference: ref('## 5. Story craft', '## 6.') + '\n\n' + ref('## 7. The reader', '# PART 2') },
    { id: 'coherence', title: 'Coherence & names',
      focus: "The plan as a whole: contradictions between sections, rules used in the plot that are never established, climaxes solved by power readers don't understand, open gaps that block writing, names that break the culture's naming rules or are AI defaults, AI-sounding wording, and whether the style guide is usable for drafting.",
      reference: ref('### 4.2 The building blocks', '### 4.3') + '\n\n' + ref('## 9. ANTI-AI', '## 10.') + '\n\n' + ref('### 10.8 Naming rules', '### 10.9') },
  ].map(a => ({ ...a, focus: say(a.focus, on), reference: say(a.reference, on) }));
}

module.exports = { cut, ref, antiAISheet, genreModules, bannedNames, bannedWords, areas };
