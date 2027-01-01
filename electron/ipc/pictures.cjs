// Pictures: portraits and moments (ComfyUI), covers, series covers and A+ pictures.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const appPage = require('../core/appPage.cjs');
const title3d = require('../core/title3d.cjs');

/** The image model the author chose for a style. @param {{ imageModels?: Record<string, string> }} s @param {string} style */
const imageModel = (s, style) => s.imageModels?.[style];

/** @param {any} ctx */
module.exports = ctx => {
  const { FONT_DIR, NO_SOLID, blenderExe, comfyBase, comfyHost, comfyInstalls, comfyLog, coverState, coverWindow, gpuDeps, jobs, need, photo, pictureData, printPDF, renderEbookCover, solidTitle } = ctx;

  /** A bake-off run as the window sees it: blind while judging, with standings once done. @param {any} r */
  function imageBakeView(r) {
    const ib = require('../comfy/imageBakeoff.cjs');
    return { ...ib.blind(r), standings: r.done ? ib.standings(app.getPath('userData'), r) : null };
  }
  /**
   * A picture from the novel's Art folder cropped and sized for an A+ module. Selling the book is commercial use, so the
   * cover's license block applies (ADR 018). @param {any} n @param {{ module: string, file: string, focus: string }} o
   */
  function aplusImage(n, o) {
    const { nativeImage } = require('electron');
    const ap = require('../core/aplus.cjs');
    const module = ap.MODULES.find(m => m.id === o?.module);
    if (!module) throw new Error('Pick an A+ module.');
    const art = require('../core/coverExport.cjs').coverArt(n, String(o.file || ''));
    if (!art) throw new Error('Pick a picture.');
    const src = nativeImage.createFromPath(art.abs);
    if (src.isEmpty()) throw new Error(`The picture ${art.rel} could not be read.`);
    const size = src.getSize();
    const focus = ['top', 'middle', 'bottom'].includes(o.focus) ? o.focus : 'middle';
    const img = src.crop(ap.cropRect(size, module, focus)).resize({ width: module.width, height: module.height, quality: 'best' });
    const warnings = ap.sourceWarnings(size, module, focus);
    if (art.rel === require('../core/coverExport.cjs').spec(n).art) warnings.push('This is your cover picture. KDP wants A+ pictures that aren’t already on the page, so pick another one.');
    return { img, module, warnings };
  }
  /** Style, license filter and the bake-off winner for the novel's images. @param {any} n @param {string} [style] */
  function imageOpts(n, style) {
    const s = settings.get();
    const st = style || n.settings.imageStyle || s.imageStyle;
    return { style: st, monetizing: s.monetize !== false, prefer: imageModel(s, st) || '' };
  }

  return {
    'images.status': async () => {
      const c = require('../comfy/client.cjs');
      const s = settings.get();
      const base = comfyHost();
      const installs = comfyInstalls();
      const probe = await c.probe(base);
      if (!probe.running) return { installs, probe, picks: null };
      const art = require('../comfy/art.cjs');
      const m = await c.models(base);
      const picks = Object.fromEntries(Object.keys(art.STYLES).map(st => { const x = art.pickModel(m, { style: st, monetizing: s.monetize !== false, prefer: imageModel(s, st) }); return [st, x && { id: x.id, title: x.title, file: x.file, license: x.license }]; }));
      return { installs, probe, picks, counts: { checkpoints: m.checkpoints.length, diffusion: m.diffusion_models.length, loras: m.loras.length } };
    },
    'images.start': () => jobs.start('comfy', async (/** @type {Job} */ job) => { job.result = { base: await comfyBase((/** @type {any} */ m) => job.setStage(m)) }; job.setStage('ComfyUI is running.'); }).snapshot(),
    'images.portrait': (/** @type {string} */ name, /** @type {{ extra?: string, style?: string }} */ o = {}) => jobs.start('image', async (/** @type {Job} */ job) => {
      const n = need();
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      job.setStage(`Painting a portrait of ${name}`);
      job.result = await require('../comfy/art.cjs').renderPortrait(n, name, { ...imageOpts(n, o.style), extra: o.extra || '' }, {
        ...gpuDeps(job, base),
      });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    // a painted version of a picture from Studio, in the novel's style (ADR 119)
    'images.repaint': (/** @type {string} */ file, /** @type {{ extra?: string, style?: string }} */ o = {}) => jobs.start('image', async (/** @type {Job} */ job) => {
      const n = need();
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      job.setStage('Painting the picture from Studio');
      job.result = await require('../comfy/art.cjs').repaint(n, file, { ...imageOpts(n, o.style), extra: o.extra || '' }, { ...gpuDeps(job, base) });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    'images.cast': () => {
      const n = need();
      const art = require('../comfy/art.cjs');
      return require('../ai/minorGate.cjs').bibleFrom(n).map((b, _i, people) => { const p = art.portraitPrompt(n, b.name, { people }); return { name: b.name, age: b.age, look: b.appearance, ok: p.ok, message: p.ok ? '' : /** @type {any} */ (p).message }; });
    },
    'images.models': async (/** @type {string} */ style) => {
      const c = require('../comfy/client.cjs');
      const base = comfyHost();
      if (!(await c.probe(base)).running) return null;
      return require('../comfy/art.cjs').modelsFor(await c.models(base), { style, monetizing: settings.get().monetize !== false });
    },
    'images.install': (/** @type {string} */ id) => jobs.start('download', async (/** @type {Job} */ job) => {
      const model = require('../comfy/art.cjs').catalog().find((/** @type {any} */ m) => m.id === id);
      if (!model) throw new Error('This model is not in the catalog.');
      const inst = comfyInstalls()[0];
      if (!inst) throw new Error('ComfyUI was not found on this PC. Pick its folder in Settings › Images first.');
      const c = require('../comfy/client.cjs');
      const addOn = (await c.probe(comfyHost())).running ? require('../comfy/art.cjs').missingAddOn(model, (await c.models(comfyHost())).nodes) : null;
      if (addOn) throw new Error(`${model.title} needs the ComfyUI add-on ${addOn.name}, which is not installed. Add it in ComfyUI first; nothing was downloaded.`);
      job.setStage(`Downloading ${model.title} into ${inst.root}`);
      job.result = await require('../comfy/download.cjs').installModel(inst, model, { signal: job.signal,
        onProgress: (d, t, file) => { job.progress = t ? d / t : 0; job.stage = `${file}: ${(d / 1e9).toFixed(1)} of ${(t / 1e9).toFixed(1)} GB`; job.changed(); } });
      job.setStage(`${model.title} is installed. ComfyUI sees it on its next job.`);
    }).snapshot(),
    'images.moments': () => require('../comfy/art.cjs').moments(need()),
    'images.moment': (/** @type {string} */ id) => jobs.start('image', async (/** @type {Job} */ job) => {
      const n = need();
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      job.setStage('Painting a story moment');
      job.result = await require('../comfy/art.cjs').renderMoment(n, id, imageOpts(n), {
        ...gpuDeps(job, base),
      });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    // clips (M10, ADR 022): Wan 2.2 image→video from Inkwright's own pictures, one now or a queue for later
    'images.clipStatus': async () => {
      const n = need();
      const video = require('../comfy/video.cjs');
      const base = comfyHost();
      /** @type {any} */
      let wan = { ok: false, missing: [], checked: false };
      try { if ((await require('../comfy/client.cjs').probe(base)).running) wan = { ...video.findWan(await require('../comfy/client.cjs').models(base)), checked: true }; } catch { /* ComfyUI not running: checked when it is */ }
      return { wan, clips: video.clips(n).map((/** @type {any} */ c) => ({ ...c, url: appPage.mediaUrl(c.file) })), queue: video.queue(n).items };
    },
    'images.clip': (/** @type {string} */ file, /** @type {string} */ motion, /** @type {number} */ seconds) => jobs.start('clip', async (/** @type {Job} */ job) => {
      const n = need();
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      job.setStage('Making a clip (a few minutes)');
      job.result = await require('../comfy/video.cjs').renderClip(n, { file, motion, seconds }, {
        ...gpuDeps(job, base),
      });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    'images.clipQueue': (/** @type {string} */ file, /** @type {string} */ motion, /** @type {number} */ seconds) => require('../comfy/video.cjs').enqueue(need(), { file, motion, seconds }).items,
    'images.clipDequeue': (/** @type {string} */ id) => require('../comfy/video.cjs').dequeue(need(), id).items,
    'images.clipRun': () => jobs.start('clip', async (/** @type {Job} */ job) => {
      const n = need();
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      const done = await require('../comfy/video.cjs').runQueue(n, {
        ...gpuDeps(job, base),
      });
      job.result = { done };
      job.setStage(`${done.length} clip(s) made`);
    }).snapshot(),
    // Image bake-off (ADR 027): blind pairs of pictures from 2–4 image models, local Elo; test pictures stay in the profile
    'imagebake.current': () => { const r = require('../comfy/imageBakeoff.cjs').latest(app.getPath('userData')); return r && imageBakeView(r); },
    'imagebake.subjects': () => require('../comfy/imageBakeoff.cjs').SUBJECTS,
    'imagebake.choices': async (/** @type {string} */ style) => {
      const c = require('../comfy/client.cjs');
      const base = comfyHost();
      if (!(await c.probe(base)).running) return null;
      return require('../comfy/imageBakeoff.cjs').choices(await c.models(base), { style, monetizing: settings.get().monetize !== false });
    },
    'imagebake.start': (/** @type {any} */ o) => jobs.start('imagebake', async (/** @type {Job} */ job) => {
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      const r = await require('../comfy/imageBakeoff.cjs').run(app.getPath('userData'), o, {
        ...gpuDeps(job, base), monetizing: settings.get().monetize !== false,
      });
      job.result = imageBakeView(r);
    }).snapshot(),
    'imagebake.image': (/** @type {string} */ id, /** @type {string} */ entry) => {
      const img = require('electron').nativeImage.createFromPath(require('../comfy/imageBakeoff.cjs').imagePath(app.getPath('userData'), id, entry));
      if (img.isEmpty()) throw new Error('That bake-off picture is gone.');
      return `data:image/jpeg;base64,${img.resize({ width: Math.min(900, img.getSize().width), quality: 'best' }).toJPEG(88).toString('base64')}`;
    },
    'imagebake.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => imageBakeView(require('../comfy/imageBakeoff.cjs').vote(app.getPath('userData'), id, i, pick)),
    // 3D models from words or a picture (ADR 124): { what } is painted first, { file } is one of Inkwright's own pictures
    'images.models3d': async () => {
      const n = need(), m = require('../comfy/model3d.cjs'), c = require('../comfy/client.cjs'), base = comfyHost();
      const can = (await c.probe(base)).running ? m.find(await c.models(base)) : null;   // not running: checked when it is
      return { id: m.ID, can, sizeGB: Math.round(m.catalog().files.reduce((/** @type {number} */ s, /** @type {any} */ f) => s + f.size, 0) / 1e8) / 10, models: m.list(n) };
    },
    'images.model3d': (/** @type {{ what?: string, file?: string, light?: boolean }} */ o) => jobs.start('image', async (/** @type {Job} */ job) => {
      const n = need(), m = require('../comfy/model3d.cjs'), base = await comfyBase((/** @type {any} */ x) => job.setStage(x)), deps = gpuDeps(job, base), can = m.find(await require('../comfy/client.cjs').models(base));
      if (!can.ok) throw new Error('This needs TRELLIS.2 in ComfyUI. The section “3D models” on the Images page says what is missing.');   // before anything is painted
      let file = String(o?.file || '');
      if (!file) { job.setStage('Painting it'); file = (await m.paint(n, String(o?.what || ''), imageOpts(n), deps)).file; }
      job.setStage('Building the 3D model (about a minute)');
      job.result = await m.make(n, file, { ...deps, light: !!o?.light });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    'images.modelBytes': (/** @type {string} */ file) => fs.readFileSync(require('../comfy/model3d.cjs').place(need(), file)),
    'images.showModel': (/** @type {string} */ file) => { shell.showItemInFolder(require('../comfy/model3d.cjs').place(need(), file)); },
    'images.log': () => { const f = comfyLog(); if (!fs.existsSync(f)) return false; shell.showItemInFolder(f); return true; },
    'images.gallery': () => require('../comfy/art.cjs').gallery(need()),
    'images.reference': (/** @type {string} */ file) => require('../comfy/art.cjs').setReference(need(), file),
    // Cover studio (M9, ADR 018/019): text-free art from ComfyUI, type set by Inkwright, files measured after export
    'cover.get': () => coverState(need()),
    'cover.set': (/** @type {Record<string, any>} */ patch) => { require('../core/coverExport.cjs').saveSpec(need(), patch); return coverState(need()); },
    'cover.paint': (/** @type {string} */ idea) => jobs.start('image', async (/** @type {Job} */ job) => {
      const n = need();
      const ce = require('../core/coverExport.cjs');
      const spec = ce.saveSpec(n, { idea });
      const base = await comfyBase((/** @type {any} */ m) => job.setStage(m));
      job.setStage('Painting cover art (no text: Inkwright sets the title)');
      job.result = await require('../comfy/art.cjs').renderCover(n, { book: spec.title, idea, ...imageOpts(n), titlePosition: spec.titlePosition }, {
        ...gpuDeps(job, base),
      });
      ce.saveSpec(n, { art: job.result.file });
      job.setStage(`Saved ${job.result.file}`);
    }).snapshot(),
    // The title in gold, steel, stone… made by Blender on this PC (ADR 113)
    'cover.title3d': () => jobs.start('title3d', async (/** @type {Job} */ job) => {
      const n = need(), ce = require('../core/coverExport.cjs'), spec = ce.spec(n), exe = blenderExe();
      if (!exe) throw new Error('Blender was not found on this PC. Install it (it is free), or pick blender.exe.');
      job.setStage('Blender is making the 3D title (less than a minute with a graphics card)');
      const r = await title3d.render(exe, { title: spec.title, material: spec.titleLook }, { signal: job.signal });
      const file = `Upload/Covers/${require('../core/novel.cjs').safeName(spec.title)} - 3D title ${spec.titleLook}.png`;
      n.writeRaw(file, r.png);
      ce.saveSpec(n, { title3d: { material: spec.titleLook, key: title3d.key(spec.title, spec.titleLook), file, lines: r.lines, width: r.width, height: r.height } });
      job.result = { file };
      job.setStage(`Saved ${file}`);
    }).snapshot(),
    'cover.preview': async () => {
      const n = need();
      const r = await renderEbookCover(n, false);
      const small = require('electron').nativeImage.createFromBuffer(r.jpeg).resize({ width: 480, quality: 'best' });
      return { image: `data:image/jpeg;base64,${small.toJPEG(85).toString('base64')}`, warnings: r.warnings, contrast: r.contrast };
    },
    // A wide banner from the cover picture (ADR 165): shown first, saved only when asked
    'cover.banner': async (/** @type {{ part?: number, words?: boolean, save?: boolean }} */ pick) => {
      const n = need(), ce = require('../core/coverExport.cjs'), layout = require('../core/coverLayout.cjs'), { nativeImage } = require('electron');
      const spec = ce.spec(n), art = ce.coverArt(n, spec.art), size = layout.BANNER;
      if (!art) throw new Error('Pick or paint a cover picture first.');
      if (pick?.words !== false && spec.titleLook && !coverState(n).title3d.ready) throw new Error(NO_SOLID);
      const html = layout.banner({ ...spec, artUrl: pictureData(art.abs), ...solidTitle(n, spec) }, pick || {}, { fontDir: FONT_DIR });
      const img = await coverWindow(html, size, async (/** @type {any} */ _w, /** @type {() => Promise<Buffer>} */ shot) => nativeImage.createFromBuffer(await shot()));
      const width = art.pixels?.width || nativeImage.createFromPath(art.abs).getSize().width;
      const soft = width < size.width * 0.6 ? `The picture is only ${width} px wide, so the banner will look soft.` : '';
      if (!pick?.save) return { image: `data:image/jpeg;base64,${img.resize({ width: 900, quality: 'best' }).toJPEG(85).toString('base64')}`, soft, file: '' };
      let jpeg = img.toJPEG(92);
      for (let q = 84; jpeg.length >= size.maxBytes && q >= 60; q -= 8) jpeg = img.toJPEG(q);
      const px = ce.jpegSize(jpeg);
      if (px?.width !== size.width || px?.height !== size.height) throw new Error(`The banner rendered at ${px?.width} × ${px?.height} px instead of ${size.width} × ${size.height}. Nothing was saved.`);
      const file = `Upload/Covers/${require('../core/novel.cjs').safeName(spec.title || n.title())} - banner${pick.words === false ? ' without words' : ''}.jpg`;
      n.writeRaw(file, jpeg);
      shell.showItemInFolder(n.abs(file));
      return { image: '', soft, file };
    },
    // A brief for a human designer (ADR 091): a PDF in Upload/Covers. Nothing is sent anywhere.
    'cover.brief': async () => {
      const n = need(), st = coverState(n), brief = require('../core/artBrief.cjs');
      const url = (/** @type {string} */ abs) => `data:image/jpeg;base64,${photo(abs, 900).data.toString('base64')}`;
      const faces = require('../comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.reference), chosen = Array.isArray(st.spec.briefPeople) ? st.spec.briefPeople : [];
      const people = require('../ai/minorGate.cjs').bibleFrom(n).filter(p => chosen.includes(p.name)).map(p => { const f = faces.find((/** @type {any} */ g) => g.character === p.name); return { ...p, picture: f ? url(n.abs(f.file)) : '' }; });
      const html = brief.html({ spec: st.spec, dims: st.dims, estimated: st.estimated, ...brief.story(n), people, picture: st.art ? url(n.abs(st.art.file)) : '' });
      const file = `Upload/Covers/${require('../core/novel.cjs').safeName(st.spec.title || n.title())} - brief for the designer.pdf`;
      fs.mkdirSync(path.dirname(n.abs(file)), { recursive: true });
      await printPDF(html, 8.27, 11.69, n.abs(file));
      shell.showItemInFolder(n.abs(file));
      return file;
    },
    'cover.export': async () => {
      const n = need();
      const ce = require('../core/coverExport.cjs');
      const st = coverState(n);
      if (st.artError) throw new Error(st.artError);
      if (!st.dims) throw new Error(st.sizeError || 'Set the trim size, paper and page count first.');
      if (st.spec.titleLook && !st.title3d.ready) throw new Error(NO_SOLID);
      const name = require('../core/novel.cjs').safeName(st.spec.title || n.title());
      const eb = await renderEbookCover(n, true);
      const problems = ce.checkEbook(eb.jpeg);
      const jpg = `Upload/Covers/${name} - eBook cover.jpg`;
      n.writeRaw(jpg, eb.jpeg);
      const pdf = `Upload/Covers/${name} - paperback cover ${st.spec.trim} ${st.dims.pages}p ${st.spec.paper}.pdf`;
      const art = ce.coverArt(n, st.spec.art);
      const html = require('../core/coverLayout.cjs').wrap({ ...st.spec, artUrl: art ? pictureData(art.abs) : '', ...solidTitle(n, st.spec) }, st.dims, { fontDir: FONT_DIR });
      const bytes = await coverWindow(html, { width: Math.round(st.dims.width * 96), height: Math.round(st.dims.height * 96) },
        (/** @type {any} */ w) => w.webContents.printToPDF({ pageSize: { width: st.dims.width, height: st.dims.height }, printBackground: true, preferCSSPageSize: true }));
      problems.push(...ce.checkWrap(bytes, st.dims));
      n.writeRaw(pdf, bytes);
      if (problems.length) throw new Error(`The cover files were written but don’t match KDP’s sizes: ${problems.join(' ')}`);
      shell.showItemInFolder(n.abs(pdf));
      return { files: [jpg, pdf], warnings: eb.warnings, dims: st.dims };
    },
    // Series branding presets (ADR 026): one look across the books of a series; other books' folders are only read
    'series.save': (/** @type {string} */ name) => { require('../core/series.cjs').saveFromCover(app.getPath('userData'), need(), name); return coverState(need()); },
    'series.update': () => { require('../core/series.cjs').updateFromCover(app.getPath('userData'), need()); return coverState(need()); },
    'series.apply': (/** @type {string} */ id) => { require('../core/series.cjs').apply(app.getPath('userData'), need(), id); return coverState(need()); },
    'series.adopt': () => { require('../core/series.cjs').adopt(app.getPath('userData'), need()); return coverState(need()); },
    'series.remove': (/** @type {string} */ id) => { require('../core/series.cjs').remove(app.getPath('userData'), id); return coverState(need()); },
    'series.forget': (/** @type {string} */ id, /** @type {string} */ folder) => { require('../core/series.cjs').forget(app.getPath('userData'), id, folder); return 'ok'; },
    'series.overview': (/** @type {string} */ id) => {
      const { nativeImage } = require('electron');
      return require('../core/series.cjs').overview(app.getPath('userData'), id).map((/** @type {any} */ b) => {
        let image = '';
        if (b.file) { const img = nativeImage.createFromPath(b.file); if (!img.isEmpty()) image = `data:image/jpeg;base64,${img.resize({ height: 640, quality: 'best' }).toJPEG(85).toString('base64')}`; }
        return { number: b.number, title: b.title, folder: b.folder, gone: b.gone, image, current: !!ctx.novel && path.resolve(b.folder).toLowerCase() === path.resolve(ctx.novel.root).toLowerCase() };
      });
    },
    // A+ content (ADR 028): pictures cropped to KDP's module sizes, under 2 MB at 300 DPI, and a text check; never uploaded
    'aplus.get': () => {
      const n = need();
      const ap = require('../core/aplus.cjs');
      const pics = require('../comfy/art.cjs').gallery(n).map((/** @type {any} */ g) => ({ file: g.file, kind: g.kind, license: g.license, title: g.title || g.character || g.book || '' }));
      /** @type {string[]} */
      let exported = [];
      try { exported = fs.readdirSync(n.abs('Upload/A+ Content')).filter(f => /.jpe?g$/i.test(f)); } catch { /* nothing exported yet */ }
      return { modules: ap.MODULES, pictures: pics, coverArt: require('../core/coverExport.cjs').spec(n).art || '', exported };
    },
    'aplus.check': (/** @type {string} */ text) => require('../core/aplus.cjs').checkText(text),
    'aplus.preview': (/** @type {{ module: string, file: string, focus: string }} */ o) => {
      const r = aplusImage(need(), o);
      return { image: `data:image/jpeg;base64,${r.img.resize({ width: Math.min(r.module.width, 640), quality: 'best' }).toJPEG(85).toString('base64')}`, warnings: r.warnings };
    },
    'aplus.export': (/** @type {{ module: string, file: string, focus: string, slot?: number }} */ o) => {
      const n = need();
      const ap = require('../core/aplus.cjs');
      const r = aplusImage(n, o);
      const bytes = ap.fitUnder(q => ap.setDpi(r.img.toJPEG(q), ap.DPI), ap.MAX_BYTES);
      const problems = ap.checkFile(bytes, r.module);
      if (problems.length) throw new Error(`Nothing was saved: ${problems.join(' ')}`);
      const book = require('../core/novel.cjs').safeName(require('../core/coverExport.cjs').spec(n).title || n.title());
      const slot = r.module.count > 1 ? ` ${Math.max(1, Math.min(r.module.count, Number(o.slot) || 1))}` : '';
      const file = `Upload/A+ Content/${book} - ${r.module.id}${slot}.jpg`;
      n.writeRaw(file, bytes);
      return { file, kb: Math.round(bytes.length / 1024), warnings: r.warnings };
    },
  };
};
