// A map as one page of a book (Builders M18 item 30, ADR 087): an SVG with the picture of the ground and, over it, lines and
// names that stay sharp at any size. Sizes are pixels at 300 per inch. No DOM here, so it can be tested alone.
import { scaleBar, stateColour } from './regionMap.js';

const DPI = 300, PT = DPI / 72;
/** What is left of a page inside the margins of the print layout (`book.cjs`); an e-book page is a whole screen. @param {string} id @param {Record<string, [number, number]>} trims @returns {[number, number]} */
export function pageSize(id, trims) {
  const t = trims[id];
  return t ? [Math.round((t[0] - 1.35) * DPI), Math.round((t[1] - 1.6) * DPI)] : [1600, 2560];
}

const esc = (/** @type {any} */ t) => String(t).replace(/[&<>"]/g, c => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || c);
const TIER = /** @type {Record<string, { size: number, dot: number }>} */ ({ city: { size: 9.5, dot: 2.6 }, town: { size: 8, dot: 2 }, village: { size: 7, dot: 1.4 } });

/**
 * Names that fit, the important ones first: beside the town, then above or below it; never over another name or off the map.
 * @param {any[]} names `x` and `y` in pixels @param {number} w @param {number} h @param {number} unit one point in pixels
 */
export function placeNames(names, w, h, unit) {
  const rank = (/** @type {any} */ n) => (n.mine ? 8 : 0) + (n.big ? 4 : 0) + ({ city: 3, town: 2, village: 1 }[/** @type {'city'} */ (n.tier)] || 0);
  const spots = names.map(n => ({ ...n, size: (n.big ? 9 : TIER[n.tier]?.size || 7) * unit, dot: n.big ? 0 : (TIER[n.tier]?.dot || 1.4) * unit }));
  /** @type {number[][]} */
  const full = spots.filter(s => s.dot).map(s => [s.x - s.dot, s.y - s.dot, s.x + s.dot, s.y + s.dot]), out = [];
  for (const s of spots.sort((a, b) => rank(b) - rank(a))) {
    const long = s.name.length * s.size * 0.54, d = s.dot + s.size * 0.25, tries = s.big ? [[-long / 2, s.size * 0.35]] : [[d, s.size * 0.35], [-d - long, s.size * 0.35], [-long / 2, -d - s.size * 0.1], [-long / 2, d + s.size * 0.8]];
    const fits = tries.map(([dx, dy]) => ({ x: s.x + dx, y: s.y + dy })).find(p => {
      const b = [p.x, p.y - s.size * 0.85, p.x + long, p.y + s.size * 0.25];
      return b[0] >= 0 && b[2] <= w && b[1] >= 0 && b[3] <= h && !full.some(f => b[0] < f[2] && b[2] > f[0] && b[1] < f[3] && b[3] > f[1] && !(f[0] === s.x - s.dot && f[1] === s.y - s.dot));
    });
    if (fits) full.push([fits.x, fits.y - s.size * 0.85, fits.x + long, fits.y + s.size * 0.25]);
    if (fits || s.dot) out.push({ ...s, label: fits || null });
  }
  return out;
}

/**
 * The page. @param {{ title: string, tall: number, km: number, image: string, lines: any[], names: any[], states: { name: string, colour?: string, k?: number }[] }} map `km`: the width; spots from -1 to 1 as in the offline map
 * @param {{ size: [number, number], turned: boolean, grey: boolean, lines: boolean }} o
 */
export function printMap(map, { size: [W, H], turned, grey, lines }) {
  const [w, h] = turned ? [H, W] : [W, H], unit = PT * Math.max(1, Math.min(W, H) / 1395), head = map.title ? 30 * unit : 0;
  const mapWidth = Math.min(w, (h - head - 22 * unit) / map.tall);   // about: the key takes a little more off
  const rows = /** @type {any[][]} */ ([[]]);
  let used = 0;
  for (const [i, s] of map.states.slice(0, 16).entries()) {
    const long = (s.name.length * 4.6 + 22) * unit;
    if (used + long > mapWidth) { rows.push([]); used = 0; }
    rows[rows.length - 1].push({ x: used, name: s.name, colour: s.colour || stateColour(s.k ?? i) }); used += long;
  }
  const key = map.states.length ? rows.length * 13 * unit : 0, foot = 22 * unit + key, mw = Math.min(w, (h - head - foot) / map.tall), mh = mw * map.tall, left = (w - mw) / 2, top = head + Math.max(0, (h - head - foot - mh) / 2);
  const X = (/** @type {number} */ x) => ((x + 1) / 2 * mw).toFixed(1), Y = (/** @type {number} */ y) => ((y + map.tall) / 2 * mw).toFixed(1);
  const names = placeNames(map.names.map(n => ({ ...n, x: Number(X(n.x)), y: Number(Y(n.y)) })), mw, mh, unit), bar = scaleBar(map.km), long = bar / map.km * mw, f = (/** @type {number} */ n) => n.toFixed(1);
  const drawn = lines ? map.lines.map(l => `<path d="${l.at.map((/** @type {number} */ v, /** @type {number} */ i) => (i % 2 ? Y(v) : `${i ? 'L' : 'M'}${X(v)}`)).join(' ')}" stroke="${l.kind === 'river' ? '#2f6fb0' : '#4a2410'}" stroke-width="${f((l.kind === 'river' ? l.w * 0.55 : l.kind === 'road' ? 0.9 : 0.6) * unit)}"${l.kind === 'trail' ? ` stroke-dasharray="${f(2.5 * unit)} ${f(2 * unit)}"` : ''}/>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="grey" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter><clipPath id="map"><rect width="${f(mw)}" height="${f(mh)}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#fff"/>
<g font-family="Georgia, serif" fill="#111"${turned ? ` transform="translate(${W} 0) rotate(90)"` : ''}${grey ? ' filter="url(#grey)"' : ''}>
${map.title ? `<text x="${f(w / 2)}" y="${f(20 * unit)}" text-anchor="middle" font-size="${f(17 * unit)}">${esc(map.title)}</text>` : ''}
<g transform="translate(${f(left)} ${f(top)})"><g clip-path="url(#map)"><image href="${map.image}" width="${f(mw)}" height="${f(mh)}" preserveAspectRatio="none"${grey ? ' opacity="0.7"' : ''}/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${drawn}</g></g>
<rect width="${f(mw)}" height="${f(mh)}" fill="none" stroke="#111" stroke-width="${f(unit)}"/>
${names.map(n => (n.dot ? `<circle cx="${f(n.x)}" cy="${f(n.y)}" r="${f(n.dot)}" fill="#fff" stroke="#111" stroke-width="${f(0.8 * unit)}"/>` : '') + (n.label ? `<text x="${f(n.label.x)}" y="${f(n.label.y)}" font-size="${f(n.size)}"${n.mine || n.tier === 'city' ? ' font-weight="700"' : ''} stroke="#fff" stroke-width="${f(2.2 * unit)}" stroke-linejoin="round" paint-order="stroke">${esc(n.name)}</text>` : '')).join('\n')}
<path d="M0 ${f(mh + 7 * unit)}v${f(4 * unit)}h${f(long)}v${f(-4 * unit)}" fill="none" stroke="#111" stroke-width="${f(unit)}"/><text x="${f(long + 5 * unit)}" y="${f(mh + 12 * unit)}" font-size="${f(8 * unit)}">${bar.toLocaleString('en')} km</text></g>
${rows.flatMap((r, i) => r.map(s => `<rect x="${f(left + s.x)}" y="${f(top + mh + (22 + i * 13) * unit)}" width="${f(8 * unit)}" height="${f(8 * unit)}" fill="${esc(s.colour)}" stroke="#111" stroke-width="${f(0.5 * unit)}"/><text x="${f(left + s.x + 11 * unit)}" y="${f(top + mh + (29 + i * 13) * unit)}" font-size="${f(8 * unit)}">${esc(s.name)}</text>`)).join('')}
</g></svg>`;
}
