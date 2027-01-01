// 3D Studio: characters, wardrobe and scenes from Blender.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const settings = require('../core/settings.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { blenderExe, need, send, templateLibrary } = ctx;

  /** Who stands on Studio's stage, as Inkwright last sent it. @type {{ novel: any, ids: string[] } | null} */
  let studioStage = null;
  let studioShooting = false;
  /** The pictures of a turntable that wait to become a video. @type {{ novel: any, name: string, temp: string, frames: number } | null} */
  let studioTurn = null;
  function studioClient() {
    const dir = settings.get().studioProject;
    if (!dir) throw new Error('Pick the Inkwright Studio project folder first.');
    // tests never talk to the author's real Studio
    const host = process.env.INKWRIGHT_E2E ? process.env.INKWRIGHT_STUDIO_HOST || 'http://127.0.0.1:9' : undefined;
    return require('../studio/bridge.cjs').createClient({ projectDir: dir, host });
  }
  /** The registered models Studio may import (ADR 061); a damaged registry sends none rather than blocking Show in Studio. */
  function studioAssets() {
    try { return require('../studio/assets.cjs').forStudio(app.getPath('userData')); } catch { return []; }
  }
  /** What the Cast view shows about Studio: engine, project, whether Inkwright started it, whether the bridge answers. */
  async function studioStatus() {
    const B = require('../studio/bridge.cjs');
    const s = settings.get();
    const engine = B.findEngine({ configured: s.studioEngine });
    const project = s.studioProject && B.findProject(s.studioProject) ? s.studioProject : '';
    /** @type {any} */ let bridge = null; let error = '';
    if (project) { try { bridge = await studioClient().ping(); } catch (e) { error = /** @type {Error} */ (e).message; } }
    return { engine, project, started: !!ctx.studioChild, bridge, error };
  }

  return {
    // Inkwright Studio (M15 PR 13, ADR 050): Unreal Engine + MetaHuman in its own window, reached over Remote Control
    'studio.status': async () => studioStatus(),
    'studio.chooseProject': async () => {
      const r = await dialog.showOpenDialog(ctx.win, { title: 'The Inkwright Studio project folder', properties: ['openDirectory'] });
      if (!r.canceled && r.filePaths[0]) {
        if (!require('../studio/bridge.cjs').findProject(r.filePaths[0])) throw new Error('That folder has no Unreal project (.uproject) in it. Pick the Inkwright Studio folder.');
        settings.set({ studioProject: r.filePaths[0] });
      }
      return studioStatus();
    },
    'studio.open': async () => {
      const st = await studioStatus();
      if (st.bridge || st.started) return st;
      if (!st.engine) throw new Error('Unreal Engine 5 was not found on this PC. Install it with MetaHuman from the Epic Games Launcher (see docs/UNREAL-STUDIO.md).');
      if (!st.project) throw new Error('Pick the Inkwright Studio project folder first.');
      const B = require('../studio/bridge.cjs'), exe = st.engine.exe;
      const uproject = /** @type {string} */ (B.findProject(st.project));
      // Studio's own files, as this version of Inkwright needs them (ADR 097)
      /** @type {{ updated: string[], kept: string[], backup: string } | null} */ let files = null; let filesProblem = '';
      try { const F = require('../studio/files.cjs'); files = F.sync(F.source({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath }), path.dirname(uproject)); }
      catch (e) { filesProblem = `The files of Inkwright Studio could not be updated (${/** @type {any} */ (e)?.code || 'error'}). Studio opens with the old ones.`; }
      // The Choices panel's lists (races, overlays, parts), read by Studio when it starts
      try {
        fs.mkdirSync(path.join(st.project, 'Saved'), { recursive: true });
        fs.writeFileSync(path.join(st.project, 'Saved', 'inkwright-library.json'), JSON.stringify(require('../studio/choices.cjs').panelLibrary(templateLibrary())));
      } catch { /* the panel falls back to the races it already knows */ }
      await require('../comfy/gpuQueue.cjs').queue().run('studio', async () => {
        ctx.studioChild = B.launch({ exe, uproject });
        ctx.studioChild.on('exit', () => { ctx.studioChild = null; });
      });
      return { ...await studioStatus(), files, filesProblem };
    },
    // Stops only the Studio Inkwright started; a Studio the author opened by hand is theirs to close
    'studio.close': async () => { ctx.studioLink?.stop(''); ctx.studioChild?.kill(); ctx.studioChild = null; return studioStatus(); },
    // Show in Studio: shapes the character and links it to Studio's Choices panel (14b, ADR 056). Choices made there are
    // checked and saved here, like the Cast view's Save; the window hears about each save ('studio' event).
    // `show`: what glows through the skin (ADR 106); kept while the character is linked
    'studio.apply': async (/** @type {string} */ id, /** @type {any} */ asked = {}) => {
      const show = require('../studio/inside.cjs').wanted(asked);
      const B = require('../studio/bridge.cjs');
      const sheets = require('../builders/sheets.cjs');
      const lib = templateLibrary();
      const n = need();
      const own = () => { if (ctx.novel !== n) { ctx.studioLink?.stop('Another novel is open, so the Studio character is no longer linked.'); throw new Error('Another novel is open now.'); } return n; };
      ctx.studioLink?.stop('');
      ctx.studioLink = require('../studio/link.cjs').createLink({
        call: (fn, p, o) => studioClient().call(fn, p, o),
        load: x => sheets.get(own(), x),
        save: sh => sheets.save(own(), sh, lib),
        preview: sh => sheets.preview(own(), sh, null, lib),
        payload: sh => B.applyPayload(sh, lib, studioAssets(), show),
        race: sh => lib.races.get(require('../studio/metahuman.cjs').baseRace(sh) || '') ?? null,
        onSaved: x => send('studio', { saved: x }),
        onStop: reason => send('studio', { stopped: reason }),
      });
      const sheet = sheets.get(n, String(id));
      studioStage = null;
      const r = await ctx.studioLink.start(String(id));
      studioStage = { novel: n, ids: [String(id)] };
      return { ...r, problems: B.partProblems(r.report?.parts, r.report), notes: B.applyPayload(sheet, lib, [], show).metahuman.notes, linked: String(id) };
    },
    // The cast side by side (ADR 109). Nobody is linked: the panel and the sliders belong to one character
    'studio.lineup': async (/** @type {any} */ ids, /** @type {any} */ asked = {}) => {
      const L = require('../studio/lineup.cjs');
      L.pick(ids);
      const show = require('../studio/inside.cjs').wanted(asked);
      const B = require('../studio/bridge.cjs');
      const sheets = require('../builders/sheets.cjs');
      const lib = templateLibrary();
      const n = need();
      ctx.studioLink?.stop('');
      studioStage = null;
      const r = await L.run(ids, {
        load: id => sheets.get(n, id),
        payload: sh => B.applyPayload(sh, lib, studioAssets(), show),
        problems: B.partProblems,
        call: (fn, p, o) => { if (ctx.novel !== n) throw new Error('Another novel is open now.'); return studioClient().call(fn, p, o); },
        onStep: s => send('studio', { lineup: s }),
      });
      studioStage = { novel: n, ids: r.ids };
      return r;
    },
    // Pictures of whoever stands on the stage (ADR 111), into the novel's Art folder. The ages are read again: the sheet may have changed
    'studio.pictures': async (/** @type {any} */ shots) => {
      const n = need(), on = studioStage && studioStage.novel === n ? studioStage.ids : [];
      if (studioShooting) throw new Error('Studio is still taking the pictures before.');
      const P = require('../studio/pictures.cjs'), root = path.join(app.getPath('userData'), 'studio-pictures'), temp = path.join(root, String(Date.now()));
      studioShooting = true;
      try {
        studioTurn = null;
        if (fs.existsSync(root)) for (const old of fs.readdirSync(root)) P.clear(path.join(root, old));   // left over, for example when the app was closed in between
        const people = on.map(id => require('../builders/sheets.cjs').get(n, id));
        const r = await P.take({ novel: n, sheets: people, shots, temp,
          call: (fn, p, o) => { if (studioStage?.ids !== on) throw new Error('Somebody else stands on the stage now.'); return studioClient().call(fn, p, o); },
          freeName: require('../comfy/art.cjs').freeName, onStep: s => send('studio', { pictures: s }) });
        if (r.turn) studioTurn = { novel: n, name: people[0].name, temp, frames: r.turn };
        return r;
      } finally { studioShooting = false; }
    },
    // The character on the stage as a 3D file (ADR 123); with Blender on this PC also as .fbx
    'studio.model': async (/** @type {{ fbx?: boolean }} */ asked) => {
      const n = need(), on = studioStage && studioStage.novel === n ? studioStage.ids : [];
      if (studioShooting) throw new Error('Studio is still busy with the last pictures or file.');
      const exe = asked?.fbx ? blenderExe() : '';
      if (asked?.fbx && !exe) throw new Error('An .fbx needs Blender, which was not found on this PC. Install it (it is free) or pick blender.exe in the Cover studio. The .glb works without it.');
      studioShooting = true;
      try {
        const lib = templateLibrary(), r = await require('../studio/files3d.cjs').take({ novel: n, sheets: on.map(id => require('../builders/sheets.cjs').get(n, id)), blender: exe,
          temp: path.join(app.getPath('userData'), 'studio-models', String(Date.now())), onStep: text => send('studio', { step: text }),
          call: (fn, p, o) => { if (studioStage?.ids !== on) throw new Error('Somebody else stands on the stage now.'); return studioClient().call(fn, p, o); } });
        return { ...r, left: r.left.map((/** @type {string} */ x) => lib.parts?.get(x)?.name.toLowerCase() ?? x) };
      } finally { studioShooting = false; }
    },
    // The turntable (ADR 118): the window asks for the pictures one by one, makes the video and hands it back; null gives up
    'studio.turnFrame': (/** @type {any} */ i) => { if (!studioTurn) throw new Error('There is no turntable to film.'); return require('../studio/pictures.cjs').frame(studioTurn.temp, i); },
    'studio.turnSave': /** @param {any} bytes @param {any} [fps] */ (bytes, fps) => {
      const P = require('../studio/pictures.cjs'), t = studioTurn;
      if (!t) throw new Error('There is no turntable to film.');
      studioTurn = null;
      try { return bytes === null ? '' : P.saveTurn({ novel: t.novel, name: t.name, bytes, seconds: Math.round(t.frames / Math.max(1, Number(fps) || 24)) }); } finally { P.clear(t.temp); }
    },
    // The novel's universe in Studio (M16a, ADR 062): the window sends the places and pictures, Studio reads them from the profile
    'studio.universe': async (/** @type {any} */ world, /** @type {any} */ pictures, /** @type {string} */ to) => {
      const file = require('../studio/worldCache.cjs').write(app.getPath('userData'), need().root, world, pictures);
      ctx.studioLink?.stop('The universe is shown in Studio now.');
      studioStage = null;
      return studioClient().call('universe', { show: file, to: String(to || '') }, { timeoutMs: 300000 });
    },
    'studio.universeGo': (/** @type {{ to?: string, layers?: Record<string, boolean>, close?: boolean }} */ o) => studioClient().call('universe', { ...(o?.to ? { to: String(o.to) } : {}), ...(o?.layers ? { layers: o.layers } : {}), ...(o?.close ? { close: true } : {}) }),
    'studio.unlink': () => { ctx.studioLink?.stop(''); return null; },
    // Registered models for races and parts (M15 15a, ADR 061): kept in the profile, imported by Studio
    'studio.assets': () => require('../studio/assets.cjs').list(app.getPath('userData')),
    'studio.addAsset': (/** @type {any} */ entry) => {
      const lib = templateLibrary();
      return require('../studio/assets.cjs').add(app.getPath('userData'), entry, { races: [...lib.races.keys()], parts: [...(lib.parts?.keys() || [])] });
    },
    'studio.textures': (/** @type {string[]} */ names) => require('../studio/textures.cjs').explain((Array.isArray(names) ? names : []).map(String)),
    'studio.removeAsset': (/** @type {string} */ id) => require('../studio/assets.cjs').remove(app.getPath('userData'), String(id)),
  };
};
