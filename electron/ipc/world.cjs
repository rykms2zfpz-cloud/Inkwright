// The universe: maps, factions, powers, skills, cast sheets and what is built from them.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const llm = require('../ai/llm.cjs');
const planner = require('../core/planner.cjs');
const roadmap = require('../core/roadmap.cjs');
const book = require('../core/book.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { FONT_DIR, coverWindow, jobs, need, pictureData, plannerState, saveDialog, setupLib, storySetupLibrary, templateLibrary } = ctx;

  /** The codex and the pages of the places in the story (ADR 085). The place itself is saved already, so a problem here is only told. @param {any} n */
  function canonPlaces(n) {
    try { require('../world/canon.cjs').sync(n, templateLibrary()); } catch (e) { console.warn('[inkwright] The pages of your places were not updated:', /** @type {any} */ (e)?.code || 'error'); }
  }
  /** The path of the main character with its distances (ADR 084). */
  async function pathView() {
    const n = need();
    return { ...await require('../world/travel.cjs').pathView(n, templateLibrary()), cast: require('../builders/sheets.cjs').list(n).filter((/** @type {any} */ s) => !s.draft).map((/** @type {any} */ s) => ({ id: s.id, name: s.name })) };
  }
  /** A Blueprint from the window, checked. @param {any} bp */
  function validBlueprint(bp) {
    const r = require('../builders/schemas.cjs').Blueprint.safeParse(bp);
    if (!r.success) throw new Error('The story setup is not complete enough to preview yet.');
    return r.data;
  }
  /** The novel's own pictures of a character, newest first; none of somebody under 18 or without an age. @param {any} n @param {any} sheet @returns {any[]} */
  function picturesOf(n, sheet) {
    if (!require('../studio/pictures.cjs').adult(sheet)) return [];
    const names = [sheet.name, ...(sheet.aliases || [])].map(x => String(x).toLowerCase());
    return require('../comfy/art.cjs').gallery(n).filter((/** @type {any} */ p) => ['portrait', 'studio'].includes(p.kind) && names.includes(String(p.character).toLowerCase()));
  }
  /**
   * A character's poster (ADR 120), drawn in the hidden window like a cover. @param {any} n @param {string} id @param {any} o the author's choices
   * @returns {Promise<{ png: Buffer, fits: boolean, sheet: any, from: any }>}
   */
  async function posterOf(n, id, o) {
    const P = require('../core/poster.cjs'), S = require('../builders/sheets.cjs'), lib = templateLibrary(), sheet = S.get(n, String(id));
    if (!sheet) throw new Error('Save the character first.');
    const chapter = Number.isInteger(o?.chapter) ? o.chapter : null, from = o?.picture ? picturesOf(n, sheet).find(p => p.file === o.picture) : null;
    if (o?.picture && !from) throw new Error('This picture can’t be used for the poster. Pick another one.');
    const c = P.content(sheet, { show: Array.isArray(o?.show) ? o.show : [], chapter, line: o?.line, stats: S.resolve(n, sheet.id, chapter, lib).stats, race: S.raceLabel(sheet, lib), rank: S.rankName(n, sheet),
      traits: lib.traits, skills: new Map(require('../builders/skills.cjs').library(n, lib).skills.map((/** @type {any} */ k) => [k.id, k])) });
    const page = P.html(c, { look: String(o?.look || 'night'), art: from ? pictureData(n.abs(from.file)) : '', fontDir: FONT_DIR });
    return coverWindow(page, P.SIZE, async (/** @type {any} */ w, /** @type {() => Promise<Buffer>} */ shot) => { const fits = await w.webContents.executeJavaScript(P.FIT); return { png: await shot(), fits: fits === true, sheet, from }; });
  }

  return {
    // Codex v2 and the Context Inspector (M7, ADR 014)
    // Character sheets (Builders M12 PR 3, ADR 055): one file per character, bridged to the codex and the ledger
    'cast.list': () => require('../builders/sheets.cjs').list(need()),
    'cast.get': (/** @type {string} */ id) => require('../builders/sheets.cjs').get(need(), id),
    // Story Setup Wizard (ADR 057): the Blueprint lives in .margin/inkwright/blueprint.json, never in setup.json
    'blueprint.library': () => ({ ...require('../core/blueprint.cjs').library(setupLib()), psychPresets: require('../builders/psych.cjs').presetNames(templateLibrary()) }),
    'blueprint.get': () => { const b = require('../core/blueprint.cjs'); return { ...b.load(need()), fresh: b.fresh(setupLib()) }; },
    'blueprint.save': (/** @type {any} */ bp) => require('../core/blueprint.cjs').save(need(), bp, setupLib()),
    // "Edit blueprint" (ADR 070): a draft of its own; nothing in the plan changes until the author approves
    'blueprint.editOpen': () => require('../core/blueprintEdit.cjs').open(need(), setupLib()),
    'blueprint.editSave': (/** @type {any} */ bp) => require('../core/blueprintEdit.cjs').save(need(), bp, setupLib()),
    'blueprint.editDiscard': () => { require('../core/blueprintEdit.cjs').discard(need()); return true; },
    'blueprint.editChanges': (/** @type {any} */ bp) => {
      const n = need(), e = require('../core/blueprintEdit.cjs');
      return e.changes(n.load('setup.json', null) || {}, e.inUse(n), validBlueprint(bp), setupLib());
    },
    'blueprint.editApply': (/** @type {any} */ bp, /** @type {string[]} */ approved) => {
      if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking. Wait until it has answered, then apply your changes.');
      require('../core/blueprintEdit.cjs').apply(need(), validBlueprint(bp), Array.isArray(approved) ? approved.map(String) : [], setupLib(), planner);
      return plannerState();
    },
    // Cards for one field or list of a running plan (ADR 112)
    'cards.use': (/** @type {string} */ key, /** @type {any[]} */ items, /** @type {boolean} */ add) => {
      const n = need(), s = n.load('setup.json');
      require('../core/storyCards.cjs').use(s, String(key), items, !!add, planner.upsert);
      n.store('setup.json', s);
      planner.writeDocs(n, s);
      return plannerState();
    },
    // Six more story cards for one question, from the planner's AI (ADR 112)
    'cards.ideas': (/** @type {any} */ bp, /** @type {any} */ deck, /** @type {{ direction?: string, seen?: string[] }} */ o = {}) => jobs.start('cards', async (/** @type {Job} */ job) => {
      const b = require('../core/blueprint.cjs'), v = validBlueprint(bp), premise = need().load('setup.json', null)?.values?.['core.premise'];
      job.setStage('Thinking of more cards');
      const cards = await require('../core/storyCards.cjs').ideas(v, typeof deck === 'string' ? deck : { ...deck }, { direction: String(o.direction || '').slice(0, 600), seen: (Array.isArray(o.seen) ? o.seen : []).map(String), context: [b.compile(v, setupLib(), { audience: 'local', budget: 300, warnings: false }).text, premise && `Premise: ${premise}`].filter(Boolean).join('\n') },
        async q => (await llm.complete({ guard: { purpose: 'plan.cards' }, ...q, kind: 'plan', temperature: 0.9, maxTokens: 1500, signal: job.signal })).value, undefined,
        early => { job.early = { deck: typeof deck === 'string' ? deck : deck?.id, cards: early }; job.changed(); });
      job.result = { deck: typeof deck === 'string' ? deck : deck?.id, cards };
      job.setStage(`${cards.length} new cards`);
    }).snapshot(),
    'blueprint.templates': () => require('../core/storySetup.cjs').loadUser(app.getPath('userData')),
    'blueprint.saveTemplate': (/** @type {any} */ item) => require('../core/storySetup.cjs').saveUser(app.getPath('userData'), item, storySetupLibrary()),
    'blueprint.deleteTemplate': (/** @type {string} */ id) => require('../core/storySetup.cjs').removeUser(app.getPath('userData'), String(id)),
    'blueprint.check': (/** @type {any} */ bp, /** @type {string[]} */ touched) => require('../core/blueprint.cjs').check(bp, setupLib(), Array.isArray(touched) ? touched : []),
    // "What the AI sees" on the review step: the planner's section for both backends and the [START] block
    'blueprint.preview': (/** @type {any} */ bp) => {
      const b = require('../core/blueprint.cjs'); const lib = setupLib();
      const v = validBlueprint(bp);
      return { claude: b.compile(v, lib, { audience: 'claude' }), local: b.compile(v, lib, { audience: 'local' }), start: b.startBlock(v, lib, []), seeds: b.seeds(v, lib) };
    },
    'cast.save': (/** @type {any} */ sheet) => require('../builders/sheets.cjs').save(need(), sheet, templateLibrary()),
    // The figure beside the sheet, drawn without Unreal (ADR 110). Adults only, decided here
    'cast.figure': (/** @type {any} */ sheet) => require('../studio/figure.cjs').figureOf(sheet, templateLibrary()),
    // a poster for readers (ADR 120): what can stand on it, a preview, and the picture for the Art folder
    'cast.posterInfo': (/** @type {string} */ id) => {
      const n = need(), P = require('../core/poster.cjs'), sheet = require('../builders/sheets.cjs').get(n, String(id));
      if (!sheet) throw new Error('Save the character first.');
      return { parts: P.PARTS, looks: Object.entries(P.LOOKS).map(([k, l]) => ({ id: k, title: l.title })), minor: !require('../studio/pictures.cjs').adult(sheet),
        pictures: picturesOf(n, sheet).map(p => ({ file: p.file, label: p.kind === 'studio' ? `Studio: ${p.title}` : `Painted, ${path.basename(p.file, '.png')}` })) };
    },
    'cast.poster': async (/** @type {string} */ id, /** @type {any} */ o) => {
      const r = await posterOf(need(), id, o);
      return { fits: r.fits, url: `data:image/jpeg;base64,${require('electron').nativeImage.createFromBuffer(r.png).resize({ width: 840, quality: 'best' }).toJPEG(88).toString('base64')}` };
    },
    'cast.posterSave': async (/** @type {string} */ id, /** @type {any} */ o) => {
      const n = need(), r = await posterOf(n, id, o);
      if (!r.fits) throw new Error('Not everything fits on the poster. Leave something out.');
      const file = require('../comfy/art.cjs').freeName(n, 'Art/Posters', `${require('../core/novel.cjs').safeName(r.sheet.name)} poster`);
      n.writeRaw(file, r.png);
      // with a painted picture on it the poster names its model too, so it counts as an AI picture (KDP)
      n.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, kind: 'poster', character: r.sheet.name, title: 'Poster', from: r.from?.file, model: r.from?.model, license: r.from?.license, created: new Date().toISOString() }, null, 2) + '\n');
      return file;
    },
    'cast.delete': (/** @type {string} */ id) => require('../builders/sheets.cjs').remove(need(), id),
    'cast.preview': (/** @type {any} */ sheet, /** @type {number | null} */ chapter) => require('../builders/sheets.cjs').preview(need(), sheet, chapter == null ? null : Number(chapter), templateLibrary()),
    // "Fill from a description" (ADR 072): the answer is only proposed; the Cast view applies what the author takes
    'cast.describe': (/** @type {{ sheet: any, text: string, by: string }} */ o) => jobs.start('cast', async (/** @type {Job} */ job) => {
      need();
      const via = o.by === 'claude' ? 'claude' : 'local';
      job.setStage(`${via === 'claude' ? 'Claude' : o.by} is reading the description`);
      const ask = async (/** @type {any} */ q) => {
        if (q.explicit) await llm.assertPrivate(settings.get().ollamaHost, o.by);   // never a cloud model or another PC
        return (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.2, maxTokens: 2000,
          signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
      };
      job.result = await require('../builders/describe.cjs').describe(o.sheet, o.text, templateLibrary(), { by: via, ask, signal: job.signal });
      job.setStage('The description is sorted into the sheet. Take what you want.');
    }).snapshot(),
    // The novel's power system (M14, ADR 074)
    'powers.state': () => {
      const P = require('../builders/powers.cjs'), n = need();
      return { ...P.get(n), ...P.choices(templateLibrary(), require('../core/blueprint.cjs').load(n).blueprint, setupLib()) };
    },
    'powers.start': (/** @type {any} */ o) => require('../builders/powers.cjs').start(need(), { ids: (Array.isArray(o?.ids) ? o.ids : []).map(String), ladder: o?.ladder ? String(o.ladder) : undefined, replace: o?.replace === true }, templateLibrary()),
    'powers.save': (/** @type {any} */ system) => require('../builders/powers.cjs').save(need(), system),
    // Levels and loot (ADR 115): worked out here, kept in the power system
    'numbers.levels': (/** @type {any} */ leveling) => { const l = require('../core/levels.cjs'); return { kinds: l.KINDS, ...l.table(leveling || l.START) }; },
    'numbers.odds': (/** @type {any[]} */ entries, /** @type {number} */ tries) => require('../core/levels.cjs').odds(entries, tries),
    'numbers.roll': (/** @type {any[]} */ entries, /** @type {number} */ times) => require('../core/levels.cjs').roll(entries, times),
    // The novel's universe (M16, ADR 078)
    'world.state': () => {
      const lib = templateLibrary(), n = need(), bp = require('../core/blueprint.cjs').load(n).blueprint, pick = (/** @type {Map<string, any>} */ m, /** @type {(x: any) => string} */ more) => [...m.values()].map(x => ({ id: x.id, name: x.name, description: x.description, more: more(x) }));
      return { ...require('../world/store.cjs').list(n), laws: [...lib.laws.values()], celestial: [...lib.celestial.values()],
        cosmologies: pick(lib.cosmologies, c => c.layers.map((/** @type {any} */ l) => l.name).join(' · ')), presets: pick(lib.lawPresets, p => p.laws.map((/** @type {string} */ l) => lib.laws.get(l).name).join(' · ')),
        suggested: setupLib()?.byId.get(bp?.universe?.fromTemplate?.id)?.links?.cosmologies?.[0] || '' };
    },
    'world.start': (/** @type {any} */ o) => require('../world/store.cjs').start(need(), { cosmology: String(o?.cosmology), preset: String(o?.preset), world: String(o?.world || '') }, templateLibrary()),
    'world.add': (/** @type {any} */ o) => { const W = require('../world/store.cjs'), n = need(); const node = W.add(n, { parent: String(o?.parent), scale: String(o?.scale), name: String(o?.name || ''), ...(o?.template ? { template: String(o.template) } : {}), ...(o?.at ? { at: { lat: Number(o.at.lat), lon: Number(o.at.lon), km: Number(o.at.km) } } : {}) }); return { node, ...W.list(n) }; },
    'world.save': (/** @type {any} */ node) => { const n = need(), r = require('../world/store.cjs').save(n, node, templateLibrary()); canonPlaces(n); return r; },
    'world.remove': (/** @type {string} */ id) => { const W = require('../world/store.cjs'), n = need(); W.remove(n, String(id)); canonPlaces(n); return W.list(n); },
    'world.laws': (/** @type {string} */ id) => { const W = require('../world/store.cjs'); return W.lawsAt(W.list(need()).nodes, String(id), templateLibrary()); },
    // A star system with the author's planets on its orbits, or a galaxy (ADR 080)
    'world.space': (/** @type {string} */ id) => {
      const W = require('../world/store.cjs'), S = require('../world/space.cjs'), lib = templateLibrary(), { nodes } = W.list(need()), node = nodes.find(n => n.id === id), kids = nodes.filter(n => n.parent === id);
      if (!node || !['system', 'galaxy'].includes(node.scale)) throw new Error('This place is no longer there.');
      const star = lib.celestial.get(node.template) || lib.celestial.get(node.scale === 'system' ? 'yellow-dwarf' : 'spiral-galaxy');
      if (node.scale === 'galaxy') { const galaxy = S.make(node.generator, { seed: node.seed, type: star.id }); return { star, galaxy, rim: require('../world/travel.cjs').RIM(star.id), places: [...W.spots(kids)].flatMap(([k, i]) => (galaxy.places[i] ? [{ id: k, name: kids.find(x => x.id === k).name, at: galaxy.places[i] }] : [])) }; }
      const sys = S.make(node.generator, { seed: node.seed, star });
      return { star, system: { ...sys, ...S.settle(sys, kids.filter(k => k.scale === 'body'), lib) }, types: Object.fromEntries([...lib.celestial.values()].map(c => [c.id, { name: c.name, description: c.description, colour: c.colour }])) };
    },
    // A suggested planet becomes a place of the author's
    'world.keep': (/** @type {string} */ id, /** @type {number} */ slot) => {
      const W = require('../world/store.cjs'), S = require('../world/space.cjs'), lib = templateLibrary(), n = need(), { nodes } = W.list(n), node = nodes.find(x => x.id === id);
      if (node?.scale !== 'system') throw new Error('This place is no longer there.');
      const sys = S.make(node.generator, { seed: node.seed, star: lib.celestial.get(node.template) || lib.celestial.get('yellow-dwarf') });
      const o = S.settle(sys, nodes.filter(x => x.parent === id && x.scale === 'body'), lib).orbits.find((/** @type {any} */ x) => x.slot === slot);
      if (!o || o.body || o.type === 'asteroid-belt') throw new Error('This orbit is taken.');
      const made = W.add(n, { parent: id, scale: 'body', name: `${node.name} ${o.name}`, template: o.type, slot });
      return { node: made, ...W.list(n) };
    },
    // Peoples, towns and states; realms among the stars (ADR 082)
    'world.people': (/** @type {string} */ id) => { const n = need(); return require('../world/peoples.cjs').view(n, String(id), templateLibrary(), require('../builders/sheets.cjs').list(n).flatMap((/** @type {any} */ s) => (s.ancestry || []).map((/** @type {any} */ a) => a.race))).then((/** @type {any} */ v) => ({ ...v, inStory: require('../world/factions.cjs').list(n).filter(f => f.state?.place === String(id)).map(f => f.state.n) })); },
    // The main character's path (ADR 084)
    'path.view': () => pathView(),
    'path.save': (/** @type {any} */ p) => { require('../world/path.cjs').save(need(), { who: String(p?.who || ''), stops: Array.isArray(p?.stops) ? p.stops : [] }); canonPlaces(need()); return pathView(); },
    'world.known': (/** @type {number} */ upTo) => require('../world/known.cjs').known(need(), upTo),   // what readers know by then (ADR 138)
    // The offline map (ADR 086): the window makes the file, the author says where it goes
    'world.saveMap': /** @param {string} html @param {number} [upTo] */ async (html, upTo) => {
      const n = need();
      if (typeof html !== 'string' || !html.startsWith('<!DOCTYPE html>') || html.length > 200e6) throw new Error('The map could not be made.');
      const out = await saveDialog('Save the map', path.join(n.root, `${require('../core/novel.cjs').safeName(n.title())} map${upTo ? ` up to chapter ${Number(upTo)}` : ''}.html`), [{ name: 'Web page', extensions: ['html'] }]);
      if (!out) return null;
      fs.writeFileSync(out, html, 'utf8'); shell.showItemInFolder(out);
      return { file: path.basename(out), mb: Buffer.byteLength(html) / 1e6 };
    },
    // Maps as pages (ADR 087): saved as a file, or kept in the novel for the book
    'world.printSave': async (/** @type {{ kind: string, name: string, data: string }} */ o) => {
      const n = need(), svg = o?.kind === 'svg', data = svg ? Buffer.from(String(o.data), 'utf8') : book.pngOf(o?.data);
      if (svg && !String(o.data).startsWith('<svg')) throw new Error('The map could not be made.');
      const out = await saveDialog('Save the map', path.join(n.root, `${require('../core/novel.cjs').safeName(String(o.name || 'Map'))}.${svg ? 'svg' : 'png'}`), [svg ? { name: 'SVG', extensions: ['svg'] } : { name: 'PNG', extensions: ['png'] }]);
      if (!out) return null;
      fs.writeFileSync(out, data); shell.showItemInFolder(out);
      return path.basename(out);
    },
    'world.printBook': (/** @type {{ place: string, name: string, title: string, data: string }} */ o) => book.addMap(need(), { place: String(o?.place || ''), name: String(o?.name || ''), title: String(o?.title || ''), png: book.pngOf(o?.data) }),
    // Story ideas for a place (ADR 085)
    'world.ideas': (/** @type {string} */ id, /** @type {number} */ round) => require('../world/hooks.cjs').ideas(need(), String(id), Number(round) || 0, templateLibrary()),
    'world.wordIdeas': (/** @type {{ id: string, round: number, by: string }} */ o) => jobs.start('ideas', async (/** @type {Job} */ job) => {
      const n = need(), via = o.by === 'claude' ? 'claude' : 'local';
      job.setStage(`${via === 'claude' ? 'Claude' : o.by} is thinking about this place`);
      const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.8, maxTokens: 3000, onItem: q.onItem,
        signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
      job.result = { place: String(o.id), cards: await require('../world/hooks.cjs').worded(n, String(o.id), Number(o.round) || 0, templateLibrary(), { by: via, ask, signal: job.signal, onCards: cards => { job.early = { place: String(o.id), cards }; job.changed(); } }) };
      job.setStage('Ideas are ready. Keep the ones you like.');
    }).snapshot(),
    'world.ideaToRoadmap': (/** @type {any} */ idea) => {
      const n = need(), title = String(idea?.title || '').trim(), map = roadmap.normalize(n.load('roadmap.json', null));
      if (!title) throw new Error('Give the idea a title first.');
      map.nodes.push({ id: roadmap.newID('thread', title), kind: 'thread', title, summary: String(idea.text || '') });
      n.store('roadmap.json', map);
      return true;
    },
    // Region maps (ADR 081): made from the planet, or imported from Azgaar's Fantasy Map Generator
    'world.region': (/** @type {string} */ id) => require('../world/regions.cjs').view(need(), String(id), templateLibrary()),
    'world.keepTown': (/** @type {string} */ id, /** @type {number} */ key) => require('../world/regions.cjs').keep(need(), String(id), Number(key), templateLibrary()),
    'world.import': async (/** @type {string} */ id) => {
      const n = need(), r = await dialog.showOpenDialog(ctx.win, { title: 'A map from Azgaar’s Fantasy Map Generator (JSON, Full)', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
      const file = r.filePaths[0]; return r.canceled || !file ? null : require('../world/regions.cjs').importMap(n, String(id), file, templateLibrary());
    },
    // One planet from its seed (ADR 079): made in a worker, never stored
    'world.planet': async (/** @type {string} */ id) => {
      const W = require('../world/store.cjs'), P = require('../world/planet.cjs'), lib = templateLibrary(), { nodes } = W.list(need());
      const node = nodes.find(n => n.id === id), type = lib.celestial.get(node?.template);
      if (!node || node.scale !== 'body') throw new Error('This place is no longer there.');
      const input = P.inputOf(node, W.lawsAt(nodes, id, lib).laws, lib);
      if (!input) return { planet: null, why: `${type?.name || 'This'} has no ground to make a map of.` };
      const planet = await require('../world/planets.cjs').planet(node.generator, input), s = P.summary(planet, input.biomes);
      const { biomes, ...rest } = input;
      return { planet, input: rest, biomes: biomes.map(b => ({ id: b.id, name: b.name, description: b.description, colour: b.colour })), density: lib.energyDensity.map((/** @type {any} */ d) => ({ name: d.name, value: d.value })), disc: type?.params.shape === 'disc',
        summary: { water: s.water, biomes: s.biomes.map(b => ({ ...b, name: lib.biomes.get(b.id).name })) } };
    },
    // The novel's skill library (M14 item 10, ADR 075)
    'skills.library': () => require('../builders/skills.cjs').library(need(), templateLibrary()),
    'skills.use': () => { const n = need(); return require('../core/skillUse.cjs').skillUse(n, require('../builders/skills.cjs').library(n, templateLibrary()).skills); },
    'skills.save': (/** @type {any} */ skill) => require('../builders/skills.cjs').save(need(), skill, templateLibrary()),
    'skills.remove': (/** @type {string} */ id) => require('../builders/skills.cjs').remove(need(), String(id), templateLibrary()),
    'skills.suggest': (/** @type {{ sheet: any, by: string }} */ o) => jobs.start('skills', async (/** @type {Job} */ job) => {
      const n = need(), via = o.by === 'claude' ? 'claude' : 'local';
      job.setStage(`${via === 'claude' ? 'Claude' : o.by} is choosing among the skills that fit`);
      const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.7, maxTokens: 2500,
        signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
      job.result = await require('../builders/skillAdvice.cjs').suggest(n, o.sheet, templateLibrary(), { by: via, ask, signal: job.signal });
      job.setStage('Skills suggested. Plan the ones you like.');
    }).snapshot(),
    // "Import cast" (ADR 073): who the novel knows without a sheet, and draft sheets for those picked
    'cast.known': () => require('../builders/importCast.cjs').known(need(), templateLibrary()),
    'cast.import': (/** @type {any[]} */ picks) => require('../builders/importCast.cjs').make(need(), (Array.isArray(picks) ? picks : []).map(p => ({ name: String(p?.name), ...(p?.race ? { race: String(p.race) } : {}) })), templateLibrary()).length,
    'cast.newId': (/** @type {string} */ name) => require('../builders/sheets.cjs').newId(need(), name),
    // What the Cast view's pickers offer: names and the few fields they show, not the whole library
    'cast.library': () => {
      const l = templateLibrary();
      const pick = (/** @type {Map<string, any>} */ m, /** @type {(x: any) => any} */ f) => [...m.values()].map(f).sort((a, b) => a.name.localeCompare(b.name));
      return {
        races: pick(l.races, r => ({ id: r.id, name: r.name, family: r.family, statMods: r.statMods, colours: { skin: r.look.skin, eyes: r.look.eyes, hair: r.look.hair }, presets: Object.fromEntries(['male', 'female'].map(x => [x, (({ heightCm, weightKg, build, muscle, bodyFat }) => ({ heightCm, weightKg, build, muscle, bodyFat }))(r.presets[x])])) })),
        overlays: pick(l.overlays, o => ({ id: o.id, name: o.name })),
        traits: pick(l.traits, t => ({ id: t.id, name: t.name, kind: t.kind, category: t.category, description: t.description })),
        outfits: pick(l.outfits, o => ({ id: o.id, name: o.name, removable: o.removable })),
        skeletons: pick(l.skeletons, s => ({ id: s.id, name: s.name })),
        manaLayouts: pick(l.manaLayouts, m => ({ id: m.id, name: m.name })),
        parts: require('../studio/assets.cjs').partChoices(l.parts),
        relations: pick(l.relations, r => ({ id: r.id, name: r.name })),
        psychology: require('../builders/psych.cjs').forCast(l, setupLib().byId),
      };
    },
    // Cast psychology (ADR 059): advisory realism checks for one sheet, run on every change like blueprint.check
    'cast.checkPsych': (/** @type {any} */ sheet) => require('../builders/psych.cjs').checkPsych(sheet, templateLibrary()),
    // B5: what the writer gets, the empty Story Bible fields the profile fills, and the question for "Brainstorm this"
    'cast.portrayal': (/** @type {any} */ sheet) => require('../builders/psych.cjs').card(sheet, templateLibrary()),
    'cast.seedBible': (/** @type {string} */ id) => {
      const n = need();
      const s = n.load('setup.json', null);
      if (!s) throw new Error('Start planning first: the Story Bible is made there.');
      const sheet = require('../builders/sheets.cjs').get(n, id);
      const filled = require('../builders/psych.cjs').seedBible(s, sheet, templateLibrary(), planner);
      if (filled.length) { s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); }
      return filled;
    },
    'cast.brainstormCard': (/** @type {any} */ sheet, /** @type {string} */ part) => require('../builders/psych.cjs').brainstormCard(sheet, templateLibrary(), String(part)),
    'cast.resolve': (/** @type {string} */ id, /** @type {number | null} */ chapter) => require('../builders/sheets.cjs').resolve(need(), id, chapter == null ? null : Number(chapter), templateLibrary()),
    // The factions of the story (ADR 083)
    'factions.add': (/** @type {string} */ name) => require('../world/factions.cjs').add(need(), { name: String(name || '') }),
    'factions.save': (/** @type {any} */ f) => { require('../world/factions.cjs').save(need(), f); return true; },
    'factions.remove': (/** @type {string} */ id) => { require('../world/factions.cjs').remove(need(), String(id)); return true; },
    'factions.adopt': (/** @type {string} */ place, /** @type {number} */ k) => { const n = need(); return require('../world/peoples.cjs').view(n, String(place), templateLibrary()).then((/** @type {any} */ v) => require('../world/factions.cjs').adopt(n, v, String(place), Number(k))); },
  };
};
