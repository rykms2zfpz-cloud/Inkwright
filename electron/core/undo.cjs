// One step back on the pages outside the editor (ADR 151): roadmap, outline, cast, universe and so on. Before a change
// that can be undone, the files it may touch are read; afterwards what really changed is kept in memory as one step.
// Undo puts the earlier files back, but only while they are exactly as the step left them: it never takes away
// something that was written later, by the author, a running task or another program.
const fs = require('fs');
const { atomicWrite } = require('../storage/atomic.cjs');

const MOST = 60, MOST_BYTES = 40e6;
const TOGETHER = 4000;   // typing in one field is saved many times: saves of the same thing within this time are one step

const own = (/** @type {string} */ f) => `.margin/inkwright/${f}`;
const MAP = /** @type {[string, string]} */ (['.margin/roadmap.json', '.margin/ROADMAP.md']), OUTLINE = /** @type {[string]} */ ([own('outline.json')]), CODEX = own('codex.json');
const PLACES = [own('world/'), own('world-pages.json'), CODEX, 'Reference Material/World/'], MAPS = own('world/maps/'), FACTIONS = [own('factions.json')], POWERS = [own('powers/system.json')], SKILLS = [own('powers/skills.json')];
const quoted = (/** @type {unknown} */ s) => `“${String(s || '').trim().slice(0, 60) || 'untitled'}”`;
const many = (/** @type {number} */ n, /** @type {string} */ one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const json = (/** @type {Buffer | null | undefined} */ b) => { try { return b ? JSON.parse(b.toString('utf8')) : null; } catch { return null; } };

/** Which parts of a thing changed: typing in one field is one step, another field is another. @param {any} a @param {any} b */
const fields = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).sort().join();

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
  return { says: `${moved ? 'Moved' : 'Changed'} ${what}.`, join: moved ? undefined : other.map(n => `${n.id}:${fields(before.get(n.id), n)}`).join() || undefined };
}

/** The one thing in a list that is no longer there. @param {any[]} was @param {any[]} now @param {(x: any) => string} id */
const lost = (was, now, id) => { const has = new Set((now || []).map(id)); return (was || []).filter(x => !has.has(id(x))); };

/** What a save of a place did. @param {(f: string) => { was: any, now: any }} at @param {any[]} args */
function placeChange(at, [node]) {
  const { was, now } = at(own(`world/${node?.id}.json`)), name = quoted(now?.name || node?.name), less = (/** @type {string} */ k) => (was?.[k]?.length || 0) - (now?.[k]?.length || 0);
  if (was && now && was.seed !== now.seed) return { says: `Made ${name} anew.`, show: true };
  if (less('edits') > 1) return { says: `Took back your changes on the map of ${name}.`, show: true };
  if (less('links') > 0) return { says: `Removed a way from ${name}.`, show: true };
  if (less('laws') > 0) return { says: `Took a law out of ${name}.` };
  return { says: `Changed ${name}.`, join: `${node?.id || ''}:${fields(was, now)}` };
}

/** What a save of a faction did. @param {(f: string) => { was: any, now: any }} at @param {any[]} args */
function factionChange(at, [f]) {
  const { was, now } = at(/** @type {string} */ (FACTIONS[0])), of = (/** @type {any} */ x) => x?.factions?.find((/** @type {any} */ y) => y.id === f?.id), a = of(was), b = of(now);
  const less = (/** @type {string} */ k) => (a?.[k]?.length || 0) > (b?.[k]?.length || 0);
  if (less('members')) return { says: `Took a member out of ${quoted(b?.name)}.`, show: true };
  if (less('relations')) return { says: `Removed a relation of ${quoted(b?.name)}.`, show: true };
  return { says: `Changed ${quoted(b?.name || f?.name)}.`, join: `${f?.id || ''}:${fields(a, b)}` };
}

