// Schemas for the Cast Builder, the power systems and the Universe Builder (ADR 047). Two kinds of data use them:
// shipped templates in resources/templates/ (strict: a typo in a key is an error, so the test catches it) and the
// author's own data under .margin/inkwright/{cast,powers,world}/ (loose: keys a newer Inkwright wrote survive).
// Every stored file carries `schemaVersion`; a change to a shape needs a migration, a backup and a test (AGENTS.md 2).
const { z } = require('zod');

const SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------------------------------------------

/** Lower-case slug: letters, digits and hyphens. Ids are stable; names can change. */
const Id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lower-case words joined by hyphens');
const Text = z.string().min(1);
const Tags = z.array(Id).default([]);

/** The eight stats. Human baseline is 10 in each (author decision, 2026-12-15). */
const STAT_IDS = /** @type {const} */ (['STR', 'AGI', 'VIT', 'INT', 'WIS', 'PER', 'CHA', 'MAN']);
const StatId = z.enum(STAT_IDS);
/** A partial stat map: { STR: 2, AGI: -1 }. Used for modifiers and for absolute values. */
const StatMap = z.partialRecord(StatId, z.number());

/** A min/max pair, both inclusive. */
const Range = z.strictObject({ min: z.number(), max: z.number() }).refine(r => r.min <= r.max, 'min must not exceed max');

/**
 * One mechanical effect of a trait, handicap, overlay, law or skill. `text` is always required so a reader of the
 * Story Bible understands the effect without knowing the engine's vocabulary.
 */
const Effect = z.strictObject({
  type: z.enum(['stat', 'resist', 'weakness', 'immunity', 'sense', 'ability', 'rule', 'need', 'growth', 'social']),
  target: z.string().min(1).optional(),   // a stat id, an element, a damage type, a sense, a rule id …
  mode: z.enum(['add', 'mul', 'set']).optional(),
  value: z.number().optional(),
  condition: z.string().min(1).optional(), // "in direct sunlight", "below 25% health", "at night"
  text: Text,
});

// ---------------------------------------------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------------------------------------------

const StatDef = z.strictObject({
  id: StatId,
  name: Text,
  category: z.enum(['physical', 'mental', 'magical']),
  description: Text,
  governs: z.array(Text).min(1),
  examples: z.record(z.string(), Text), // "5": "a frail child", "10": "an average adult" …
});

const StatsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('stats'),
  baseline: z.literal(10),
  pointMeaning: Text,
  scale: z.array(z.strictObject({ value: z.number(), label: Text })).min(3),
  stats: z.array(StatDef).length(STAT_IDS.length),
  derived: z.array(z.strictObject({ id: Id, name: Text, formula: Text, description: Text })).default([]),
});

// ---------------------------------------------------------------------------------------------------------------
// Traits and handicaps
// ---------------------------------------------------------------------------------------------------------------

const TraitSource = z.enum(['race', 'bloodline', 'training', 'curse', 'blessing', 'injury', 'item', 'system',
  'innate', 'contract', 'experiment', 'age', 'environment', 'soul']);

const Trait = z.strictObject({
  id: Id,
  name: Text,
  kind: z.enum(['trait', 'handicap']),
  category: z.enum(['physical', 'mental', 'magical', 'social', 'sensory', 'survival', 'spiritual', 'combat']),
  description: Text,
  effects: z.array(Effect).min(1),
  sources: z.array(TraitSource).min(1),
  severity: z.number().int().min(1).max(5).optional(), // handicaps: 1 = nuisance, 5 = life-defining
  tags: Tags,
  conflictsWith: z.array(Id).default([]),
  storyUse: Text.optional(),
});

const TraitsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('traits'),
  traits: z.array(Trait).min(1),
});

// ---------------------------------------------------------------------------------------------------------------
// Bodies: presets, parts, anatomy
// ---------------------------------------------------------------------------------------------------------------

/**
 * One body preset. `metahuman` holds MetaHuman body-constraint targets (centimetres, by constraint name as the
 * MetaHuman Creator Python API lists them; checked on build day, ADR 050). `makehuman` holds modifier values for the
 * three.js fallback (MakeHuman modifier names, -1…1 or 0…1).
 */
