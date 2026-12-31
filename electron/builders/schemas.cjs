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
 * MetaHuman Creator's body constraints (UE 5.9, read from get_body_constraints in the spike, ADR 050). Lengths and
 * circumferences are centimetres; Fat, Muscularity and Masculine/Feminine are about -2.7..2.7 with 0 = average.
 */
const METAHUMAN_BODY = ['Height', 'Chest', 'Bust Span', 'Underbust', 'Waist', 'Rise', 'Inseam', 'Hip', 'High Hip',
  'Neck Base', 'Neck', 'Thigh', 'Knee', 'Calf', 'Front Interscye Length', 'Upper Arm Length', 'Lower Arm Length', 'Bicep',
  'Elbow', 'Wrist', 'Neck to Waist', 'Across Shoulder', 'Shoulder Height', 'Shoulder to Apex', 'Neck Length', 'Forearm',
  'Hand Circumference', 'Fat', 'Muscularity', 'Masculine/Feminine'];
const MetaHumanName = z.string().refine(k => METAHUMAN_BODY.includes(k), { error: iss => `"${String(iss.input)}" is not a MetaHuman body constraint` });

/**
 * One body preset. `metahuman` holds MetaHuman body-constraint targets by their real names (METAHUMAN_BODY); muscle
 * and fat come from `muscle` and `bodyFat`, so presets leave Fat and Muscularity out. `makehuman` holds modifier values for the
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
  metahuman: z.record(MetaHumanName, z.number()).default({}),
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

/**
 * A novel's own power system (M14, ADR 074): the template's shape, but loose and with every text allowed to be empty,
 * because the author edits it line by line. `from` names the templates it was started from, `ladder` the one that gave the ranks.
 */
const FreeText = z.string().default('');
const FreeLines = z.array(z.string()).default([]);
const NovelPowerSystem = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  name: FreeText, summary: FreeText, feel: FreeLines,
  from: z.array(Id).default([]), ladder: Id.optional(),
  energy: z.array(z.looseObject({ id: Id, name: FreeText, sources: FreeLines, storage: FreeText, regeneration: FreeText, description: FreeText })).default([]),
  conduits: z.array(z.looseObject({ id: Id, name: FreeText, description: FreeText })).default([]),
  manaLayout: Id.optional(),
  ranks: z.array(z.looseObject({ id: Id, name: FreeText, order: z.number().int().min(0).default(0), description: FreeText, threshold: FreeText, powerScale: FreeText,
    lifespanFactor: z.number().positive().default(1), population: FreeText })).default([]),
  affinities: z.array(z.looseObject({ id: Id, name: FreeText, description: FreeText, opposes: z.array(Id).default([]),
    combines: z.array(z.looseObject({ with: Id, result: FreeText })).default([]) })).default([]),
  rules: z.array(z.looseObject({ id: Id, kind: z.enum(['hard', 'soft']).default('hard'), text: FreeText, checkHint: FreeText })).default([]),
  statLinks: z.array(z.looseObject({ stat: StatId, effect: FreeText })).default([]),
  growth: z.looseObject({ method: FreeText, bottlenecks: FreeLines, accelerators: FreeLines }).default({ method: '', bottlenecks: [], accelerators: [] }),
  costs: FreeLines, skillTypes: z.array(z.string()).default([]), storyHooks: FreeLines, pitfalls: FreeLines,
  // the numbers (ADR 115): what each level costs, and what drops how often
  leveling: z.looseObject({ kind: z.enum(['steady', 'power', 'growth']), first: z.number(), by: z.number(), cap: z.number().int() }).optional(),
  loot: z.array(z.looseObject({ id: Id, name: FreeText, entries: z.array(z.looseObject({ name: FreeText, weight: z.number().min(0).default(1) })).default([]) })).optional(),
  updatedAt: z.string().optional(),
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

/** The author's own skills of a novel, and ready-made ones they changed (M14, ADR 075). Loose like the novel's power system. */
const NovelSkill = z.looseObject({
  id: Id, name: Text, type: z.string().default('skill'), rank: z.string().default(''), affinities: z.array(Id).default([]),
  effect: FreeText, limits: FreeLines, cost: z.looseObject({ resource: FreeText, amount: FreeText }).optional(),
  prerequisites: z.looseObject({ stats: StatMap.default({}), traits: z.array(Id).default([]), skills: z.array(Id).default([]) }).default({ stats: {}, traits: [], skills: [] }),
  evolvesInto: z.array(Id).default([]), tags: z.array(z.string()).default([]),
});
const NovelSkillsFile = z.looseObject({ schemaVersion: z.literal(SCHEMA_VERSION), skills: z.array(NovelSkill).default([]) });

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

