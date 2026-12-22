// A small map in the shape that Azgaar's Fantasy Map Generator exports (field names from src/services/io/export-json.ts and
// docs/architecture/data-model.md of that project, read on 23 Dec 2026). Built here: no exported map of someone else is stored.
const BIOMES = ['Marine', 'Hot desert', 'Cold desert', 'Savanna', 'Grassland', 'Tropical seasonal forest', 'Temperate deciduous forest', 'Tropical rainforest', 'Temperate rainforest', 'Taiga', 'Tundra', 'Glacier', 'Wetland'];

/** `full`: today's export. `older`: the data under `cells`, biomes as columns. `minimal`: the export without land. @param {'full' | 'older' | 'minimal'} shape */
export function azgaarMap(shape = 'full') {
  const width = 600, height = 400, cells = [];
  for (let y = 0; y < 40; y++) for (let x = 0; x < 60; x++) {
    const px = x * 10 + 5 + ((x * 7 + y * 13) % 5) - 2, py = y * 10 + 5 + ((x * 11 + y * 3) % 5) - 2, d = Math.hypot((px - 300) / 260, (py - 200) / 170), h = Math.max(0, Math.round(20 + (1 - d) * 60));
    cells.push({ i: cells.length, v: [], c: [], p: [px, py], g: 0, h, area: 100, f: 1, t: 1, haven: 0, harbor: 0, fl: 3, r: 0, conf: 0, biome: h < 20 ? 0 : px < 300 ? 6 : 1, koppen: null, s: 1, pop: 1, culture: 1, burg: 0, state: h < 20 ? 0 : px < 300 ? 1 : 3, religion: 0, province: 0, newField: { any: 'thing' } });
  }
  const at = (x, y) => cells[Math.floor(y / 10) * 60 + Math.floor(x / 10)].i;
  const burgs = [0, { i: 1, cell: at(200, 200), x: 200, y: 200, state: 1, culture: 1, name: 'Vellmark', capital: 1, port: 0, population: 24.5, type: 'Generic', group: 'capital' },
    { i: 2, cell: at(420, 210), x: 420.4, y: 210.2, state: 3, culture: 1, name: 'Dry Ostra', capital: 1, port: 2, population: 4.2 }, { i: 3, name: 'Gone', x: 210, y: 210, state: 1, population: 9, removed: true }, { i: 4, name: '<b>Small</b> Hythe', x: 230, y: 260, state: 1, capital: 0, port: 0, population: 0.3 }];
  const states = [{ i: 0, name: 'Neutrals' }, { i: 1, name: 'Vell', fullName: 'Kingdom of Vell', formName: 'Kingdom', color: '#aa3355', capital: 1, diplomacy: ['x', 'x', 'x', 'Enemy'] }, { i: 2, name: 'Old', removed: true }, { i: 3, name: 'Ostra', fullName: 'Ostran Republic', formName: 'Republic', color: 'url(#hatch)', capital: 2 }];
  const rivers = [{ i: 1, source: at(300, 200), mouth: at(300, 330), width: 2, name: 'Vellwater', cells: [at(300, 200), at(300, 230), at(300, 260), at(300, 330), -1] }], routes = [{ i: 0, group: 'roads', feature: 1, points: [[200, 200, 1], [300, 205, 2], [420, 210, 3]] }, { i: 1, group: 'trails', points: [[200, 200, 1], [230, 260, 4]] }, { i: 2, group: 'searoutes', points: [[10, 10, 0], [20, 390, 0]] }];
  const info = { version: '1.140.0', mapName: 'Vellmere', width, height, seed: '1' }, settings = { distanceUnit: 'mi', distanceScale: 3, populationRate: 1000, urbanization: 1 };
  const pack = { ...(shape === 'minimal' ? {} : { cells, vertices: [] }), biomes: BIOMES.map((name, i) => ({ i, name, color: '#000000' })), burgs, states, rivers, routes, markers: [{ i: 0 }], zones: null };
  if (shape === 'older') { const { biomes, ...rest } = pack; return { info, settings, coords: {}, cells: rest, biomes: { i: biomes.map(b => b.i), name: biomes.map(b => b.name) }, notes: [], nameBases: [] }; }
  return { info, settings, mapCoordinates: { latN: 50 }, pack, nameBases: [] };
}
