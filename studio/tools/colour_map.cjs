// Builds resources/studio/metahuman-colours.json (M15 PR 14): where each skin and eye colour word of races.json
// sits on MetaHuman Creator's skin-tone and iris palettes (u, v in 0..1), and which words fall outside them.
// The palettes are Epic's textures, so they are never committed: export them from Studio first with
// studio/tools/export_palettes.py, then run
//   node studio/tools/colour_map.cjs <Studio>/Saved/palettes resources/studio/metahuman-colours.json
// Palette axes (checked against the defaults, ADR 050): skin u = light → dark, v = warm → neutral undertone;
// iris u = blue/grey → green → brown, v = dark → light.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/** Minimal PNG reader: 8-bit RGB or RGBA, not interlaced (what Unreal's PNG exporter writes). @param {Buffer} buf */
function readPng(buf) {
  let pos = 8, width = 0, height = 0, channels = 0;
  /** @type {Buffer[]} */ const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit, non-interlaced PNGs');
      channels = { 2: 3, 6: 4 }[data[9]] || 0;
      if (!channels) throw new Error('only RGB or RGBA PNGs');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0, b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= channels && y ? out[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      out[y * stride + x] = (row[x] + pred) & 255;
    }
  }
  return { width, height, at: (/** @type {number} */ x, /** @type {number} */ y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)] };
}

