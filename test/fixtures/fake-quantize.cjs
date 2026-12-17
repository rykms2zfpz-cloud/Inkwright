// Stand-in for llama-quantize (Ollama voice tests): <in.gguf> <out.gguf> <type> → a smaller "GGUF".
// FAKE_QUANTIZE=fail exits with an error.
const fs = require('fs');
const [, , input, out, type] = process.argv;
process.stdout.write(`main: quantizing '${input}' to '${out}' as ${type}\n`);
if (process.env.FAKE_QUANTIZE === 'fail') { process.stderr.write('llama_model_quantize: failed to quantize: unknown model architecture\n'); process.exit(1); }
fs.writeFileSync(out, Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(20, 2)]));
