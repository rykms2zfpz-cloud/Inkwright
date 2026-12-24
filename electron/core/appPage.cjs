// The addresses the window loads from (ADR 067), instead of file: which could reach the whole PC.
//   app://inkwright/…   the built page (dist/)
//   app://media/Art/…   pictures and clips of the open novel, nothing else of it
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const SCHEME = 'app';
const HOME = 'app://inkwright/index.html';
/** @type {Record<string, string>} */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const MEDIA = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: app://media", 'media-src app://media blob:', "font-src 'self' data:", "connect-src 'self'",
  'frame-src https:', "object-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; ');

/** The address of a picture or clip of the open novel. @param {string} rel */
const mediaUrl = rel => `app://media/${rel.split('/').map(p => encodeURIComponent(p).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/')}`;

/** The file an address stands for, or null. @param {string} address @param {{ dist: string, novelRoot: string }} o */
function fileFor(address, { dist, novelRoot }) {
  /** @type {URL} */ let u;
  /** @type {string} */ let rel;
  try { u = new URL(address); rel = decodeURIComponent(u.pathname).replace(/^\/+/, ''); } catch { return null; }
  if (/[\\:\0]/.test(rel) || rel.split('/').includes('..')) return null;
  if (u.host === 'inkwright') return path.join(dist, rel);
  if (u.host === 'media' && novelRoot && rel.startsWith('Art/') && MEDIA.has(path.extname(rel).toLowerCase())) return path.join(novelRoot, rel);
  return null;
}

/** "bytes=3-5" against a size: the part asked for, 'bad' when it lies outside, null when there is none. @param {string | null} header @param {number} size */
function range(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start >= size || start > end ? 'bad' : { start, end };
}

/** Answers one request of the window. @param {Request} request @param {{ dist: string, novelRoot: string }} o @returns {Promise<Response>} */
async function respond(request, o) {
  const missing = () => new Response('Not found', { status: 404 });
  const file = request.method === 'GET' || request.method === 'HEAD' ? fileFor(request.url, o) : null;
  if (!file) return missing();
  try {
    const st = await fs.promises.stat(file);
    if (!st.isFile()) return missing();
    /** @type {Record<string, string>} */
    const headers = { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'content-security-policy': CSP };
    const part = range(request.headers.get('range'), st.size);
    if (part === 'bad') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${st.size}` } });
    headers['content-length'] = String(part ? part.end - part.start + 1 : st.size);
    if (part) headers['content-range'] = `bytes ${part.start}-${part.end}/${st.size}`;
    const body = request.method === 'HEAD' || !st.size ? null : /** @type {any} */ (Readable.toWeb(fs.createReadStream(file, part || {})));
    return new Response(body, { status: part ? 206 : 200, headers });
  } catch { return missing(); }
}

module.exports = { SCHEME, HOME, mediaUrl, respond };
