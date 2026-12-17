// Stand-in for llama.cpp's convert_lora_to_gguf.py (Voice Lab C7 tests): writes a small "GGUF" to --outfile.
// FAKE_CONVERT=fail exits with an error.
const fs = require('fs');
const i = process.argv.indexOf('--outfile');
process.stderr.write('INFO:lora-to-gguf:Loading base model\n');
if (process.env.FAKE_CONVERT === 'fail') { process.stderr.write('KeyError: lm_head\n'); process.exit(1); }
fs.writeFileSync(process.argv[i + 1], Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(60, 1)]));