// Cast psychology on a sheet (ADR 059, B3): the chosen library items, slider values, an optional supernatural cause
// that explains an unrealistic mix, free-text profile parts (B4/B5 fill them) and dismissed checks. Loose like the sheet.
const PsychProfile = z.looseObject({
  ids: z.array(Id).default([]),                                   // chosen psychology.json items (any kind but dimension)
  dims: z.record(Id, z.number().min(0).max(100)).default({}),     // dimension id → 0–100
  cause: z.looseObject({ kind: z.enum(['natural', 'supernatural']).default('natural'), note: z.string().default('') }).optional(),
  text: z.record(z.string(), z.string()).default({}),             // profile parts in the author's words (snapshot, arc, speech …)
  dismissed: z.array(z.string()).default([]),                     // check ids the author waved off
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
  psych: PsychProfile.optional(),
  updatedAt: z.string().optional(),
});

/** The factions of the story, in one file (ADR 083). */
const FromTo = { fromChapter: z.number().int().positive().optional(), untilChapter: z.number().int().positive().optional() };
const Factions = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  factions: z.array(z.looseObject({
    id: Id,
    name: Text,
    kind: z.string().default(''),        // a polity or an organisation of population.json
    place: Id.optional(),                // a place of the universe
    state: z.looseObject({ place: Id, n: z.number().int().min(0) }).optional(),   // the generated state it began as
    seat: z.string().default(''),
    notes: z.string().default(''),
    members: z.array(z.looseObject({ who: Id, role: z.string().default(''), ...FromTo })).default([]),   // character sheets
    relations: z.array(z.looseObject({ to: Id, type: Id, strength: z.number().min(-5).max(5).default(0), ...FromTo })).default([]),
  })).default([]),
});

/** The main character's path (ADR 084). */
const StoryPath = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  who: z.string().default(''),           // a character sheet; empty: the main character
  stops: z.array(z.looseObject({
    id: Id,
    place: z.string().default(''),       // a place of the universe; empty: not picked yet
    from: z.number().int().positive().optional(), to: z.number().int().positive().optional(),   // chapters
    goal: z.string().default(''),
    method: z.string().default('foot'),  // how they got here from the stop before
    days: z.number().min(0).optional(),  // how long that takes in the story
    events: z.array(z.string()).default([]),   // entries of the roadmap
  })).default([]),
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
  without: z.array(Id).default([]),    // the parent's laws that don't hold here (ADR 078)
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),   // "seasons.tiltDeg": 40
  kind: z.string().optional(),         // a plane's kind: heaven, void …
  inhabitants: z.array(z.string()).default([]),
  links: z.array(z.looseObject({ to: Id, via: z.string(), twoWay: z.boolean().default(true) })).default([]),   // ways to other planes
  order: z.number().int().optional(),
  hooks: z.array(z.looseObject({ hook: Id, title: z.string(), text: z.string(), growth: z.string().default(''), risk: z.string().default(''), roadmap: z.boolean().optional() })).optional(),   // ideas the author kept (ADR 085)
  slot: z.number().int().optional(),   // the orbit of a kept planet (ADR 080), the number of a kept town (ADR 081), the spot in a galaxy (ADR 170)
  at: z.looseObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), km: z.number().min(100).max(5000) }).optional(),   // where a region is on its planet, and how wide
  edits: z.array(z.looseObject({ path: z.string(), value: z.unknown() })).default([]),
  canon: z.boolean().default(false),
  codexId: z.string().optional(),
  notes: z.string().default(''),
});

/** Every template file kind and its schema, so the loader and the test can validate by `kind`. */

// ---------------------------------------------------------------------------------------------------------------
// Story Setup Wizard library (ADR 057): resources/story-setup/*.json, strict like the templates above. Ids may use
// dots ("arc.tutorial") so an id says which kind it is. No open maps anywhere: {key, value} arrays instead, so the
// same schema can later constrain AI-proposed entries through structured output.
// ---------------------------------------------------------------------------------------------------------------

