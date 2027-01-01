// The only bridge between the window and the main process: one `call` plus a few event streams.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

/** What the main process says about this copy when it opens the window (ADR 173). @param {string} name */
const given = name => process.argv.find(a => a.startsWith(`--inkwright-${name}=`))?.split('=')[1] || '';

contextBridge.exposeInMainWorld('inkwright', {
  edition: given('edition'),
  platform: given('platform'),
  // Returns the plain answer { ok, value } or { ok: false, error, code, cancelled }. The page (src/api.js) turns a
  // failure into an Error: an Error thrown here would lose `code` and `cancelled` on its way through contextBridge.
  invoke: (/** @type {string} */ name, /** @type {unknown[]} */ args) => ipcRenderer.invoke('call', name, args),
  // Files dropped onto the window (ADR 092). Windows names their paths, and only for files the author really dropped: the page can't make one up.
  dropped: (/** @type {Iterable<File>} */ files) => ipcRenderer.invoke('dropped', [...files].slice(0, 200).map(f => webUtils.getPathForFile(f)).filter(Boolean)),
  on: (/** @type {string} */ channel, /** @type {(data: any) => void} */ fn) => {
    if (!['job', 'stream', 'files-changed', 'update', 'focus', 'studio', 'flush', 'open-novel', 'undo', 'changed'].includes(channel)) return () => {};
    const h = (/** @type {unknown} */ _e, /** @type {unknown} */ data) => fn(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
