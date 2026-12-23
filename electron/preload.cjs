// The only bridge between the window and the main process: one `call` plus a few event streams.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('inkwright', {
  // Returns the plain answer { ok, value } or { ok: false, error, code, cancelled }. The page (src/api.js) turns a
  // failure into an Error: an Error thrown here would lose `code` and `cancelled` on its way through contextBridge.
  invoke: (name, args) => ipcRenderer.invoke('call', name, args),
  on: (channel, fn) => {
    if (!['job', 'stream', 'files-changed', 'update', 'focus', 'studio', 'flush', 'open-novel'].includes(channel)) return () => {};
    const h = (_e, data) => fn(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
