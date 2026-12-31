// What a planning session decides: fields, repeatable lists and the topics that group them.
// Margin's catalog (it drives the documents, the writing brief, the roadmap and the checks), with Lorewright's
// genre-contract and premise questions added.

const B = 'Story Bible', S = 'Style Guide', P = 'Series Planning';
/** @typedef {{ key: string, title: string, hint: string, targets: string[][] }} Field */
/** @type {(key: string, title: string, hint: string, targets?: string[][]) => Field} */
const f = (key, title, hint, targets = []) => ({ key, title, hint, targets });

const fields = [
  f('core.premise', 'Premise & hook', 'what makes a reader click chapter 1', [[B, 'Premise / hook']]),
  f('core.genre', 'Genre', 'primary genre plus 1–2 secondary', [[B, 'Genre & sub-genre']]),
  f('core.payout', 'Core reader payout', 'the emotion readers come for: power-up, romance, dread, mystery, catharsis…'),
  f('core.mode', 'Fantasy mode', 'portal-quest, immersive, intrusion or liminal, and what that means for exposition'),
  f('core.reader', 'Readers & comps', 'target reader and 2–3 comparable titles; what this one does differently', [[B, 'Target reader & comparable titles']]),
  f('plan.platform', 'Format & platform', 'web serial (where) or book; length ambitions', [[P, 'Platform formatting']]),
  f('core.logline', 'Logline', 'one sentence: who wants what, against what, and what is at stake', [[B, 'Logline']]),
  f('core.edge', "Protagonist's edge", 'the unfair edge / golden finger and its built-in limit'),
  f('core.question', 'Central question', 'the series-level question that stays open longest'),
  f('core.themes', 'Themes', '2–4, what it is about underneath', [[B, 'Themes']]),
  f('core.tone', 'Tone & limits', 'how dark/funny; what never goes on the page', [[B, 'Tone & content limits']]),
  f('core.ending', 'Ending', 'the destination and the ending contract (happy, bittersweet, tragic…)', [[B, 'Ending']]),
  f('world.power', 'Power / magic', 'where it comes from, what it can do, what it can never do', [[B, 'Power / magic system']]),
  f('world.progression', 'Progression', 'tiers/levels and how they are measured', [[B, 'Progression']]),
  f('world.system', 'System text', "interface/status screens, or 'none'", [[B, 'System / interface text']]),
  f('world.society', 'Power and society', 'what the power system does to economy, war, law, religion, class'),
  f('world.cosmology', 'Cosmology', "gods, afterlife, metaphysics — or 'not relevant'", [[B, 'Cosmology & metaphysics']]),
  f('world.everyday', 'Everyday life', 'tech level, money, food, travel, communication', [[B, 'Technology, economy, everyday life']]),
  f('world.naming', 'Naming rules', '3–5 sound rules per culture; patronymics, bynames'),
  f('plan.start', 'Where it starts', "status quo, the protagonist's lie", [[P, 'Where it starts']]),
  f('plan.end', 'Where it ends', 'final state, truth learned', [[P, 'Where it ends']]),
  f('plan.turns', 'Turning points', 'major turning points of the whole series, in order', [[P, 'Major turning points']]),
  f('plan.escalation', 'Escalation', 'threat / scale per arc', [[P, 'Escalation ladder']]),
  f('style.pov', 'POV, tense, spelling', 'e.g. close third, past, British', [[S, 'POV, tense, spelling variant'], [B, 'POV & tense']]),
  f('style.voice', 'Voice', 'voice in three adjectives', [[S, 'Voice in three adjectives']]),
  f('style.sample', 'Sample paragraph', 'one paragraph that IS the voice (offer written samples)', [[S, 'Sample paragraph']]),
  f('style.notices', 'What the narrator notices', 'people, smells, threats, prices…', [[S, 'What the narrator notices first']]),
  f('style.emotion', 'Emotion', 'named vs implied, how it is shown', [[S, 'How emotion is shown']]),
  f('style.humour', 'Humour', 'type, who carries it, where it never appears', [[S, 'Humour']]),
  f('style.pacing', 'Pacing & chapters', 'scene types, rotation, how chapters end', [[S, 'Pacing & chapter structure']]),
  f('style.dialogue', 'Dialogue', 'tags, beats, per-character patterns', [[S, 'Dialogue']]),
  f('style.action', 'Action', 'how fights/action read', [[S, 'Action / combat']]),
  f('style.training', 'Progression scenes', "training/levelling scenes, or 'none'", [[S, 'Training / progression scenes']]),
  f('style.description', 'Description', 'portraits on entry, sensory priorities', [[S, 'Description']]),
  f('style.worldbuilding', 'Worldbuilding delivery', 'no info-dumps — through what?', [[S, 'Worldbuilding delivery']]),
  f('style.limits', 'Intimacy / violence', "what's shown, what fades to black", [[S, 'Intimacy / violence limits']]),
  f('style.format', 'Chapter format', 'heading format, scene breaks, italics, system boxes, texts', [[S, 'Format']]),
  f('sheet.numbers', 'Numbers', 'spell out up to…, times, dates', [[S, 'Numbers']]),
  f('sheet.caps', 'Capitalisation', 'titles, ranks, invented terms', [[S, 'Capitalisation']]),
  f('sheet.punct', 'Punctuation', 'dashes, ellipses, serial comma, quote marks', [[S, 'Punctuation']]),
  f('sheet.italics', 'Italics for', 'thoughts, foreign words, emphasis…', [[S, 'Italics for']]),
  f('targets.sentence', 'Sentence length', "average words, as 'min–max' e.g. 10–16"),
  f('targets.oneliners', 'One-line paragraphs', 'percent range e.g. 30–45'),
  f('targets.chapter', 'Chapter length', 'words, range e.g. 2500–3500'),
  f('targets.dialogue', 'Dialogue share', 'percent of paragraphs with speech e.g. 35'),
  f('plan.schedule', 'Release schedule', 'chapters per week, buffer size, launch burst', [[P, 'Schedule']]),
  f('plan.notes', "Author's notes", "plan for author's notes, or 'none'", [[P, "Author's notes plan"]]),
  f('plan.advance', 'Advance chapters', "Patreon/advance tiers, or 'none'", [[P, 'Advance chapters / Patreon tiers']]),
  // Complete series plan
  f('plan.length', 'Total length', 'target words and chapters for the whole series'),
  f('plan.volumes', 'Volumes / books', 'how it splits into books or volumes, words per volume'),
  f('plan.arcCount', 'Number of arcs', 'a number, e.g. 8 — every arc gets planned'),
  f('plan.cadence', 'Arc size & real time', 'chapters and words per arc; how many months each takes at the schedule'),
  f('world.calendar', 'Calendar & time', "how time is counted and tracked in-story; the story's total time span"),
  f('plan.powerScale', 'Power scale & ceiling', "the whole scale, fixed now, and the protagonist's ceiling at the end"),
  f('plan.bigbad', 'The hidden plan', "the true antagonist's goal, secret plan and what they do offscreen while the story runs"),
  f('plan.finale', 'Finale', "the final confrontation: who, where, what is at stake, how it's won"),
  f('plan.resolutions', 'How it all resolves', 'how every major thread and relationship ends'),
  f('plan.epilogue', 'Epilogue', 'the final image; where everyone ends up'),
  f('plan.fixed', 'Load-bearing beats', 'the beats that must never change, whatever happens while writing'),
  f('plan.flex', 'What may change', 'what is allowed to shift while writing without breaking the plan'),
];

