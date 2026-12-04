// Renders resources/icon.png (512×512) from an SVG with Electron. Run: npx electron scripts/icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9643a"/><stop offset="1" stop-color="#8f3f1d"/></linearGradient></defs>
<rect x="16" y="16" width="480" height="480" rx="104" fill="url(#g)"/>
<path d="M352 96c-70 18-150 92-178 196l-22 84 70-56c84-34 148-114 160-208z" fill="#fff8ef"/>
<path d="M174 292c30-48 80-110 150-160" stroke="#c9643a" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M120 404c40-10 80-8 120 0s92 8 152-6" stroke="#fff8ef" stroke-width="18" fill="none" stroke-linecap="round"/>
</svg>`;
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise(r => setTimeout(r, 400));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  fs.writeFileSync(path.join(__dirname, '..', 'resources', 'icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  app.quit();
});
