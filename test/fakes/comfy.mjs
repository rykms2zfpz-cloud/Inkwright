// A fake ComfyUI server for offline tests (HANDOFF Part 5.7): records /prompt, sends progress over the WebSocket
// /ws?clientId=…, and returns a fixture PNG from /history + /view. Speaks just enough of the WebSocket protocol
// (RFC 6455 handshake + unmasked text frames from the server) that Node's built-in WebSocket client accepts it.
import http from 'node:http';
import crypto from 'node:crypto';

// the start of an MP4 file (an ftyp box): enough for tests that save and list clips
export const MP4 = Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex');

// a 1×1 PNG
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// the smallest 3D model: one triangle
export const GLB = (() => {
  const bin = Buffer.alloc(44);
  [0, 0, 0, 2, 0, 0, 0, 2, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  [0, 1, 2].forEach((v, i) => bin.writeUInt16LE(v, 36 + i * 2));
  const text = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: 44 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }] });
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4)), n = (/** @type {number[]} */ ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  return Buffer.concat([n(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a), json, n(bin.length, 0x004e4942), bin]);
})();

function frame(text) {
  const data = Buffer.from(text);
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x81, len]) : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 255]) : null;
  if (!head) throw new Error('frame too big for the fake');
  return Buffer.concat([head, data]);
}

/**
 * @param {{ argv?: string[], models?: Record<string, string[]>, fail?: boolean | ((workflow: any) => boolean), hang?: boolean | ((workflow: any) => boolean), steps?: number, vramFree?: number, video?: boolean, nodes?: string[] }} [o]
 */
export async function fakeComfy({ argv = ['main.py'], models = {}, fail = false, hang = false, steps = 3, vramFree = 11e9, video = false, nodes = [] } = {}) {
  const calls = { prompts: [], interrupts: 0, frees: [], uploads: [], log: [] };
  const sockets = new Map();   // clientId -> socket
  const history = {};
  let n = 0;
  const loaders = {
    CheckpointLoaderSimple: ['ckpt_name', models.checkpoints || ['juggernautXL_ragnarok.safetensors']],
    UNETLoader: ['unet_name', models.diffusion_models || []],
    UnetLoaderGGUF: ['unet_name', models.gguf || []],
    VAELoader: ['vae_name', models.vae || ['sdxl_vae_fp16_fix.safetensors']],
    CLIPLoader: ['clip_name', models.text_encoders || []],
    LoraLoader: ['lora_name', models.loras || []],
    UpscaleModelLoader: ['model_name', models.upscale_models || []],
    CLIPVisionLoader: ['clip_name', models.clip_vision || []],
    LoadBackgroundRemovalModel: ['bg_removal_name', models.background_removal || []],
  };
  const objectInfo = Object.fromEntries(Object.entries(loaders).filter(([k]) => k !== 'UnetLoaderGGUF' || models.gguf)
    .map(([k, [field, list]]) => [k, { input: { required: { [field]: k === 'UNETLoader' ? ['COMBO', { options: list }] : [list, {}] } } }]));
  for (const k of ['KSampler', 'CLIPTextEncode', 'EmptyLatentImage', 'VAEDecode', 'SaveImage', 'LoadImage', 'EmptySD3LatentImage', 'ImageUpscaleWithModel']) objectInfo[k] = { input: { required: {} } };
  // the nodes of the Wan 2.2 clip workflow, in a ComfyUI new enough to have them
  for (const k of nodes) objectInfo[k] ??= { input: { required: {} } };
  if (video) for (const k of ['LoraLoaderModelOnly', 'ModelSamplingSD3', 'WanImageToVideo', 'KSamplerAdvanced', 'CreateVideo', 'SaveVideo']) objectInfo[k] = { input: { required: {} } };

  const send = (id, msg) => { const s = sockets.get(id); if (s && !s.destroyed) s.write(frame(JSON.stringify(msg))); };
  const body = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
  const json = (res, v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    calls.log.push(`${req.method} ${url.pathname}`);
    if (url.pathname === '/system_stats') return json(res, { system: { os: 'nt', comfyui_version: '0.44.0', python_version: '3.12', argv }, devices: [{ name: 'cuda:0 NVIDIA GeForce RTX 3080 Ti', type: 'cuda', vram_total: 12e9, vram_free: vramFree }] });
    if (url.pathname === '/object_info') return json(res, objectInfo);
    if (url.pathname === '/prompt' && req.method === 'POST') {
      const p = JSON.parse((await body(req)).toString());
      calls.prompts.push(p);
      const id = `p${++n}`;
      json(res, { prompt_id: id, number: n, node_errors: {} });
      setTimeout(() => {
        send(p.client_id, { type: 'execution_start', data: { prompt_id: id } });
        for (let i = 1; i <= steps; i++) send(p.client_id, { type: 'progress', data: { value: i, max: steps, prompt_id: id, node: '3' } });
        if (typeof hang === 'function' ? hang(p.prompt) : hang) return;   // a ComfyUI that froze: no result, ever
        if (typeof fail === 'function' ? fail(p.prompt) : fail) { send(p.client_id, { type: 'execution_error', data: { prompt_id: id, exception_message: 'CUDA out of memory' } }); history[id] = { status: { status_str: 'error', completed: false }, outputs: {} }; return; }
        if (Object.values(p.prompt).some(x => x.class_type === 'SaveGLB')) history[id] = { status: { status_str: 'success', completed: true }, outputs: { 9: { '3d': [{ filename: `model_${n}.glb`, subfolder: '', type: 'output' }] } } };
        else {
        const isVideo = Object.values(p.prompt).some(x => x.class_type === 'SaveVideo');
        history[id] = { status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: `inkwright_${String(n).padStart(5, '0')}_.${isVideo ? 'mp4' : 'png'}`, subfolder: '', type: 'output' }], ...(isVideo ? { animated: [true] } : {}) } } };
        }
        send(p.client_id, { type: 'executing', data: { node: null, prompt_id: id } });
      }, 20);
      return;
    }
    if (url.pathname.startsWith('/history/')) { const id = url.pathname.slice(9); return json(res, history[id] ? { [id]: history[id] } : {}); }
    if (url.pathname === '/view') { if (/[.]glb$/.test(url.searchParams.get('filename') || '')) { res.writeHead(200, { 'content-type': 'model/gltf-binary' }); return res.end(GLB); } const mp4 = /[.]mp4$/.test(url.searchParams.get('filename') || ''); res.writeHead(200, { 'content-type': mp4 ? 'video/mp4' : 'image/png' }); return res.end(mp4 ? MP4 : PNG); }
    if (url.pathname === '/interrupt') { calls.interrupts++; return json(res, {}); }
    if (url.pathname === '/free') { calls.frees.push(JSON.parse((await body(req)).toString() || '{}')); return json(res, {}); }
    if (url.pathname === '/upload/image') { const b = await body(req); calls.uploads.push(b.length); return json(res, { name: 'ref.png', subfolder: 'inkwright', type: 'input' }); }
    json(res, { error: 'not found' }, 404);
  });
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('error', () => { /* the client went away: nothing to clean up in a fake */ });
    socket.on('data', d => { if ((d[0] & 0x0f) === 8) socket.end(); });   // close frame
    sockets.set(url.searchParams.get('clientId'), socket);
    socket.write(frame(JSON.stringify({ type: 'status', data: { status: { exec_info: { queue_remaining: 0 } }, sid: url.searchParams.get('clientId') } })));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, calls, close: () => { for (const s of sockets.values()) s.destroy(); return new Promise(r => server.close(r)); } };
}