const BodyPreset = z.strictObject({
  heightCm: z.number().positive(),
  weightKg: z.number().positive(),
  build: z.enum(['frail', 'slender', 'lean', 'average', 'athletic', 'stocky', 'heavy', 'massive']),
  muscle: z.number().min(0).max(1),
  bodyFat: z.number().min(0).max(1),
  proportions: z.strictObject({
    headScale: z.number().positive().default(1),
    shoulderWidth: z.number().positive().default(1),
    hipWidth: z.number().positive().default(1),
    legLength: z.number().positive().default(1),
    armLength: z.number().positive().default(1),
    neckLength: z.number().positive().default(1),
    handSize: z.number().positive().default(1),
    footSize: z.number().positive().default(1),
  }),
  face: z.array(Text).default([]),
  metahuman: z.record(z.string(), z.number()).default({}),
  makehuman: z.record(z.string(), z.number()).default({}),
});

const PART_SLOTS = /** @type {const} */ (['ears', 'horns', 'tail', 'wings', 'skin', 'fur', 'eyes', 'teeth', 'hair',
  'hands', 'feet', 'legs', 'lower-body', 'arms', 'head', 'back', 'glow', 'extra']);

const RacePart = z.strictObject({
  id: Id,
  name: Text,
  slot: z.enum(PART_SLOTS),
  description: Text,
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  bones: z.array(Text).default([]), // extra bones the part brings, parented to the base skeleton
  unreal: z.strictObject({
    method: z.enum(['skeletal-attachment', 'static-attachment', 'groom', 'material-layer', 'morph', 'custom-body']),
    socket: Text.optional(),
    notes: Text.optional(),
  }),
  threejs: z.strictObject({
    method: z.enum(['attachment', 'morph', 'material-layer', 'custom-body']),
    makehumanTarget: Text.optional(),
  }),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

const Organ = z.strictObject({
  id: Id,
  name: Text,
  system: z.enum(['circulatory', 'respiratory', 'digestive', 'nervous', 'skeletal', 'muscular', 'endocrine',
    'immune', 'reproductive', 'sensory', 'integumentary', 'magical', 'spiritual', 'elemental']),
  description: Text,
  defaultCount: z.number().int().min(0),
  location: Text,
  fantastical: z.boolean(),
  effectsWhenPresent: z.array(Effect).default([]),
  effectsWhenDamaged: z.array(Effect).default([]),
  typicalFor: z.array(Id).default([]), // race ids
});

const SkeletonVariant = z.strictObject({
  id: Id,
  name: Text,
  description: Text,
  changes: z.array(Text).min(1),
  effects: z.array(Effect).default([]),
  typicalFor: z.array(Id).default([]),
});

const ChannelNode = z.strictObject({
  id: Id,
  name: Text,
  region: z.enum(['head', 'neck', 'chest', 'abdomen', 'pelvis', 'back', 'left-arm', 'right-arm', 'left-hand',
    'right-hand', 'left-leg', 'right-leg', 'left-foot', 'right-foot', 'core', 'soul', 'tail', 'wings', 'horns']),
  // Position on a unit body: x across (-1 left … 1 right), y up (0 feet … 1 crown), z front (+) / back (-).
  at: z.strictObject({ x: z.number().min(-1).max(1), y: z.number().min(0).max(1.4), z: z.number().min(-1).max(1) }),
  role: z.enum(['core', 'gate', 'junction', 'outlet', 'reservoir', 'anchor']),
  description: Text,
});

const ManaLayout = z.strictObject({
  id: Id,
  name: Text,
  powerSystem: Id,
  description: Text,
  nodes: z.array(ChannelNode).min(1),
  channels: z.array(z.strictObject({
    id: Id, from: Id, to: Id, name: Text.optional(), width: z.number().min(0).max(1).default(0.5),
  })),
  conditions: z.array(z.strictObject({ id: Id, name: Text, description: Text, effects: z.array(Effect).min(1) })).default([]),
});

const AnatomyFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('anatomy'),
  organs: z.array(Organ).min(1),
  skeletons: z.array(SkeletonVariant).min(1),
  manaLayouts: z.array(ManaLayout).min(1),
});

const PartsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('parts'),
  parts: z.array(RacePart).min(1),
});

// ---------------------------------------------------------------------------------------------------------------
// Races and overlays
// ---------------------------------------------------------------------------------------------------------------

const Race = z.strictObject({
  id: Id,
  name: Text,
  aliases: z.array(Text).default([]),
  family: z.enum(['human', 'elven', 'dwarven', 'small-folk', 'goblinoid', 'orcish', 'giant', 'beastkin', 'draconic',
    'reptilian', 'aquatic', 'avian', 'hybrid-body', 'fey', 'plant', 'celestial', 'fiendish', 'undead', 'construct',
    'elemental', 'insectoid', 'ooze', 'spirit']),
  description: Text,
  sizeClass: z.enum(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']),
  lifespan: z.strictObject({ adultAt: z.number().nonnegative(), typical: z.number().positive(), max: z.number().positive() }),
  presets: z.strictObject({ male: BodyPreset, female: BodyPreset }),
  look: z.strictObject({
    skin: z.array(Text).min(1),
    hair: z.array(Text).min(1),
    eyes: z.array(Text).min(1),
    iconic: z.array(Text).min(1),
  }),
  parts: z.array(Id).default([]),
  anatomy: z.strictObject({
    skeleton: Id.default('standard'),
    organs: z.array(z.strictObject({ id: Id, count: z.number().int().min(0) })).default([]),
    manaLayout: Id.optional(),
  }),
  statMods: StatMap,
  traits: z.array(Id).default([]),
  handicaps: z.array(Id).default([]),
  habitats: z.array(Id).min(1), // biome ids
  affinities: z.array(Id).default([]), // affinity ids from the power systems
  diet: Text,
  society: Text,
  naming: Text,
  storyHooks: z.array(Text).min(1),
  render: z.strictObject({
    metahuman: z.enum(['native', 'parts', 'custom-body', 'not-supported']),
    notes: Text,
  }),
});

const Overlay = z.strictObject({
  id: Id,
  name: Text,
  description: Text,
  appliesTo: z.union([z.literal('any'), z.array(Id).min(1)]),
  statMods: StatMap,
  traits: z.array(Id).default([]),
  handicaps: z.array(Id).default([]),
  partsAdd: z.array(Id).default([]),
  partsRemove: z.array(Id).default([]),
  look: z.array(Text).default([]),
  organs: z.array(z.strictObject({ id: Id, count: z.number().int().min(0) })).default([]),
  lifespan: z.strictObject({ factor: z.number().positive().optional(), ageless: z.boolean().optional() }).default({}),
  howAcquired: Text,
  storyHooks: z.array(Text).min(1),
});

const RacesFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('races'),
  races: z.array(Race).min(1),
  overlays: z.array(Overlay).default([]),
});

// ---------------------------------------------------------------------------------------------------------------
// Power systems and skills
// ---------------------------------------------------------------------------------------------------------------

const Rank = z.strictObject({
  id: Id,
  name: Text,
  order: z.number().int().min(0),
  description: Text,
  threshold: Text,          // what it takes to reach it
  powerScale: Text,         // what someone at this rank can do
  lifespanFactor: z.number().positive().default(1),
  population: Text.optional(), // how rare: "1 in 10", "a handful per continent"
});

const PowerSystem = z.strictObject({
  id: Id,
  name: Text,
  summary: Text,
  feel: z.array(Text).min(1),           // tone words: "scholarly", "brutal", "mystical"
  energy: z.array(z.strictObject({
    id: Id, name: Text, sources: z.array(Text).min(1), storage: Text, regeneration: Text, description: Text,
  })).min(1),
  conduits: z.array(z.strictObject({ id: Id, name: Text, description: Text })).default([]),
  manaLayout: Id.optional(),
  ranks: z.array(Rank).min(2),
  affinities: z.array(z.strictObject({
    id: Id, name: Text, description: Text, opposes: z.array(Id).default([]),
    combines: z.array(z.strictObject({ with: Id, result: Text })).default([]),
  })).default([]),
  rules: z.array(z.strictObject({ id: Id, kind: z.enum(['hard', 'soft']), text: Text, checkHint: Text.optional() })).min(1),
  statLinks: z.array(z.strictObject({ stat: StatId, effect: Text })).min(1),
  growth: z.strictObject({ method: Text, bottlenecks: z.array(Text).min(1), accelerators: z.array(Text).default([]) }),
  costs: z.array(Text).min(1),
  skillTypes: z.array(z.enum(['spell', 'technique', 'passive', 'skill', 'ritual', 'art', 'manual', 'inscription',
    'contract', 'recipe', 'blessing', 'discipline', 'device', 'bloodline-power'])).min(1),
  combinesWellWith: z.array(Id).default([]),
  storyHooks: z.array(Text).min(1),
  pitfalls: z.array(Text).min(1),
});

const PowerSystemsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('power-systems'),
  systems: z.array(PowerSystem).min(1),
});

const Skill = z.strictObject({
  id: Id,
  name: Text,
  type: z.enum(['spell', 'technique', 'passive', 'skill', 'ritual', 'art', 'manual', 'inscription', 'contract',
    'recipe', 'blessing', 'discipline', 'device', 'bloodline-power']),
  rank: Id,                                 // a rank id of the skill's power system
  affinities: z.array(Id).default([]),
  cost: z.strictObject({ resource: Text, amount: Text }).optional(),
  castTime: Text.optional(),
  cooldown: Text.optional(),
  range: Text.optional(),
  duration: Text.optional(),
  effect: Text,
  limits: z.array(Text).default([]),
  prerequisites: z.strictObject({
    stats: StatMap.default({}),
    traits: z.array(Id).default([]),
    skills: z.array(Id).default([]),
  }).default({ stats: {}, traits: [], skills: [] }),
  sources: z.array(z.enum(['training', 'mentor', 'bloodline', 'system', 'item', 'contract', 'divine', 'discovery',
    'manual', 'academy', 'sect', 'guild', 'awakening', 'experiment'])).min(1),
  evolvesInto: z.array(Id).default([]),
  tags: Tags,
});

const SkillsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('skills'),
  system: Id,
  skills: z.array(Skill).min(1),
});

// ---------------------------------------------------------------------------------------------------------------
// World: laws, cosmologies, space, planets, biomes, population, politics
// ---------------------------------------------------------------------------------------------------------------

const Law = z.strictObject({
  id: Id,
  name: Text,
  category: z.enum(['physical', 'metaphysical', 'magical', 'temporal', 'soul', 'divine', 'life', 'spatial']),
  statement: Text,
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  consequences: z.array(Text).min(1),
  checkHint: Text.optional(),
});

const LawPreset = z.strictObject({
  id: Id, name: Text, description: Text, laws: z.array(Id).min(1),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
});

const LawsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('laws'),
  laws: z.array(Law).min(1),
  presets: z.array(LawPreset).min(1),
});

const Cosmology = z.strictObject({
  id: Id,
  name: Text,
  description: Text,
  layers: z.array(z.strictObject({
    id: Id, name: Text, kind: z.enum(['material', 'plane', 'realm', 'dimension', 'heaven', 'hell', 'underworld',
      'dream', 'void', 'pocket', 'floor', 'mirror']),
    description: Text, laws: z.array(Id).default([]), inhabitants: z.array(Text).default([]),
  })).min(1),
  connections: z.array(z.strictObject({ from: Id, to: Id, via: Text, twoWay: z.boolean().default(true) })).default([]),
  fitsPowerSystems: z.array(Id).default([]),
  storyHooks: z.array(Text).min(1),
});

const CosmologiesFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('cosmologies'),
  cosmologies: z.array(Cosmology).min(1),
});

