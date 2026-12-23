// Reads the 3D models Inkwright makes (.glb: one piece, one picture of its colours) and draws them with WebGL (ADR 124).
// No library; other people's files with several pieces, skeletons or compression are not shown, only kept.

const SIZES = /** @type {Record<string, number>} */ ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 });
const TYPES = /** @type {Record<number, any>} */ ({ 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array });

/** @param {Uint8Array} bytes @returns {{ at: Float32Array, normals: Float32Array, uv: Float32Array | null, order: Uint32Array, picture: Blob | null, middle: number[], reach: number }} */
export function readGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), no = () => new Error('This model can’t be shown here. Open the file in a 3D program.');
  if (bytes.length < 28 || view.getUint32(0, true) !== 0x46546c67) throw no();
  const long = view.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))), start = 28 + long;
  const pieces = (j.meshes || []).flatMap((/** @type {any} */ m) => m.primitives), p = pieces[0];
  if (pieces.length !== 1 || j.skins?.length || j.extensionsRequired?.length || (p.mode ?? 4) !== 4 || p.indices === undefined) throw no();
  const part = (/** @type {number} */ i) => { const b = j.bufferViews[i]; return { from: start + (b.byteOffset || 0), long: b.byteLength, step: b.byteStride }; };
  const read = (/** @type {number | undefined} */ i) => {
    if (i === undefined) return null;
    const a = j.accessors[i], b = part(a.bufferView), T = TYPES[a.componentType], n = a.count * SIZES[a.type];
    if (!T || (b.step && b.step !== SIZES[a.type] * T.BYTES_PER_ELEMENT)) throw no();
    const from = b.from + (a.byteOffset || 0);
    return new T(bytes.slice(from, from + n * T.BYTES_PER_ELEMENT).buffer);   // a copy, because numbers must start at even places
  };
  const at = /** @type {Float32Array} */ (read(p.attributes.POSITION)), order = Uint32Array.from(/** @type {any} */ (read(p.indices)));
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  at.forEach((v, i) => { const k = i % 3; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; });
  const colours = j.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture?.index, img = colours === undefined ? null : j.images[j.textures[colours].source], pic = img && img.bufferView !== undefined ? part(img.bufferView) : null;
  return { at, order, normals: read(p.attributes.NORMAL) || flat(at, order), uv: read(p.attributes.TEXCOORD_0), picture: pic && new Blob([/** @type {any} */ (bytes.slice(pic.from, pic.from + pic.long))], { type: img.mimeType }),
    middle: low.map((v, k) => (v + high[k]) / 2), reach: Math.hypot(...low.map((v, k) => high[k] - v)) / 2 || 1 };
}

/** Which way each corner faces, from the triangles around it. @param {Float32Array} at @param {Uint32Array} order */
function flat(at, order) {
  const n = new Float32Array(at.length);
  for (let t = 0; t < order.length; t += 3) {
    const [a, b, c] = [order[t] * 3, order[t + 1] * 3, order[t + 2] * 3], u = [0, 1, 2].map(k => at[b + k] - at[a + k]), v = [0, 1, 2].map(k => at[c + k] - at[a + k]);
    [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].forEach((x, k) => { for (const i of [a, b, c]) n[i + k] += x; });
  }
  return n;
}

const VERTEX = `#version 300 es
in vec3 at; in vec3 normal; in vec2 uv; uniform mat4 view; uniform mat4 lens; out vec3 n; out vec3 eye; out vec2 spot;
void main() { spot = uv; vec4 p = view * vec4(at, 1.0); n = mat3(view) * normal; eye = p.xyz; gl_Position = lens * p; }`;
const PIXEL = `#version 300 es
precision highp float; in vec3 n; in vec3 eye; in vec2 spot; uniform sampler2D colours; uniform bool painted; out vec4 to;
void main() {
  vec3 N = normalize(n), V = normalize(-eye), c = painted ? pow(texture(colours, spot).rgb, vec3(2.2)) : vec3(0.45);
  if (dot(N, V) < 0.0) N = -N;
  vec3 key = normalize(vec3(-0.5, 0.7, 0.75)), fill = normalize(vec3(0.8, 0.1, 0.5));
  vec3 light = vec3(1.0, 0.97, 0.92) * max(0.0, dot(N, key)) * 0.95 + vec3(0.55, 0.65, 0.85) * max(0.0, dot(N, fill)) * 0.3 + mix(vec3(0.22), vec3(0.42), N.y * 0.5 + 0.5);
  float s = pow(max(0.0, dot(N, normalize(key + V))), 32.0) * 0.12; to = vec4(pow(c * light + s, vec3(1.0 / 2.2)), 1.0);
}`;

/** @param {HTMLCanvasElement} canvas @param {ReturnType<typeof readGlb>} m @param {ImageBitmap | null} picture */
export function drawGlb(canvas, m, picture) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('This PC offers no 3D drawing (WebGL).');
  const program = gl.createProgram();
  for (const [type, text] of /** @type {[number, string][]} */ ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]])) { const s = /** @type {WebGLShader} */ (gl.createShader(type)); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program); gl.useProgram(program);
  const vao = gl.createVertexArray(), made = [];
  gl.bindVertexArray(vao);
  for (const [name, list, n] of /** @type {[string, Float32Array | null, number][]} */ ([['at', m.at, 3], ['normal', m.normals, 3], ['uv', m.uv, 2]])) {
    const l = gl.getAttribLocation(program, name);
    if (!list || l < 0) continue;
    const b = gl.createBuffer(); made.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0);
  }
  const order = gl.createBuffer(); made.push(order);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.order, gl.STATIC_DRAW);
  const texture = gl.createTexture();
  if (picture) { gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  gl.uniform1i(gl.getUniformLocation(program, 'painted'), picture && m.uv ? 1 : 0);
  const view = gl.getUniformLocation(program, 'view'), lens = gl.getUniformLocation(program, 'lens');
  return {
    /** @param {{ yaw: number, pitch: number, zoom: number }} eye */
    draw(eye) {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      const f = 1 / Math.tan(0.3), away = m.reach * f * 1.05 / eye.zoom, near = away * 0.02, end = away + m.reach * 4, [x, y, z] = m.middle;
      const [cy, sy, cp, sp] = [Math.cos(eye.yaw), Math.sin(eye.yaw), Math.cos(eye.pitch), Math.sin(eye.pitch)];
      const r = [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy], mid = [0, 1, 2].map(k => -(r[k] * x + r[3 + k] * y + r[6 + k] * z));
      gl.uniformMatrix4fv(view, false, [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, mid[0], mid[1], mid[2] - away, 1]);
      gl.uniformMatrix4fv(lens, false, [f * canvas.height / canvas.width, 0, 0, 0, 0, f, 0, 0, 0, 0, (end + near) / (near - end), -1, 0, 0, 2 * end * near / (near - end), 0]);
      gl.drawElements(gl.TRIANGLES, m.order.length, gl.UNSIGNED_INT, 0);
    },
    free() { for (const b of made) gl.deleteBuffer(b); gl.deleteTexture(texture); gl.deleteVertexArray(vao); gl.deleteProgram(program); },
  };
}