const SetupId = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, 'ids are lower-case words joined by dots or hyphens');
const KV = z.strictObject({ key: z.string().min(1), value: z.string() });
const Source = z.strictObject({ title: Text, url: z.url().optional() });
const Words = z.strictObject({
  min: z.number().int().nonnegative().optional(),
  max: z.number().int().positive().optional(),
  typical: z.number().int().positive().optional(),
});
const Slot = z.strictObject({
  key: z.string().min(1), label: Text,
  type: z.enum(['text', 'number', 'select', 'multiselect', 'ordered']),
  options: z.array(z.string()).optional(),
  labels: z.array(Text).optional(),        // what the author reads for each option (same order); the option is what is stored
  default: z.union([z.string(), z.number(), z.array(z.string())]).optional(),
  aiFill: z.boolean().default(true),      // may the brainstorm invent it when the author leaves it blank?
});
const Ai = z.strictObject({
  priority: z.number().int().min(0).max(100),             // higher goes into the prompt first
  mode: z.enum(['always', 'relevant', 'never']),
  snippet: z.string().max(400),                            // English; may contain {slotKey}
});
const Links = z.strictObject({
  modules: z.array(z.string()).default([]),               // workflow.md genre modules (M_*)
  lawPreset: z.string().optional(),                       // laws.json presets
  powerSystems: z.array(z.string()).default([]),          // power-systems.json
  cosmologies: z.array(z.string()).default([]),           // cosmologies.json
});
const Evidence = z.enum(['research', 'convention', 'proposal']);

const itemBase = {
  id: SetupId, version: z.number().int().min(1),
  name: z.string().min(1).max(60), summary: z.string().max(160), details: z.string().max(1500).default(''),
  evidence: Evidence, sources: z.array(Source).default([]),
  examples: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  genres: z.array(SetupId).default([]),                   // where it fits; empty = any
  words: Words.optional(),
  pros: z.array(z.string()).default([]), cons: z.array(z.string()).default([]),
  requires: z.array(z.string()).default([]),              // "tag:litrpg" or "id:genre.cultivation"
  excludes: z.array(z.string()).default([]),
  affinity: z.array(z.strictObject({ tag: z.string(), weight: z.number().min(-3).max(3) })).default([]),
  links: Links.optional(),
  source: z.enum(['library', 'user']).optional(),     // "user": the author's own template, saved in the novel (A16, ADR 058)
  seeds: z.array(z.strictObject({ field: z.string(), text: z.string().max(600) })).default([]),          // catalog fields
  listSeeds: z.array(z.strictObject({ list: z.string(), fields: z.array(KV) })).default([]),              // catalog lists
  slots: z.array(Slot).default([]),
  ai: Ai,
};
// feat: what this step can do; sign: how others notice it; share: how many get here; cost: what it takes (ADR 122)
const Tier = z.strictObject({ name: Text, sub: z.array(z.string()).default([]), feat: z.string().optional(), sign: z.string().optional(), share: z.string().optional(), cost: z.string().optional() });
const Beat = z.strictObject({ id: SetupId, name: Text, purpose: z.string(), at: z.number().min(0).max(1), optional: z.boolean().default(false) });
const Placement = z.strictObject({ from: z.number().min(0).max(1), to: z.number().min(0).max(1), typical: z.number().min(0).max(1) });

