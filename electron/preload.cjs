// The only bridge between the window and the main process: one `call` plus a few event streams.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('inkwright', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke('call', name, args);
    if (!r.ok) { const e = new Error(r.error); e.cancelled = r.cancelled; throw e; }
    return r.value;
  },
  on: (channel, fn) => {
    if (!['job', 'stream', 'files-changed', 'update'].includes(channel)) return () => {};
    const h = (_e, data) => fn(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
