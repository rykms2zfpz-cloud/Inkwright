// The real AI and library calls behind the blind comparisons (ADR 068). Both sides of a pair get the same scene, the
// same seed and the same model; only the compared setting differs.
const fs = require('fs');
const path = require('path');
const pe = require('../core/proseEval.cjs');
const library = require('../library/service.cjs');

/** @param {string} m */
const stop = m => new Error(m);

/**
 * @param {string} topic
 * @param {{ settings: any, userData: string, resources: string, claude?: boolean, signal?: AbortSignal, onStage?: (m: string) => void, realDeps?: any, kobold?: any, brainstormDeps?: any }} o
 * @returns {Promise<{ by: string, sample: (side: string, item: any, seed: number) => Promise<string> }>}
 */
async function make(topic, o) {
  const s = o.settings;
  const golden = JSON.parse(fs.readFileSync(path.join(o.resources, 'golden-cards.json'), 'utf8'));
  const names = golden.codex.map((/** @type {any} */ c) => c.name);

  if (topic === 'words') {
    if (s.writerBackend !== 'koboldcpp') throw stop('Word choice only exists with KoboldCpp. Tick “Write the prose with KoboldCpp” in Settings › AI first.');
    const kobold = o.kobold || require('./providers/koboldcpp.cjs');
    const director = require('../core/director.cjs');
    const real = o.realDeps || director.realDeps;
    const host = s.koboldHost || 'http://127.0.0.1:5001';
    /** @type {Record<string, any>} */
    const side = {};
    for (const [id, koboldSampler] of [['fresh', 'auto'], ['classic', 'classic']]) side[String(id)] = real({ ...s, koboldSampler }, { onStage: o.onStage, signal: o.signal });
    await side['fresh'].phase('writer', { voice: false });
    const v = await kobold.version(host);
    if (!v) throw stop('KoboldCpp does not answer. Start it, or let Inkwright run it (Settings › AI).');
    if (!kobold.atLeast(v, [1, 105, 2])) throw stop(`KoboldCpp ${v} only knows Classic. Fresh needs version 1.105.2 or newer.`);
    const model = await kobold.model(host);
    return {
      by: model || 'KoboldCpp',
      async sample(id, item, seed) {
        const p = pe.promptFor(golden, item, side[id].template);
        const options = { ...pe.optionsFor(p.generate, seed), ...director.SAMPLER };
        return p.prefill + await side[id].write({ prompt: p.prompt, options, names, signal: o.signal });
      },
    };
  }

  if (topic === 'notes') {
    const d = (o.brainstormDeps || require('./brainstormDeps.cjs').deps)({ signal: o.signal, onStage: o.onStage });
    const useClaude = !!o.claude;
    if (useClaude && !d.claude) throw stop('Claude is not set up. Sign in under Settings › AI, or let the local model write the ideas.');
    if (!useClaude && !d.local) throw stop('Pick a helper or writer model in Settings › AI (Ollama) first.');
    const craft = (/** @type {any} */ item) => library.craft(o.userData, s, { text: item.question, about: item.premise });
    if (!fs.existsSync(require('../library/store.cjs').fileOf(o.userData)) || s.references === false || !library.using(o.userData, st => st.noteCount())) throw stop('There are no scene notes yet. Let Inkwright study scenes in Reference books first.');
    const { generate } = require('../core/brainstorm.cjs');
    return {
      by: useClaude ? 'Claude' : d.localModel,
      async sample(id, item, seed) {
        const notes = craft(item);
        if (!notes) return '';   // no note fits: both sides would be the same question
        let n = 0;
        const local = useClaude ? null : (/** @type {any} */ q) => d.local({ ...q, seed: seed + n++ });
        const r = await generate({ question: item.question, premise: item.premise, wildness: 'bold', craft: id === 'with' ? notes : '' },
          { claude: useClaude ? d.claude : null, local, localModel: d.localModel, signal: o.signal, show: 4 });
        // in alphabetical order, so the order says nothing about how they were made
        return r.cards.map((/** @type {any} */ c) => `${c.title}: ${c.pitch}`).sort().join('\n\n');
      },
    };
  }

  if (topic === 'rare') {
    const { pick } = require('../library/pick.cjs');
    if (!fs.existsSync(require('../library/store.cjs').fileOf(o.userData))) throw stop('Add some books in Reference books first.');
    return {
      by: '',
      sample: async (id, item) => library.using(o.userData, st => pick(st, { text: item.card, names, tokens: library.budget(s.referenceTokens), rare: id === 'rare' })).map(p => p.text).join('\n\n* * *\n\n'),
    };
  }
  throw stop('Unknown comparison.');
}

module.exports = { make };