const Biome = z.strictObject({
  id: Id,
  name: Text,
  description: Text,
  temperature: z.enum(['frozen', 'cold', 'temperate', 'warm', 'hot', 'any']),
  moisture: z.enum(['arid', 'dry', 'moderate', 'wet', 'saturated', 'any']),
  elevation: z.enum(['deep-water', 'shallow-water', 'lowland', 'upland', 'mountain', 'underground', 'any']),
  habitability: z.number().min(0).max(1),
  resources: z.array(Text).min(1),
  dangers: z.array(Text).min(1),
  colour: z.string().regex(/^#[0-9a-f]{6}$/),
  magical: z.boolean().default(false),
});

const CelestialType = z.strictObject({
  id: Id,
  name: Text,
  kind: z.enum(['star', 'planet', 'moon', 'belt', 'station', 'anomaly', 'galaxy', 'nebula', 'remnant']),
  description: Text,
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  habitable: z.boolean(),
  colour: z.string().regex(/^#[0-9a-f]{6}$/),
  frequency: z.enum(['common', 'uncommon', 'rare', 'unique']),
});

const SpaceFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('space'),
  biomes: z.array(Biome).min(1),
  celestial: z.array(CelestialType).min(1),
  energyDensity: z.array(z.strictObject({ id: Id, name: Text, value: z.number().min(0), description: Text, effects: z.array(Text).min(1) })).min(3),
});

const SettlementTier = z.strictObject({
  id: Id,
  name: Text,
  population: Range,
  description: Text,
  buildings: z.array(Text).min(1),
  institutions: z.array(Text).min(1),
  rulers: z.array(Text).min(1),
  districts: z.array(Text).default([]),
  economy: z.array(Text).min(1),
  defences: Text,
  perRegion: Text,
  storyHooks: z.array(Text).min(1),
});

const Polity = z.strictObject({
  id: Id,
  name: Text,
  scale: z.enum(['local', 'regional', 'continental', 'planetary', 'system', 'galactic', 'multiversal']),
  government: Text,
  description: Text,
  titles: z.array(Text).min(1),
  institutions: z.array(Text).min(1),
  typicalSize: Text,
  stability: z.array(Text).min(1),
  tensions: z.array(Text).min(1),
  storyHooks: z.array(Text).min(1),
});

const Organization = z.strictObject({
  id: Id,
  name: Text,
  type: z.enum(['guild', 'order', 'sect', 'academy', 'church', 'company', 'crime', 'military', 'secret', 'clan', 'cult']),
  description: Text,
  ranks: z.array(Text).min(2),
  offers: z.array(Text).min(1),
  demands: z.array(Text).min(1),
  storyHooks: z.array(Text).min(1),
});

const PopulationFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('population'),
  settlements: z.array(SettlementTier).min(1),
  polities: z.array(Polity).min(1),
  organizations: z.array(Organization).min(1),
  relations: z.array(z.strictObject({ id: Id, name: Text, between: z.enum(['people', 'factions', 'both']), description: Text, opposite: Id.optional() })).min(1),
});

const Hook = z.strictObject({
  id: Id,
  name: Text,
  scale: z.enum(['personal', 'local', 'regional', 'world', 'cosmic']),
  premise: Text,
  needs: z.array(Text).default([]),    // what must exist in the world for it to fit
  growth: Text,                        // what the MC can gain
  risk: Text,
  fitsPowerSystems: z.array(Id).default([]),
  tags: Tags,
});

const HooksFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('hooks'),
  hooks: z.array(Hook).min(1),
});

const Outfit = z.strictObject({
  id: Id,
  name: Text,
  style: z.enum(['commoner', 'noble', 'military', 'adventurer', 'clerical', 'scholarly', 'nomadic', 'urban',
    'tribal', 'royal', 'criminal', 'sci-fi', 'ceremonial', 'base-layer']),
  coverage: z.enum(['base', 'light', 'full', 'armoured']),
  pieces: z.array(Text).min(1),
  materials: z.array(Text).min(1),
  description: Text,
  removable: z.boolean(), // the base layer is never removable (author decision, 2026-12-15)
  fitsParts: z.array(Text).default([]), // notes for tails, wings, extra arms …
});

const OutfitsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  kind: z.literal('outfits'),
  outfits: z.array(Outfit).min(1),
});

// ---------------------------------------------------------------------------------------------------------------
// The author's data (loose objects: forward-compatible)
// ---------------------------------------------------------------------------------------------------------------

/** One source in a hybrid or chimera body. A plain race has one ancestry entry with share 1 and no regions. */
const Ancestry = z.looseObject({
  race: Id,
  share: z.number().min(0).max(1),
  regions: z.array(z.enum(['head', 'face', 'torso', 'arms', 'hands', 'legs', 'feet', 'skin', 'tail', 'wings', 'eyes',
    'ears', 'horns', 'organs', 'blood', 'bones', 'channels'])).default([]),
});

