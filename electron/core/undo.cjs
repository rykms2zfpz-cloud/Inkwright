// One step back on the pages outside the editor (ADR 151): roadmap, outline, cast, universe and so on. Before a change
// that can be undone, the files it may touch are read; afterwards what really changed is kept in memory as one step.
// Undo puts the earlier files back, but only while they are exactly as the step left them: it never takes away
// something that was written later, by the author, a running task or another program.
const fs = require('fs');
const { atomicWrite } = require('../storage/atomic.cjs');

const MOST = 60, MOST_BYTES = 40e6;
const TOGETHER = 4000;   // typing in one field is saved many times: saves of the same thing within this time are one step

const own = (/** @type {string} */ f) => `.margin/inkwright/${f}`;
const MAP = ['.margin/roadmap.json', '.margin/ROADMAP.md'], OUTLINE = [own('outline.json')], CODEX = own('codex.json');
const PLACES = [own('world/'), own('world/maps/'), own('world-pages.json'), CODEX, 'Reference Material/World/'];
const quoted = (/** @type {unknown} */ s) => `“${String(s || '').trim().slice(0, 60) || 'untitled'}”`;
const many = (/** @type {number} */ n, /** @type {string} */ one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const json = (/** @type {Buffer | null | undefined} */ b) => { try { return b ? JSON.parse(b.toString('utf8')) : null; } catch { return null; } };

/** What a save of the roadmap did: it is always saved whole. @param {(f: string) => { was: any, now: any }} at */
function mapChange(at) {
  const { was, now } = at(MAP[0]), rows = (/** @type {any} */ m, /** @type {string} */ k) => /** @type {any[]} */ (m?.[k] || []);
  const kept = new Map(rows(now, 'nodes').map(n => [n.id, n])), before = new Map(rows(was, 'nodes').map(n => [n.id, n]));
  const gone = [...before.values()].filter(n => !kept.has(n.id)), added = [...kept.values()].filter(n => !before.has(n.id));
  const wires = rows(was, 'links').length - rows(now, 'links').length;
  if (gone.length === 1) return { says: `Deleted ${quoted(gone[0].title)}${wires > 0 ? ` and its ${many(wires, 'wire')}` : ''}.`, show: true };
  if (gone.length) return { says: `Deleted ${many(gone.length, 'card')}.`, show: true };
  if (added.length) return { says: `Added ${added.length === 1 ? quoted(added[0].title) : many(added.length, 'card')}.` };
  if (wires > 0) return { says: `Deleted ${many(wires, 'wire')}.`, show: true };
  if (wires < 0) return { says: 'Drew a wire.' };
  const other = [...kept.values()].filter(n => JSON.stringify(n) !== JSON.stringify(before.get(n.id)));
  const moved = other.length > 0 && other.every(n => { const { x: _x, y: _y, ...a } = n, { x: _p, y: _q, ...b } = before.get(n.id); return JSON.stringify(a) === JSON.stringify(b); });
  const what = other.length === 1 ? quoted(other[0].title) : other.length ? many(other.length, 'card') : 'the roadmap';
  return { says: `${moved ? 'Moved' : 'Changed'} ${what}.`, join: moved ? undefined : other.map(n => n.id).join() || undefined };
}

/** The one thing in a list that is no longer there. @param {any[]} was @param {any[]} now @param {(x: any) => string} id */
const lost = (was, now, id) => { const has = new Set((now || []).map(id)); return (was || []).filter(x => !has.has(id(x))); };

/**
 * The calls that can be undone. `pages`: where the change is seen, and where Ctrl+Z takes it back. `files`: what the call
 * may touch, from the novel's folder (a name ending in / is all files in that folder). `about`: what it did, in the
 * author's words; `show`: say so with an Undo button; `join`: saves with the same word soon after each other are one step.
 * @type {Record<string, { pages: string[], files: string[], about: (at: (f: string) => { was: any, now: any }, args: any[]) => { says: string, show?: boolean, join?: string | undefined } }>}
 */
const STEPS = {
  'roadmap.save': { pages: ['roadmap'], files: MAP, about: mapChange },
  'roadmap.settle': { pages: ['roadmap'], files: MAP, about: (_at, [yes, no]) => { const a = yes?.length || 0, r = no?.length || 0; return { says: `${a ? 'Accepted' : 'Rejected'} ${many(a || r, 'proposal')}.`, show: true }; } },
  'roadmap.happens': { pages: ['roadmap'], files: [own('story-order.json')], about: () => ({ says: 'Changed when an event happens.' }) },
  'roadmap.ignore': { pages: ['roadmap'], files: MAP, about: () => ({ says: 'Put a warning aside.', show: true }) },
  'roadmap.map': { pages: ['roadmap'], files: MAP, about: () => ({ says: 'Mapped chapters with AI.', show: true }) },
  'plotlines.plan': { pages: ['roadmap', 'outline'], files: OUTLINE, about: (_at, [, n, on]) => ({ says: on ? `Planned in chapter ${n}.` : `Taken out of chapter ${n}.` }) },
  'outline.generate': { pages: ['outline'], files: [...OUTLINE, ...MAP], about: () => ({ says: 'The AI worked on the outline.', show: true }) },
  'outline.edit': { pages: ['outline'], files: OUTLINE, about: (_at, [n]) => ({ says: `Changed the plan of chapter ${n}.` }) },
  'outline.story': { pages: ['outline'], files: OUTLINE, about: () => ({ says: 'Changed the whole story.' }) },
  'outline.arc': { pages: ['outline'], files: OUTLINE, about: () => ({ says: 'Changed an arc.' }) },
  'outline.removeArc': { pages: ['outline'], files: OUTLINE, about: at => { const { was, now } = at(OUTLINE[0]), [a] = lost(was?.arcs, now?.arcs, x => `${x.name}|${x.from}`); return { says: `Removed the arc ${quoted(a?.name)}. Its chapters stay.`, show: true }; } },
  'outline.scenes': { pages: ['outline'], files: OUTLINE, about: (at, [n, scenes]) => {
    const { was } = at(OUTLINE[0]), before = was?.chapters?.find((/** @type {any} */ c) => c.number === Number(n))?.scenes || [];
    const gone = before.length - (scenes?.length || 0);
    if (gone <= 0) return { says: `Changed the scenes of chapter ${n}.` };
    const [s] = lost(before, scenes, x => `${x.title}|${x.goal}|${x.happens}`);
    return { says: gone === 1 && s?.title ? `Removed the scene ${quoted(s.title)}.` : `Removed ${many(gone, 'scene')}.`, show: true };
  } },
  'outline.restore': { pages: ['outline'], files: [...OUTLINE, ...MAP], about: () => ({ says: 'The old chapter cards are back.' }) },
  'outlineChat.apply': { pages: ['outline'], files: OUTLINE, about: () => ({ says: 'Applied to the outline.', show: true }) },
};

/** @typedef {{ was: Buffer | null, now: Buffer | null }} Change */
/** @typedef {{ id: number, pages: string[], says: string, join: string, at: number, files: Map<string, Change>, bytes: number }} Step */

const same = (/** @type {Buffer | null} */ a, /** @type {Buffer | null} */ b) => (a && b ? a.equals(b) : a === b);
const read = (/** @type {string} */ p) => { try { return fs.readFileSync(p); } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') return null; throw e; } };

class Undo {
  constructor({ steps = STEPS, now = Date.now } = {}) { this.kinds = steps; this.now = now; this.root = ''; this.last = 0; /** @type {Step[]} */ this.done = []; /** @type {Step[]} */ this.undone = []; }

  /** Another novel is open: its steps are its own. @param {{ root: string }} novel */
  in(novel) { if (this.root !== novel.root) { this.root = novel.root; this.done = []; this.undone = []; } }

  /** @param {any} novel @param {string[]} files @returns {Map<string, Buffer | null>} */
  look(novel, files) {
    /** @type {Map<string, Buffer | null>} */
    const out = new Map();
    for (const f of files) {
      if (!f.endsWith('/')) { out.set(f, read(novel.abs(f))); continue; }
      let names = /** @type {fs.Dirent[]} */ ([]);
      try { names = fs.readdirSync(novel.abs(f), { withFileTypes: true }); } catch { /* no such folder yet */ }
      for (const d of names) if (d.isFile() && /\.(json|md)$/.test(d.name)) out.set(f + d.name, read(novel.abs(f + d.name)));
    }
    return out;
  }

  /**
   * Call it before a change; the function it gives back is called when the change is made, and says what to tell the author.
   * @param {any} novel @param {string} name @param {any[]} args @returns {null | (() => null | { id: number, says: string, show: boolean })}
   */
  start(novel, name, args) {
    const kind = Object.hasOwn(this.kinds, name) ? this.kinds[name] : null;
    if (!kind || !novel) return null;
    this.in(novel);
    const was = this.look(novel, kind.files);
    return () => {
      if (this.root !== novel.root) return null;
      const now = this.look(novel, kind.files), files = /** @type {Map<string, Change>} */ (new Map());
      for (const f of new Set([...was.keys(), ...now.keys()])) { const c = { was: was.get(f) ?? null, now: now.get(f) ?? null }; if (!same(c.was, c.now)) files.set(f, c); }
      if (!files.size) return null;
      const said = kind.about(f => { const c = files.get(f); return { was: json(c ? c.was : was.get(f)), now: json(c ? c.now : now.get(f)) }; }, args || []);
      const join = said.join ? `${name}:${said.join}` : '', top = this.done[this.done.length - 1], at = this.now();
      this.undone = [];
      if (join && top?.join === join && at - top.at < TOGETHER) {
        for (const [f, c] of files) { const t = top.files.get(f); top.files.set(f, { was: t ? t.was : c.was, now: c.now }); }
        top.at = at; top.bytes = size(top.files);
        return { id: top.id, says: top.says, show: false };
      }
      const step = { id: ++this.last, pages: kind.pages, says: said.says, join, at, files, bytes: size(files) };
      this.done.push(step);
      while (this.done.length > 1 && (this.done.length > MOST || this.done.reduce((n, s) => n + s.bytes, 0) > MOST_BYTES)) this.done.shift();
      return { id: step.id, says: step.says, show: !!said.show };
    };
  }

  /**
   * One step back, or forward again. @param {any} novel @param {{ page?: string, id?: number, again?: boolean }} o
   * `id`: the step of one message; else the last one seen on `page`. @returns {{ id: number, says: string, again: boolean } | null}
   */
  go(novel, { page, id, again = false }) {
    this.in(novel);
    const from = again ? this.undone : this.done, to = again ? this.done : this.undone;
    const i = from.findLastIndex(s => (id ? s.id === id : s.pages.includes(String(page))));
    if (i < 0) return null;
    const step = /** @type {Step} */ (from[i]);
    for (const [f, c] of step.files) if (!same(read(novel.abs(f)), again ? c.was : c.now)) throw Object.assign(new Error(`“${step.says}” can’t be ${again ? 'done again' : 'undone'}: something was changed there later. Undo the later change first.`), { code: 'UNDO_CHANGED' });
    /** @type {string[]} */
    const written = [];
    try {
      for (const [f, c] of step.files) { put(novel, f, again ? c.now : c.was); written.push(f); }
    } catch (e) {   // all files or none
      for (const f of written) { const c = /** @type {Change} */ (step.files.get(f)); try { put(novel, f, again ? c.was : c.now); } catch { /* the error below says what is wrong */ } }
      throw e;
    }
    from.splice(i, 1); to.push(step);
    step.join = '';   // what is typed after this is a step of its own
    return { id: step.id, says: step.says, again };
  }
}

const size = (/** @type {Map<string, Change>} */ files) => [...files.values()].reduce((n, c) => n + (c.was?.length || 0) + (c.now?.length || 0), 0);

/** @param {any} novel @param {string} rel @param {Buffer | null} data */
function put(novel, rel, data) {
  const p = novel.abs(rel);
  novel.worked?.delete(rel);
  if (data) atomicWrite(p, data); else fs.rmSync(p, { force: true });
}

module.exports = { Undo, STEPS, PLACES, CODEX, own, lost, quoted, many };