/** @typedef {{ id: string, title: string, singular: string, min: number, fields: { key: string, label: string }[], required: string[], hint: string }} List */
/** @type {(id: string, title: string, singular: string, min: number, flds: [string, string][], required: string[], hint: string) => List} */
const L = (id, title, singular, min, flds, required, hint) => ({ id, title, singular, min, fields: flds.map(([key, label]) => ({ key, label })), required, hint });

const lists = [
  L('characters', 'Main characters', 'character', 2,
    [['role', 'Role in story'], ['age', 'Age / birthday'], ['look', 'Appearance'], ['want', 'Want (conscious goal)'], ['need', 'Need'], ['wound', 'Wound / lie they believe'],
      ['personality', 'Personality & contradictions'], ['voice', 'Voice'], ['power', 'Skills / power level'], ['relationships', 'Relationships'], ['arc', 'Arc'], ['secrets', 'Secrets'], ['never', 'Never']],
    ['role', 'look', 'want', 'need', 'wound', 'voice', 'arc', 'never'], 'protagonist and antagonist at least; one card per character'),
  L('cast', 'Supporting cast', 'side character', 2, [['role', 'Role'], ['look', 'Look'], ['voice', 'Voice'], ['status', 'Status']], ['role'], 'one line each'),
  L('rules', 'World rules', 'rule', 2, [['rule', 'Rule'], ['cost', 'Cost / limit'], ['exceptions', 'Exceptions']], ['rule'], 'hard rules the story never breaks'),
  L('places', 'Places', 'place', 2, [['look', 'Look, smell, sound'], ['who', 'Who is there'], ['rules', 'Rules']], ['look'], 'recurring locations'),
  L('factions', 'Factions', 'faction', 0, [['goal', 'Goal'], ['leader', 'Leader'], ['methods', 'Methods'], ['stance', 'Stance toward protagonist'], ['secrets', 'Secrets']], ['goal'], 'ask whether the story has any'),
  L('threads', 'Setups & mysteries', 'setup', 3, [['seed', 'What is planted'], ['planted', 'Planted'], ['payoff', 'Payoff planned']], ['payoff'], "promises, mysteries, Chekhov's guns with their payoff"),
  L('arcs', 'Arcs', 'arc', 1,
    [['span', 'Chapters / in-story time span'], ['question', 'Arc question'], ['goal', 'Protagonist goal → obstacle → result'], ['antagonist', 'Antagonist pressure'], ['newworld', 'New world element introduced'],
      ['relationships', 'Relationship shifts'], ['progression', 'Power progression across the arc'], ['climax', 'Climax'], ['hook', 'Ending hook into next arc']],
    ['question', 'goal', 'antagonist', 'climax', 'hook'], "arc 1 in detail (span like 'Chapters 1–25'), later arcs sketched (name + question)"),
  L('chapters', 'Opening chapters', 'chapter', 5,
    [['date', 'In-story date / time'], ['pov', 'POV'], ['type', 'Scene type'], ['purpose', 'Purpose'], ['interesting', 'The interesting thing'], ['beats', 'Beats'], ['setups', 'Setups / payoffs touched'], ['ending', 'Ending line type']],
    ['purpose', 'beats', 'ending'], 'chapter cards for the first chapters, in order'),
  L('history', 'World history', 'era/event', 4, [['when', 'When'], ['what', 'What happened'], ['today', 'Consequence today'], ['known', 'Who knows the truth']], ['when', 'what', 'today'], 'the backstory events the plot stands on, oldest first'),
  L('tiers', 'Power ladder', 'tier', 3, [['abilities', 'What it can do'], ['limit', 'Cost / limit'], ['arcs', 'Protagonist reaches it in (arc)'], ['others', 'Who else is here']], ['abilities', 'arcs'], "every tier, lowest first; 'arcs' like 'Arc 2'"),
  L('antagonists', 'Opposition by arc', 'antagonist', 3, [['arc', 'Arc'], ['goal', 'Goal'], ['method', 'Method / threat'], ['link', 'Link to the hidden plan'], ['fate', 'Fate']], ['arc', 'goal', 'method', 'fate'], 'the antagonist(s) of each arc and how they tie to the big bad'),
  L('relationships', 'Relationship arcs', 'relationship', 3, [['start', 'Start'], ['turns', 'Turning points (arc)'], ['end', 'End']], ['start', 'turns', 'end'], "name entries 'A & B' with cast names"),
  L('mysteries', 'Mysteries', 'mystery', 3, [['question', "Reader's question"], ['truth', 'The truth'], ['clues', 'Clues (arc/where)'], ['herrings', 'Red herrings'], ['reveal', 'Revealed in (arc)']], ['question', 'truth', 'clues', 'reveal'], 'decide the truth first; every clue arc must come before the reveal arc'),
  L('fates', 'Planned fates', 'fate', 2, [['who', 'Who'], ['arc', 'Arc'], ['what', 'What happens'], ['why', 'Why it matters']], ['who', 'arc', 'what', 'why'], 'deaths, exits, betrayals, transformations — planned so they are foreshadowed'),
  L('interludes', 'Interludes & side POVs', 'interlude', 0, [['pov', 'POV'], ['arc', 'After arc'], ['purpose', 'Purpose']], ['pov', 'purpose'], 'optional'),
  L('banned', 'Banned & rationed', 'pattern', 0, [['rule', 'Rule'], ['why', 'Why']], [], 'words/patterns to avoid on top of the anti-AI sheet'),
  L('terms', 'Glossary', 'term', 0, [['caps', 'Spelling / caps'], ['meaning', 'Meaning']], ['meaning'], 'invented words and names'),
  L('tracked', 'Tracked numbers', 'tracked stat', 0, [['who', 'Whose'], ['start', 'Starting value'], ['meaning', 'What it measures']], ['who'], "numbers the continuity ledger tracks per chapter (XP, level, gold, rank…); name like 'Level' — or none"),
];