/** sRGB 0..255 → CIE Lab. @param {number[]} rgb */
function lab([r, g, b]) {
  const lin = (/** @type {number} */ c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (/** @type {number} */ t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const X = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), Z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const hex = (/** @type {string} */ h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// What each word looks like (sRGB). Words that are not one colour (fur, scales, glowing, translucent…) are left out:
// those races keep the default tone and get their look from parts and material layers (PR 15).
const SKIN = {
  porcelain: '#f3d9c8', alabaster: '#f2e0d2', pale: '#ebcdb8', fair: '#e8c1a6', 'radiant fair': '#eec9ae', pearl: '#ede0d4',
  'pearl white': '#efe3d8', 'birch white': '#e9e2d6', 'cloud white': '#f4f4f6', white: '#f2f0ec', ruddy: '#d08f78', pink: '#e3a598',
  olive: '#b88a62', golden: '#c99a66', gold: '#d4a94e', tan: '#c08a60', 'pale bronze': '#b98458', bronze: '#a06a42', copper: '#a65e3a',
  amber: '#c08040', clay: '#b07a5a', sandstone: '#c8a07a', brown: '#8d5a3b', 'dark brown': '#5e3a26', 'deep brown': '#4a2c1e',
  'ash brown': '#7a5e50', 'grey-brown': '#7b6656', 'mottled brown': '#7e5a40', 'bark brown': '#5a4030', 'mossy brown': '#6a5a38',
  black: '#2e2220', obsidian: '#1e1a1a', 'chitin black': '#1a1818', charcoal: '#36302e', 'charcoal grey': '#4a4644',
  grey: '#8a8a88', 'ash grey': '#9a9692', 'storm grey': '#6a6e74', granite: '#7a7672', stone: '#8c8880', basalt: '#3c3a3a',
  iron: '#5a5a5c', steel: '#8a9098', brass: '#b5a642', red: '#b0402e', crimson: '#9a1c2a', 'rust red': '#9a4a2e', 'ember red': '#c0402a',
  'red-orange': '#c8582e', 'dark orange': '#b8602a', 'grey-red': '#8a6460', green: '#5a8a4a', 'sea green': '#4a8a78',
  'pale green': '#a8c8a0', 'grey-green': '#7a8a76', 'yellow-green': '#9aaa4a', 'dark olive': '#5a5a32', emerald: '#2e8a5a',
  'leaf green': '#5a9a3a', blue: '#4a6aa8', 'pale blue': '#a8c0dc', 'blue-grey': '#7a8a9c', 'slate blue': '#5a6a90',
  'ice blue': '#b8d4e8', 'deep blue': '#233a7a', sapphire: '#1e3a8a', teal: '#2a7a7a', purple: '#6a3a8a', 'dusky violet': '#6a5070',
};
const EYES = {
  brown: '#5a3a22', dark: '#2a2020', black: '#151515', hazel: '#7a6a3a', amber: '#b07a30', green: '#4e7a4a', blue: '#4a6e9a',
  'sea blue': '#3e7a8a', grey: '#7a8088', 'pale grey': '#a8acb0', 'silver-blue': '#8fa2b8', silver: '#a8aeb4', gold: '#c9a040',
  'pale gold': '#c8b070', yellow: '#c8b030', orange: '#c06a20', red: '#a02020', violet: '#7a50a0', white: '#e0e0e0',
  'glowing white': '#f0f0f0', 'green glow': '#50c060', 'blue light': '#6a9ad0',
};
/**
 * Whether MetaHuman paints a word itself: near enough to the palette (CIE76 ΔE) and, for skin, a human skin hue
 * (red-orange to yellow in Lab, not too saturated; or near-black). Grey, green, blue, crimson… skin is out.
 * @type {Record<'skin' | 'eyes', (t: number[], d: number) => boolean>}
 */
const PAINTS = {
  skin: ([L, a, b], d) => {
    const chroma = Math.hypot(a, b), hue = (Math.atan2(b, a) * 180) / Math.PI;
    return d <= 28 && chroma <= 46 && ((hue >= 15 && hue <= 85 && chroma >= 6) || L < 30);
  },
  eyes: (_t, d) => d <= 25,
};

/**
 * @param {ReturnType<typeof readPng>} png @param {Record<string, string>} words @param {(t: number[], d: number) => boolean} paints
 * @param {number} [chroma] how much MetaHuman saturates the palette when it renders (iris: global_saturation 1.7)
 */
function mapWords(png, words, paints, chroma = 1, debug = false) {
  const step = 4, cells = [];
  for (let y = 0; y < png.height; y += step) for (let x = 0; x < png.width; x += step) {
    const [L, a, b] = lab(png.at(x, y));
    cells.push({ u: (x + 0.5) / png.width, v: (y + 0.5) / png.height, lab: [L, a * chroma, b * chroma] });
  }
  /** @type {Record<string, { u: number, v: number, rgb: string, out?: true }>} */ const res = {};
  for (const [w, h] of Object.entries(words).sort(([a], [b]) => a.localeCompare(b))) {
    const t = lab(hex(h));
    let best = cells[0], d = Infinity;
    for (const c of cells) { const e = Math.hypot(c.lab[0] - t[0], c.lab[1] - t[1], c.lab[2] - t[2]); if (e < d) { d = e; best = c; } }
    if (debug) console.log(w.padEnd(16), d.toFixed(1));
    res[w] = { u: +best.u.toFixed(3), v: +best.v.toFixed(3), rgb: h, ...(!paints(t, d) ? { out: /** @type {const} */ (true) } : {}) };
  }
  return res;
}

if (require.main === module) {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) { console.error('usage: node colour_map.cjs <palettes folder> <out.json>'); process.exit(2); }
  const map = {
    note: 'Generated by studio/tools/colour_map.cjs from MetaHuman Creator\'s palettes; do not edit by hand. u/v are palette positions (0..1); rgb = the word colour (fantasy parts are painted with it); out = outside the palette (tinted or left to a material layer).',
    skin: mapWords(readPng(fs.readFileSync(path.join(dir, 'skin_bar.png'))), SKIN, PAINTS.skin, 1, !!process.env.DEBUG),
    eyes: mapWords(readPng(fs.readFileSync(path.join(dir, 'iris.png'))), EYES, PAINTS.eyes, 1.7, !!process.env.DEBUG),
  };
  fs.writeFileSync(out, `${JSON.stringify(map, null, 2)}\n`);
  for (const k of /** @type {const} */ (['skin', 'eyes'])) {
    const o = Object.entries(map[k]).filter(([, v]) => v.out).map(([w]) => w);
    console.log(`${k}: ${Object.keys(map[k]).length} words, ${o.length} outside the palette: ${o.join(', ')}`);
  }
}

module.exports = { readPng, lab, mapWords, PAINTS, SKIN, EYES };