const StoryItem = z.discriminatedUnion('kind', [
  z.strictObject({ ...itemBase, kind: z.literal('genre'), parent: SetupId.optional(),
    group: z.enum(['system', 'power', 'fantasy', 'romance', 'sf', 'mystery']).optional(), endingTone: z.enum(['happy', 'bittersweet', 'ambiguous', 'tragic']).optional(), steps: z.array(SetupId).default([]),
    mode: z.enum(['portal-quest', 'immersive', 'intrusion', 'liminal']).optional() }),
  z.strictObject({ ...itemBase, kind: z.literal('system'), crunch: z.enum(['crunchy', 'balanced', 'light']) }),
  z.strictObject({ ...itemBase, kind: z.literal('ladder'), tiers: z.array(Tier).min(1), cap: z.enum(['hard', 'soft', 'open']), energy: z.string().optional() }),
  z.strictObject({ ...itemBase, kind: z.literal('arc'), words: Words, placement: Placement, repeatable: z.boolean().default(false),
    prereqs: z.array(z.string()).default([]), setsUp: z.array(z.string()).default([]), expands: z.boolean().default(false),
    // an arc that changes a person: which way (F3, ADR 174); {} fits every change
    anywhere: z.enum(['any', 'serious']).optional(), shift: z.strictObject({ warm: z.number(), kind: z.number(), trust: z.number(), bold: z.number() }).partial().optional() }),
  z.strictObject({ ...itemBase, kind: z.literal('universe'),
    scope: z.enum(['city', 'region', 'continent', 'planet', 'realms', 'hidden', 'multiverse', 'tower', 'dungeon', 'galaxy', 'vr', 'postapoc', 'academy', 'isekai']),
    worlds: z.number().int().min(1), regions: z.number().int().min(1), checklist: z.array(z.string()).default([]) }),
  z.strictObject({ ...itemBase, kind: z.literal('length'), words: Words, deep: z.boolean(), settings: Words, arcs: Words, wordsPerTier: Words.optional() }),
  z.strictObject({ ...itemBase, kind: z.literal('structure'), beats: z.array(Beat).min(3), fit: z.array(z.enum(['standalone', 'serial', 'track'])).min(1) }),
  z.strictObject({ ...itemBase, kind: z.literal('protagonist') }),
  z.strictObject({ ...itemBase, kind: z.literal('antagonist') }),
  z.strictObject({ ...itemBase, kind: z.literal('theme') }),
  z.strictObject({ ...itemBase, kind: z.literal('trope') }),
]);
const STORY_ITEM_KINDS = /** @type {const} */ (['genre', 'system', 'ladder', 'arc', 'universe', 'length', 'structure', 'protagonist', 'antagonist', 'theme', 'trope']);

/** Rule and step conditions in json-rules-engine's shape (ADR 057: our own small evaluator, no dependency).
 * @typedef {{ fact: string, op: 'eq'|'ne'|'lt'|'lte'|'gt'|'gte'|'in'|'nin'|'contains'|'containsAny'|'containsNone'|'exists', value?: string | number | boolean | string[] | undefined }} CondLeaf
 * @typedef {CondLeaf | { all: Cond[] } | { any: Cond[] } | { not: Cond }} Cond */
/** @type {z.ZodType<Cond>} */
const Cond = z.lazy(() => z.union([
  z.strictObject({ all: z.array(Cond).min(1) }),
  z.strictObject({ any: z.array(Cond).min(1) }),
  z.strictObject({ not: Cond }),
  z.strictObject({ fact: z.string().min(1),
    op: z.enum(['eq', 'ne', 'lt', 'lte', 'gt', 'gte', 'in', 'nin', 'contains', 'containsAny', 'containsNone', 'exists']),
    value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional() }),
]));

const StoryStep = z.strictObject({
  id: SetupId, order: z.number().int(), title: Text, intro: z.string().max(300),     // intro = the scripted line
  question: z.string(), pick: z.array(z.enum(STORY_ITEM_KINDS)),
  multi: z.boolean().default(false),
  group: z.string().default(''),           // the heading in the list of steps
  decks: z.array(z.string()).default([]),  // questions of resources/story-cards/ shown on this step (ADR 122)
  showIf: Cond.optional(), optional: z.boolean().default(false),
  slots: z.array(Slot).default([]),        // step-level choices with no card (heat, crossover type …); a key with a dot writes that Blueprint field
  nextLabel: Text,                                                                   // "Continue to Universe"
});
const StoryRule = z.strictObject({
  id: SetupId, version: z.number().int().min(1), evidence: Evidence, sources: z.array(Source).default([]),
  severity: z.enum(['info', 'warn', 'conflict', 'auto']),
  when: Cond, message: z.string().min(1).max(240), why: z.string().max(600),
  suggest: z.array(SetupId).default([]), set: z.array(KV).optional(), topics: z.array(z.string()).default([]),
});

/** File kinds in resources/story-setup/ and the item kinds each may hold. */
const STORY_FILE_KINDS = {
  genre: ['genre'], system: ['system'], ladder: ['ladder'], arc: ['arc'], universe: ['universe'], length: ['length'],
  structure: ['structure'], archetype: ['protagonist', 'antagonist'], trope: ['trope', 'theme'],
};
const StoryItemsFile = z.strictObject({ kind: z.enum(/** @type {[string, ...string[]]} */ (Object.keys(STORY_FILE_KINDS))), libraryVersion: z.number().int().min(1), items: z.array(StoryItem) });
const StoryStepsFile = z.strictObject({ kind: z.literal('step'), libraryVersion: z.number().int().min(1), items: z.array(StoryStep) });
const StoryRulesFile = z.strictObject({ kind: z.literal('rule'), libraryVersion: z.number().int().min(1), items: z.array(StoryRule) });