const SkillState = z.looseObject({
  skill: Id,
  status: z.enum(['known', 'learning', 'planned', 'locked', 'lost']),
  fromChapter: z.number().int().min(0).optional(),
  untilChapter: z.number().int().min(0).optional(),
  level: z.union([z.number(), z.string()]).optional(),
  note: z.string().optional(),
});

const CharacterSheet = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: Id,
  name: Text,
  aliases: z.array(z.string()).default([]),
  codexId: z.string().optional(),
  role: z.string().default(''),
  age: z.number().nonnegative().optional(), // numeric age is what the minor gate reads (ADR 005)
  sex: z.enum(['male', 'female', 'other']).default('other'),
  ancestry: z.array(Ancestry).min(1),
  soul: z.looseObject({ race: Id.nullable().optional(), note: z.string().optional() }).optional(), // chimeras: mental stats
  integration: z.number().min(0).max(1).default(0), // chimeras: body/soul integration (the ledger can set it per chapter)
  overlays: z.array(Id).default([]),
  body: BodyPreset.partial().default({}),
  parts: z.array(Id).default([]),
  look: z.looseObject({}).default({}),
  outfit: Id.default('base-layer'),
  anatomy: z.looseObject({
    skeleton: Id.default('standard'),
    organs: z.array(z.looseObject({ id: Id, count: z.number().int().min(0), note: z.string().optional() })).default([]),
    manaLayout: Id.optional(),
    channels: z.array(z.looseObject({ id: Id, width: z.number().min(0).max(1).optional(), state: z.string().optional() })).default([]),
  }).default({ skeleton: 'standard', organs: [], channels: [] }),
  statsBase: StatMap.default({}),       // author's manual adjustments on top of ancestry + overlays
  traits: z.array(Id).default([]),
  handicaps: z.array(Id).default([]),
  powerSystem: Id.optional(),
  rank: Id.optional(),
  affinities: z.array(Id).default([]),
  skills: z.array(SkillState).default([]),
  relations: z.array(z.looseObject({ to: Id, type: Id, strength: z.number().min(-5).max(5).default(0), fromChapter: z.number().int().optional() })).default([]),
  notes: z.string().default(''),
  updatedAt: z.string().optional(),
});

const WorldNode = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: Id,
  parent: Id.nullable(),
  scale: z.enum(['universe', 'plane', 'galaxy', 'sector', 'system', 'body', 'region', 'settlement', 'site']),
  name: Text,
  seed: z.number().int(),
  generator: z.string(),               // generator id + version, so a regenerate gives the same result
  template: Id.optional(),
  laws: z.array(Id).default([]),       // overrides on top of the parent's
  edits: z.array(z.looseObject({ path: z.string(), value: z.unknown() })).default([]),
  canon: z.boolean().default(false),
  codexId: z.string().optional(),
  notes: z.string().default(''),
});

/** Every template file kind and its schema, so the loader and the test can validate by `kind`. */
const TEMPLATE_KINDS = {
  stats: StatsFile,
  traits: TraitsFile,
  parts: PartsFile,
  anatomy: AnatomyFile,
  races: RacesFile,
  'power-systems': PowerSystemsFile,
  skills: SkillsFile,
  laws: LawsFile,
  cosmologies: CosmologiesFile,
  space: SpaceFile,
  population: PopulationFile,
  hooks: HooksFile,
  outfits: OutfitsFile,
};

module.exports = {
  SCHEMA_VERSION, STAT_IDS, PART_SLOTS, Id, StatId, StatMap, Effect,
  StatsFile, TraitsFile, PartsFile, AnatomyFile, RacesFile, PowerSystemsFile, SkillsFile, LawsFile,
  CosmologiesFile, SpaceFile, PopulationFile, HooksFile, OutfitsFile,
  Trait, Race, Overlay, RacePart, Organ, ManaLayout, PowerSystem, Skill, Law, Cosmology, Biome, SettlementTier,
  Polity, Organization, Hook, Outfit, CharacterSheet, WorldNode, Ancestry, SkillState,
  TEMPLATE_KINDS,
};
