// Dev check: starts Inkwright on a throwaway profile with a sample novel, clicks through every screen and saves
// screenshots to the folder given as the first argument. Run: npx electron scripts/snap.cjs <outDir>
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'inkwright-snaps'));
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-profile-'));
app.setPath('userData', profile);

// A sample novel with a finished-looking plan, three chapters and a roadmap.
const { createNovel } = require('../electron/core/novel.cjs');
const planner = require('../electron/core/planner.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const roadmap = require('../electron/core/roadmap.cjs');
const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-lib-'));
const n = createNovel(lib, 'The Salt Ledger');
const s = planner.fresh('The Salt Ledger', { spark: 'A courier in a salt-mining city keeps a ledger of debts owed to the dead.' });
planner.apply(s, { react: 'A ledger of debts owed to the dead is a great engine: every entry is a promise the story has to pay.', set: [
  { key: 'core.premise', value: 'Mara Venn carries messages through Hask, a city cut into a salt mountain, and secretly records what the living owe the dead.' },
  { key: 'core.genre', value: 'Low fantasy mystery; secondary: slow-burn progression.' }],
  add: [{ list: 'characters', name: 'Mara Venn', fields: [{ key: 'role', value: 'Protagonist, courier' }, { key: 'want', value: 'to clear her mother’s debt' }] }, { list: 'characters', name: 'Oren Tull', fields: [{ key: 'role', value: 'Ledger keeper' }] }],
  next: { topic: 'spark', problem: 'The payout decides what every chapter has to deliver: readers stay for one feeling above all.', question: 'What should readers come back for, chapter after chapter?', multi: false,
    options: [{ title: 'Unravelling the mystery', detail: 'Each chapter pays one clue and opens a sharper question about who owes the dead.', recommended: true }, { title: 'Mara’s rise', detail: 'Slow, earned power: every debt she settles grants a sliver of the dead’s memory.' }, { title: 'Found family', detail: 'The couriers’ guild becomes the family Mara never had, and the debts threaten them all.' }] } }, '[START]');
n.store('setup.json', s);
planner.writeDocs(n, s);
planner.syncRoadmap(n, s);
const PROSE = i => `Mara pushed the door open and the cold came in with her. "Shut it," Oren said, not looking up from the ledger.\n\nShe shut it. The salt dust on her boots left grey prints on his floor, and she watched him notice them, suddenly very aware of every one.\n\n* * *\n\nThe ledger was older than the city. It smelled of tallow and something sweeter that she had never been able to name. Line ${i}.`;
for (const t of ['The Cold Door', 'What the Dead Are Owed', 'Salt and Silver']) n.write(n.nextChapterPath(t), `# ${t}

${Array.from({ length: 6 }, (_, k) => PROSE(k)).join('\n\n')}

┌───────────────┐
│ Debt recorded │
│ Weight: 3     │
└───────────────┘

She said, *quietly*, "It's **mine**."
`, 'claude', 'Sample');
const map = roadmap.normalize(n.load('roadmap.json', null));
const add = pipeline.toAdditions(map, { events: [{ title: 'Mara enters the ledger house', summary: 'She brings the dead man’s token.', who: ['Mara Venn'] }, { title: 'Oren refuses the debt', summary: 'He will not record it.', who: ['Oren Tull'] }] }, n.chapterPaths()[0]);
roadmap.mergeAdditions(map, add, n.chapterPaths(), p => n.read(p));
n.store('roadmap.json', map);
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ onboarded: true, recent: [n.root], novelsFolder: lib }));

require('../electron/main.cjs');

const wait = ms => new Promise(r => setTimeout(r, ms));
app.on('browser-window-created', (_e, win) => {
  if (app.__snapped) return; app.__snapped = true; // only the main window (not the hidden PDF window)
  win.webContents.once('did-finish-load', async () => {
    const js = code => win.webContents.executeJavaScript(code).catch(e => console.log('js error', e.message));
    const click = text => js(`(() => { const b = [...document.querySelectorAll('button, .tile, .option')].find(x => x.textContent.replace(/^[^\\p{L}\\p{N}]+/u, '').trim().startsWith(${JSON.stringify(text)})); if (b) { b.click(); return true; } return false; })()`);
    const snap = async name => { await wait(900); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, name + '.png'), img.toPNG()); console.log('snap', name); };
    try {
      await js(`window.__errors = []; window.addEventListener('error', e => window.__errors.push(String(e.error && e.error.stack || e.message)));`);
      win.setSize(1440, 900);
      await wait(1500);
      await snap('01-library');
      await click('The Salt Ledger');
      await wait(800);
      await snap('02-plan');
      await click('Unravelling the mystery');
      await snap('03-plan-picked');
      await click('Plan');
      await snap('03b-plan');
      await click('Unravelling the mystery');
      await snap('03c-plan-picked');
      await click('Write');
      await wait(1500);
      await snap('04-write');
      // Round trip: type in the rich editor, let it save, compare the file.
      const before = n.read(n.chapterPaths()[2]);
      await js(`(() => { const p = document.querySelector('.prose'); p.focus(); const s = window.getSelection(); s.selectAllChildren(p); s.collapseToEnd(); document.execCommand('insertText', false, ' The end.'); })()`);
      await wait(2500);
      const after = n.read(n.chapterPaths()[2]);
      fs.writeFileSync(path.join(out, 'roundtrip-before.md'), before); fs.writeFileSync(path.join(out, 'roundtrip-after.md'), after);
      console.log('roundtrip changed:', before !== after);
      // Print PDF
      const book = require('../electron/core/book.cjs');
      const ph = book.printHTML(n);
      const pw = new BrowserWindow({ show: false });
      await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(ph.html));
      const pdf = await pw.webContents.printToPDF({ pageSize: { width: ph.width, height: ph.height }, printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
      fs.writeFileSync(path.join(out, 'book.pdf'), pdf); pw.destroy();
      console.log('pdf bytes', pdf.length);
      await click('Style');
      await wait(1500);
      await snap('05-write-style');
      await click('E-book');
      await snap('06-ebook');
      await click('Roadmap');
      await wait(1200);
      await snap('07-roadmap');
      await click('Style & voice');
      await snap('08-style-lab');
      await click('Notes desk');
      await snap('09-notes');
      await click('Publish');
      await snap('10-publish');
      await click('Book');
      await snap('11-book');
      await click('Settings');
      await wait(1500);
      await snap('12-settings');
      const errors = await js('window.__errors || []');
      console.log('errors', JSON.stringify(errors));
    } catch (e) { console.log('snap failed', e); }
    app.quit();
  });
  win.webContents.on('console-message', (e) => { const m = e.message ?? arguments[2]; if (e.level === 'error' || e.level === 3) console.log('console:', m); });
});