/** @typedef {{ id: string, title: string, blurb: string, keys: string[], lists: string[], deep: boolean }} Topic */
/** @type {(id: string, title: string, blurb: string, keys: string[], lsts?: string[], deep?: boolean) => Topic} */
const T = (id, title, blurb, keys, lsts = [], deep = false) => ({ id, title, blurb, keys, lists: lsts, deep });
const topics = [
  T('spark', 'The spark', "What it is, who it's for, what it promises", ['core.premise', 'core.genre', 'core.payout', 'core.mode', 'core.reader', 'plan.platform']),
  T('scale', 'Scale & structure', 'Length, volumes, arcs, budget', ['plan.length', 'plan.volumes', 'plan.arcCount', 'plan.cadence'], [], true),
  T('core', 'Heart of the story', 'Logline, edge, question, themes, tone, ending', ['core.logline', 'core.edge', 'core.question', 'core.themes', 'core.tone', 'core.ending']),
  T('world', 'World & rules', 'Power, progression, society, everyday life', ['world.power', 'world.progression', 'world.system', 'world.society', 'world.cosmology', 'world.everyday', 'world.naming'], ['rules', 'tracked']),
  T('history', 'History & time', 'What happened before page one', ['world.calendar'], ['history'], true),
  T('power', 'Power ladder', 'The whole scale, fixed now', ['plan.powerScale'], ['tiers'], true),
  T('cast', 'Cast', 'Who carries the story', [], ['characters', 'cast']),
  T('opposition', 'Opposition', "The hidden plan and every arc's antagonist", ['plan.bigbad'], ['antagonists'], true),
  T('bonds', 'Relationships', 'How the bonds change', [], ['relationships'], true),
  T('places', 'Places & factions', 'Where it happens, who pulls strings', [], ['places', 'factions']),
  T('spine', 'Series spine', 'Start, end, turning points, promises', ['plan.start', 'plan.end', 'plan.turns', 'plan.escalation'], ['threads']),
  T('endgame', 'Endgame', 'Plan the ending, then work backwards', ['plan.finale', 'plan.resolutions', 'plan.epilogue', 'plan.fixed', 'plan.flex'], [], true),
  T('mysteries', 'Mysteries', 'Truth first, then clues', [], ['mysteries'], true),
  T('arc', 'Arcs', 'Arc 1 in detail, later arcs sketched', [], ['arcs']),
  T('fates', 'Fates', 'Deaths, exits, betrayals — planned', [], ['fates', 'interludes'], true),
  T('chapters', 'Opening chapters', 'Chapter cards to start writing from', [], ['chapters']),
  T('voice', 'Voice', 'How it sounds', ['style.pov', 'style.voice', 'style.sample', 'style.notices', 'style.emotion', 'style.humour']),
  T('craft', 'Craft rules', 'Pacing, dialogue, action, description', ['style.pacing', 'style.dialogue', 'style.action', 'style.training', 'style.description', 'style.worldbuilding', 'style.limits'], ['banned']),
  T('format', 'Format & release', 'Style sheet, targets, schedule', ['style.format', 'sheet.numbers', 'sheet.caps', 'sheet.punct', 'sheet.italics', 'targets.sentence', 'targets.oneliners', 'targets.chapter', 'targets.dialogue', 'plan.schedule', 'plan.notes', 'plan.advance'], ['terms']),
];

