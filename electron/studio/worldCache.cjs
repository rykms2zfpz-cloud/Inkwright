// What Studio needs to show the universe (M16a, ADR 062): places and pictures in <userData>/studio/world-cache/<novel>. Made
// anew each time and never part of the novel; the last few novels are kept so that Studio can go on showing them.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEEP = 3;
const TYPES = /** @type {Record<string, string>} */ ({ 'image/png': 'png', 'image/jpeg': 'jpg' });

/**
 * @param {string} userData @param {string} novelDir @param {any} world from src/studioWorld.js @param {Record<string, string>} pictures data addresses by name, `<place number>-<layer>`
 * @returns {string} the file for Studio
 */
function write(userData, novelDir, world, pictures) {
  if (!world || !Array.isArray(world.places) || !world.places.length) throw new Error('There is no universe to show yet. Start one on the Universe page.');
  const root = path.join(userData, 'studio', 'world-cache'), dir = path.join(root, crypto.createHash('sha256').update(novelDir).digest('hex').slice(0, 12));
  const fresh = `${dir}.new`;
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.mkdirSync(fresh, { recursive: true });
  /** @type {Record<string, string>} */
  const files = {};
  for (const [name, data] of Object.entries(pictures || {})) {
    const m = /^data:(image\/[a-z]+);base64,/.exec(String(data).slice(0, 40)), type = m && TYPES[String(m[1])];
    if (!type || !/^\d{1,5}-[a-z]+$/.test(name)) throw new Error('A picture for Studio could not be used.');
    files[name] = `${name}.${type}`;
    fs.writeFileSync(path.join(fresh, files[name]), Buffer.from(String(data).slice(m[0].length), 'base64'));
  }
  fs.writeFileSync(path.join(fresh, 'universe.json'), JSON.stringify({ ...world, files }));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(fresh, dir);
  const old = fs.readdirSync(root).map(f => ({ f, at: fs.statSync(path.join(root, f)).mtimeMs })).sort((a, b) => b.at - a.at).slice(KEEP);
  for (const { f } of old) fs.rmSync(path.join(root, f), { recursive: true, force: true });
  return path.join(dir, 'universe.json');
}

module.exports = { write };