/** What a save of the power system did: it is saved whole. @param {(f: string) => { was: any, now: any }} at */
function powerChange(at) {
  const { was, now } = at(/** @type {string} */ (POWERS[0])), size = /** @type {(v: any) => number} */ (v => (Array.isArray(v) ? v.length + v.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + size(x), 0) : v && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + size(x), 0) : 0));
  return size(now) < size(was) ? { says: 'Removed something from your power system.', show: true } : { says: 'Changed your power system.', join: size(now) === size(was) ? 'text' : undefined };
}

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
  'whereabouts.set': { pages: ['roadmap', 'outline'], files: [own('whereabouts.json'), ...OUTLINE], about: (_at, [, name, on]) => ({ says: on ? `Put ${quoted(name)} into a scene.` : `Took ${quoted(name)} out of a scene.` }) },
  'outline.generate': { pages: ['outline'], files: [...OUTLINE, ...MAP], about: () => ({ says: 'The AI worked on the outline.', show: true }) },
  'outline.edit': { pages: ['outline'], files: OUTLINE, about: (_at, [n]) => ({ says: `Changed the plan of chapter ${n}.` }) },
  'outline.follow': { pages: ['outline'], files: OUTLINE, about: (_at, [on]) => ({ says: on ? 'Writers follow the outline.' : 'Writers no longer follow the outline.' }) },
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
  'outline.moveScene': { pages: ['outline'], files: OUTLINE, about: (_at, [o]) => ({ says: `Moved a scene from chapter ${o?.from} to chapter ${o?.to}.`, show: true }) },
  'outline.restore': { pages: ['outline'], files: [...OUTLINE, ...MAP], about: () => ({ says: 'The old chapter cards are back.' }) },
  'outlineChat.clear': { pages: ['outline'], files: [own('outline-chat.json')], about: () => ({ says: 'Forgot the conversation. The outline stays.', show: true }) },
  'cast.delete': { pages: ['cast'], files: [own('cast/'), CODEX], about: (at, [id]) => ({ says: `Deleted the sheet of ${quoted(at(own(`cast/${id}.json`)).was?.name || id)}. The codex entry stays.`, show: true }) },
  'cast.import': { pages: ['cast'], files: [own('cast/'), CODEX], about: (_at, [picks]) => ({ says: `Made ${many(picks?.length || 0, 'sheet')}.`, show: true }) },
  'skills.remove': { pages: ['cast'], files: SKILLS, about: at => { const { was, now } = at(/** @type {string} */ (SKILLS[0])), [k] = lost(was?.skills, now?.skills, x => x.id); return { says: `Removed your version of ${quoted(k?.name)}.`, show: true }; } },
  'skills.save': { pages: ['cast'], files: SKILLS, about: (_at, [k]) => ({ says: `Saved the skill ${quoted(k?.name)}.` }) },
  'talk.clear': { pages: ['cast'], files: [own('character-talk.json')], about: () => ({ says: 'Forgot the talk.', show: true }) },
  'rehearsal.clear': { pages: ['outline'], files: [own('rehearsal.json')], about: () => ({ says: 'Ended the rehearsal.', show: true }) },
  'rehearsal.back': { pages: ['outline'], files: [own('rehearsal.json')], about: () => ({ says: 'Took back a part of the rehearsal.' }) },
  'rehearsal.toOutline': { pages: ['outline'], files: OUTLINE, about: (_at, [o]) => ({ says: `Added a scene to chapter ${o?.number}.` }) },
  'powers.save': { pages: ['powers'], files: POWERS, about: powerChange },
  'powers.start': { pages: ['powers'], files: POWERS, about: (_at, [o]) => ({ says: o?.replace ? 'Replaced your power system.' : 'Started a power system.', show: true }) },
  'roadmap.moment': { pages: ['roadmap'], files: MAP, about: () => ({ says: 'Marked a story moment.', show: true }) },
  'world.ideaToRoadmap': { pages: ['roadmap'], files: MAP, about: () => ({ says: 'Put an idea on the roadmap.' }) },
  'path.save': { pages: ['world'], files: [own('path.json'), ...PLACES], about: at => {
    const { was, now } = at(own('path.json')), less = (was?.stops?.length || 0) - (now?.stops?.length || 0);
    return less > 0 ? { says: `Removed ${less === 1 ? 'a stop' : many(less, 'stop')} from the path.`, show: true } : { says: 'Changed the path.', join: less < 0 ? undefined : (now?.stops || []).map((/** @type {any} */ s, /** @type {number} */ i) => fields(was?.stops?.[i], s)).join(';') };
  } },
  'world.start': { pages: ['world'], files: PLACES, about: () => ({ says: 'Started your universe.', show: true }) },
  'world.add': { pages: ['world'], files: PLACES, about: (_at, [o]) => ({ says: `Added ${quoted(o?.name)}.` }) },
  'world.save': { pages: ['world'], files: PLACES, about: placeChange },
  'world.remove': { pages: ['world'], files: [...PLACES, MAPS], about: (at, [id]) => ({ says: `Removed ${quoted(at(own(`world/${id}.json`)).was?.name || id)}.`, show: true }) },
  'world.keep': { pages: ['world'], files: PLACES, about: () => ({ says: 'Kept a planet.' }) },
  'world.keepTown': { pages: ['world'], files: PLACES, about: () => ({ says: 'Kept a town.' }) },
  'world.import': { pages: ['world'], files: [...PLACES, MAPS], about: () => ({ says: 'Added your map.', show: true }) },
  'factions.add': { pages: ['graph'], files: FACTIONS, about: (_at, [name]) => ({ says: `Added ${quoted(name)}.` }) },
  'factions.adopt': { pages: ['world', 'graph'], files: FACTIONS, about: () => ({ says: 'Brought a state into your story.' }) },
  'factions.save': { pages: ['graph'], files: FACTIONS, about: factionChange },
  'factions.remove': { pages: ['graph'], files: FACTIONS, about: at => { const { was, now } = at(/** @type {string} */ (FACTIONS[0])), [f] = lost(was?.factions, now?.factions, x => x.id); return { says: `Removed ${quoted(f?.name)}.`, show: true }; } },
  'revision.tick': { pages: ['revise'], files: [own('revision.json')], about: (_at, [, , on]) => ({ says: on ? 'Ticked a chapter.' : 'Took a tick back.' }) },
  'revision.restart': { pages: ['revise'], files: [own('revision.json')], about: () => ({ says: 'Removed the ticks of this question.', show: true }) },
  'revision.own': { pages: ['revise'], files: [own('revision.json')], about: (_at, [o]) => ({ says: o?.remove ? 'Removed your question and its ticks.' : 'Added your question.', show: !!o?.remove }) },
  'notes.clear': { pages: ['notes'], files: ['.margin/notes-desk.json'], about: () => ({ says: 'Cleared the desk.', show: true }) },
  'notes.skip': { pages: ['notes'], files: ['.margin/notes-desk.json'], about: () => ({ says: 'Skipped a card.', show: true }) },
  'outlineChat.apply': { pages: ['outline'], files: OUTLINE, about: () => ({ says: 'Applied to the outline.', show: true }) },
};