// The author's Blueprint (.margin/inkwright/blueprint.json): loose, so keys a newer Inkwright wrote survive.
/** A line of the Story Bible that a module asks for (ADR 171). `ask` completes the label: "Fate in the original: what happens to them …?" */
const BibleField = z.strictObject({
  id: SetupId, label: z.string().min(2).max(60).regex(/^[^:*_]+$/, 'a label has no colon and no * or _'), ask: z.string().min(5).max(160).regex(/\?$/, 'ask must be a question'),
  level: z.enum(['core', 'recommended', 'optional']),
  who: z.enum(['all', 'hero', 'others']).default('all'),      // lines about a person: whom they are for
  type: z.enum(['text', 'select']).default('text'), options: z.array(Text).optional(), start: z.string().optional(),
  secret: z.boolean().default(false),                          // written as "**Secret:**": no call that writes prose gets it
  tracked: z.boolean().default(false),                         // changes over the chapters (continuity.cjs)
  stateOnly: z.boolean().default(false),                       // lives only there, not in the bible
  writer: z.enum(['always', 'mentioned', 'never']),            // when the local writer gets it
  uses: z.enum(['power-system', 'skills', 'factions', 'universe']).optional(),   // the builder that already knows it
});
/** Extra sections for a genre or a trope (ADR 171): resources/story-bible/modules/. */
const BibleModule = z.strictObject({
  kind: z.literal('bible-module'), id: SetupId.regex(/^(?:bible|mine)\./, 'a module id starts with "bible."'), version: z.number().int().min(1), order: z.number().int(),
  title: Text, summary: z.string().min(1).max(200), activateIf: Cond.optional(),   // the author's own ("mine.") have none
  suggests: z.array(SetupId).default([]), conflictsWith: z.array(SetupId).default([]),
  uses: z.array(z.enum(['power-system', 'skills', 'factions', 'universe'])).default([]),
  person: z.array(BibleField).default([]),
  sections: z.array(z.strictObject({ id: SetupId, section: z.union([z.literal(2), z.literal(7), z.literal(8), z.literal(17)]), title: z.string().min(2).max(60).regex(/^[^*_()#]+$/, 'a title has no brackets, #, * or _'),
    level: z.enum(['core', 'recommended', 'optional']), uses: z.enum(['power-system', 'skills', 'factions', 'universe']).optional(),
    fields: z.array(BibleField).default([]), item: BibleField.optional() })).default([]),
  checks: z.array(z.strictObject({ id: SetupId, text: z.string().min(10).max(200) })).default([]),
});
const Ref = z.strictObject({ id: SetupId, version: z.number().int() });
const Pick = z.looseObject({ fromTemplate: Ref.nullable(), values: z.array(KV).default([]), mode: z.enum(['chosen', 'brainstorm']).default('chosen') });
/** One idea the author keeps. `auto`: the wizard suggested it and the author has not touched it yet. */
const Idea = z.looseObject({ id: z.string().optional(), title: z.string().min(1).max(300), text: z.string().max(2000).default(''), auto: z.boolean().optional() });
/** A person of the cast: a role from the library and one idea per question. */
const Member = z.looseObject({ uid: z.string(), role: z.string().default(''), name: z.string().min(1).max(120), side: z.enum(['ally', 'foe', 'other']).default('ally'), important: z.boolean().default(false), auto: z.boolean().optional(), parts: z.record(z.string(), z.array(Idea)).default({}) });
/** How somebody is at the start and at the end, when it turns and what sets it off; all of it optional (F3, ADR 174). */
const Change = z.looseObject({ start: z.array(Idea).optional(), end: z.array(Idea).optional(), cause: z.array(Idea).optional(), when: z.enum(['early', 'middle', 'late', 'gradual', 'none']).optional(),
  taps: z.record(z.string(), z.record(z.string(), z.number())).optional(), dismissed: z.boolean().optional() });
const Bar = z.number().int().min(-2).max(2).optional();
const Blueprint = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION), libraryHash: z.string(),
  status: z.enum(['draft', 'applied']), step: z.string(), updatedAt: z.string(),
  genres: z.array(z.looseObject({ fromTemplate: Ref, role: z.enum(['primary', 'secondary']) })).default([]),
  picks: z.array(z.looseObject({ step: z.string(), items: z.array(Pick) })).default([]),
  // start anywhere (ADR 174); missing in a setup from before, and then the library order holds
  begin: z.string().optional(), order: z.array(z.string()).optional(), answered: z.array(z.string()).optional(),
  suggested: z.array(z.string()).default([]),    // steps the wizard has filled with suggestions once; it never fills them again by itself (ADR 122)
  powerCost: z.enum(['no', 'effort', 'sometimes', 'always']).optional(),   // does power cost something here? open = nobody asks for a price (F5, ADR 174)
  mood: z.looseObject({ pace: Bar, light: Bar, danger: Bar, humour: Bar, first: z.enum(['character', 'plot', 'power']).optional() }).optional(),   // the bars of the feel the author moved (F6)
  basis: z.record(z.string(), z.array(z.string())).optional(),   // what the suggestions of a page rested on when it was filled (F4, ADR 174)
  ladder: z.looseObject({ fromTemplate: Ref.nullable(), tiers: z.array(Tier), cap: z.string(), costs: z.string().default('') }).nullable().default(null),
  structure: Ref.nullable().default(null),
  arcs: z.array(z.looseObject({ uid: z.string(), fromTemplate: Ref.nullable(), name: z.string(), words: z.number().int().positive(), note: z.string().default(''),
    parts: z.record(z.string(), z.array(Idea)).optional() })).default([]),     // where it happens, what happens, who presses, how it ends … (ADR 122)
  universe: z.looseObject({ fromTemplate: Ref.nullable(), worlds: z.number().int(), regions: z.number().int(), floors: z.number().int().default(0), note: z.string().default('') }).nullable().default(null),
  length: z.looseObject({ words: z.number().int().positive(), chapterWords: z.number().int().positive(), volumes: z.number().int().positive(), perWeek: z.number().optional() }),
  pov: z.number().int().min(1).default(1),
  cast: z.looseObject({ ages: z.enum(['adult', 'teen', 'mixed']).default('adult'), recurring: z.number().int().optional() }).default({ ages: 'adult' }),
  company: z.array(Member).default([]),        // the people around the hero (ADR 122)
  changes: z.record(z.string(), Change).optional(),   // by 'hero' or the uid in the company
  romance: z.looseObject({ heat: z.number().int().min(0).max(5).default(0), promise: z.string().default('none') }).default({ heat: 0, promise: 'none' }),
  endingTone: z.string().default('bittersweet'),
  endingBy: z.enum(['genre', 'author', 'open']).optional(),     // who decided the ending tone; missing = nobody did (before 1.8)
  people: z.array(Pick).default([]),
  tropes: z.array(z.looseObject({ fromTemplate: Ref, stance: z.enum(['want', 'avoid']) })).default([]),
  // story cards (ADR 112): what the author kept, question by question; the text is copied, so new decks change no story
  cards: z.array(z.looseObject({ deck: z.string(), items: z.array(Idea).max(100) })).default([]),
  unresolved: z.array(z.string()).default([]),
  dismissed: z.array(SetupId).default([]),
  spark: z.string().default(''),
  filled: z.array(z.string()).default([]),     // titles of the Story Bible fields the wizard filled when it was applied (A11)
});

