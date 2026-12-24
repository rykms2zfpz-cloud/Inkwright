// The source of the main process: main.cjs and the files its calls live in (electron/ipc). For tests that check a rule in the code itself.
import fs from 'fs';

export const files = () => ['electron/main.cjs', ...(fs.existsSync('electron/ipc') ? fs.readdirSync('electron/ipc').filter(f => f.endsWith('.cjs')).map(f => `electron/ipc/${f}`) : [])];
export const mainSource = () => files().map(f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).join('\n');
/** Every call the window can make, by name, in the order of the files. */
export const callNames = (src = mainSource()) => [...src.matchAll(/^ {2,4}'([a-zA-Z0-9]+\.[a-zA-Z0-9]+)':/gm)].map(m => String(m[1]));