/** @param {string} k */
const field = k => fields.find(x => x.key === k);
/** @param {string} id */
const list = id => lists.find(x => x.id === id);
/** @param {string} id */
const topic = id => topics.find(x => x.id === id);
/** @param {boolean} [deep] */
const topicsFor = deep => topics.filter(t => deep || !t.deep);

/** What an entry needs once the author says that power costs something (F5, ADR 174); without that nobody asks for it. */
const PRICED = /** @type {Record<string, string>} */ ({ rules: 'cost', tiers: 'limit' });
/** @param {List} l @param {boolean} [paid] */
const required = (l, paid) => (paid && PRICED[l.id] ? l.fields.map(x => x.key).filter(k => k === PRICED[l.id] || l.required.includes(k)) : l.required);

/** @param {boolean} [deep] @param {boolean} [paid] does power cost something here? */
function compact(deep, paid) {
  return topicsFor(deep).map(t => {
    let s = `• ${t.id} — ${t.title}`;
    for (const k of t.keys) { const fd = field(k); if (fd) s += `\n   ${k}: ${fd.title} (${fd.hint})`; }
    for (const id of t.lists) {
      const l = list(id); if (!l) continue;
      s += `\n   list ${l.id}: ${l.title}, ≥${l.min} (${l.hint}); fields ${l.fields.map(x => x.key).filter(k => paid || k !== 'cost').join(', ')}`;
      const need = required(l, paid);
      if (need.length) s += `; required ${need.join(', ')}`;
    }
    return s;
  }).join('\n');
}

module.exports = { fields, lists, topics, field, list, topic, topicsFor, required, compact };