// ---------------------------------------------------------------------------------------------------------------
// Cast psychology library (Part B, ADR 059): resources/templates/psychology.json. Real traits and conditions are
// described by what a reader would SEE (behaviour, speech, body), never as diagnoses; fiction-only types name their
// closest real patterns. Plausibility checks are advisory and use the Story Setup condition language (Cond).
const PSYCH_KINDS = /** @type {const} */ (['dimension', 'trait', 'condition', 'fiction', 'attachment', 'defence', 'stress']);
const Line = z.string().min(1).max(240);
const PsychItem = z.strictObject({
  id: Id, version: z.number().int().min(1),
  kind: z.enum(PSYCH_KINDS),
  name: z.string().min(1).max(60), aka: z.array(z.string()).default([]),
  realism: z.enum(['clinical', 'research-trait', 'folk', 'fiction']),     // what kind of thing it is
  summary: z.string().min(10).max(200),
  behaviour: z.array(Line).min(3),            // what you SEE them do: observable, plain English
  inner: z.array(Line).default([]),           // how it feels from inside (POV chapters)
  speech: z.array(Line).default([]),          // dialogue patterns, word choice, rhythm
  body: z.array(Line).default([]),            // body language, habits
  underStress: z.array(Line).default([]),
  inRelationships: z.array(Line).default([]),
  strengths: z.array(Line).default([]),       // every type gets real strengths, not only flaws
  growth: z.array(Line).default([]),          // realistic change over a story; what does NOT change quickly
  misconceptions: z.array(Line).default([]),  // common wrong portrayals to avoid
  portrayalNotes: z.string().max(600).default(''),
  onset: z.string().max(200).optional(),
  low: z.string().max(200).optional(),        // dimensions: what the low end looks like on the page
  high: z.string().max(200).optional(),       // dimensions: what the high end looks like on the page
  dims: z.array(z.strictObject({ dim: Id, lean: z.enum(['low', 'mid', 'high']) })).default([]),
  // advisory checks: `when` is a condition on psych facts (psych.ids, psych.dims.<id>, age …), evaluated like the
  // Story Setup rules; `why` is the one- or two-sentence reason the author reads
  conflicts: z.array(z.strictObject({ when: Cond, severity: z.enum(['info', 'warn']), why: z.string().min(10).max(300) })).default([]),
  realAnalogues: z.array(Id).default([]),     // fiction types: the closest real patterns
  evidence: Evidence, sources: z.array(Source).default([]),
  ai: Ai,
});
// Cross-item psychology checks (B3): cues are phrases found in the author's profile text (so "cured after one talk"
// can be checked); rules use psych facts only and say why in one or two sentences.
const PsychCue = z.strictObject({ id: Id, label: z.string().max(80), patterns: z.array(z.string().min(3)).min(1) });
const PsychRule = z.strictObject({
  id: Id, severity: z.enum(['info', 'warn']), when: Cond,
  message: z.string().min(10).max(160), why: z.string().min(10).max(300), suggest: z.array(z.string().max(160)).default([]),
  evidence: Evidence, sources: z.array(Source).default([]),
});
const PsychRulesFile = z.strictObject({ kind: z.literal('psych-rules'), libraryVersion: z.number().int().min(1), cues: z.array(PsychCue), rules: z.array(PsychRule) });
// Starting psychology for a Story Setup archetype (B4): the wizard shows it, the Cast's Psychology tab can apply it.
const PsychPreset = z.strictObject({ id: SetupId, ids: z.array(Id).min(1), dims: z.record(Id, z.number().min(0).max(100)).default({}), note: z.string().max(200).optional() });
const PsychPresetsFile = z.strictObject({ kind: z.literal('psych-presets'), libraryVersion: z.number().int().min(1), presets: z.array(PsychPreset) });
const PsychologyFile = z.strictObject({ kind: z.literal('psychology'), libraryVersion: z.number().int().min(1), items: z.array(PsychItem) });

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
  psychology: PsychologyFile,
  'psych-rules': PsychRulesFile,
  'psych-presets': PsychPresetsFile,
};

module.exports = {
  BodyPreset, NovelPowerSystem, NovelSkill, NovelSkillsFile,
  METAHUMAN_BODY,
  SetupId, StoryItem, StoryStep, StoryRule, Cond, StoryItemsFile, StoryStepsFile, StoryRulesFile, Blueprint, BibleModule,
  STORY_ITEM_KINDS, STORY_FILE_KINDS,
  SCHEMA_VERSION, STAT_IDS, PART_SLOTS, Id, StatId, StatMap, Effect,
  StatsFile, TraitsFile, PartsFile, AnatomyFile, RacesFile, PowerSystemsFile, SkillsFile, LawsFile,
  CosmologiesFile, SpaceFile, PopulationFile, HooksFile, OutfitsFile,
  Trait, Race, Overlay, RacePart, Organ, ManaLayout, PowerSystem, Skill, Law, Cosmology, Biome, SettlementTier,
  Polity, Organization, Hook, Outfit, CharacterSheet, WorldNode, Factions, StoryPath, Ancestry, SkillState,
  TEMPLATE_KINDS, PsychItem, PsychologyFile, PSYCH_KINDS, PsychProfile, PsychRule, PsychRulesFile, PsychPreset, PsychPresetsFile,
};
