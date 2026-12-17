// Stand-in for tools/voice-train/merge.py (Ollama voice tests): writes a "merged" folder and prints its events.
// FAKE_MERGE=space reports too little disk space.
const fs = require('fs');
const path = require('path');
const out = process.argv[process.argv.indexOf('--out') + 1];
if (process.env.FAKE_MERGE === 'space') { console.log(JSON.stringify({ event: 'error', code: 'SPACE', message: 'Merging needs about 25 GB free next to the voice.' })); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
console.log(JSON.stringify({ event: 'start', shards: 2, pairs: 4 }));
for (const i of [1, 2]) { fs.writeFileSync(path.join(out, `model-0000${i}-of-00002.safetensors`), 'x'); console.log(JSON.stringify({ event: 'progress', shard: i, shards: 2, merged: i * 2 })); }
console.log('some log text');
console.log(JSON.stringify({ event: 'done', out, merged: 4 }));