/** @typedef {{ was: Buffer | null, now: Buffer | null }} Change */
/** @typedef {{ id: number, pages: string[], says: string, join: string, at: number, files: Map<string, Change>, bytes: number }} Step */
/** @typedef {{ files: string[], was: Map<string, Buffer | null>, cut: boolean }} Open `cut`: something else changed the same files meanwhile */

const same = (/** @type {Buffer | null} */ a, /** @type {Buffer | null} */ b) => (a && b ? a.equals(b) : a === b);
const read = (/** @type {string} */ p) => { try { return fs.readFileSync(p); } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') return null; throw e; } };

class Undo {
  constructor({ steps = STEPS, now = Date.now } = {}) { this.kinds = steps; this.now = now; this.root = ''; this.last = 0;
    /** @type {Step[]} */
    this.done = [];
    /** @type {Step[]} */
    this.undone = [];
    /** @type {Set<Open>} changes that are not finished yet */
    this.open = new Set();
  }

  /** Another novel is open: its steps are its own. @param {{ root: string }} novel */
  in(novel) { if (this.root !== novel.root) { this.root = novel.root; this.done = []; this.undone = []; this.open.clear(); } }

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
    const was = this.look(novel, kind.files), mine = /** @type {Open} */ ({ files: kind.files, was, cut: false });
    this.open.add(mine);
    return () => {
      this.open.delete(mine);
      if (this.root !== novel.root) return null;
      const now = this.look(novel, kind.files), files = /** @type {Map<string, Change>} */ (new Map());
      for (const f of new Set([...was.keys(), ...now.keys()])) { const c = { was: was.get(f) ?? null, now: now.get(f) ?? null }; if (!same(c.was, c.now)) files.set(f, c); }
      if (!files.size) return null;
      const said = kind.about(f => { const c = files.get(f); return { was: json(c ? c.was : was.get(f)), now: json(c ? c.now : now.get(f)) }; }, args || []);
      const join = said.join ? `${name}:${said.join}` : '', top = this.done[this.done.length - 1], at = this.now();
      this.undone = [];
      // A task that is still running began before this change: its Undo must not take this change away, so for these files it begins here.
      for (const o of this.open) for (const [f, c] of files) if (o.files.some((/** @type {any} */ p) => p === f || (p.endsWith('/') && f.startsWith(p)))) { o.was.set(f, c.now); o.cut = true; }
      const says = mine.cut ? `${said.says} What you changed meanwhile stays.` : said.says;
      if (join && top?.join === join && at - top.at < TOGETHER) {
        for (const [f, c] of files) { const t = top.files.get(f); top.files.set(f, { was: t ? t.was : c.was, now: c.now }); }
        top.at = at; top.bytes = size(top.files);
        return { id: top.id, says: top.says, show: false };
      }
      const step = { id: ++this.last, pages: kind.pages, says, join, at, files, bytes: size(files) };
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

module.exports = { Undo, STEPS };
