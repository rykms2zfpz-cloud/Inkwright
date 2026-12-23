// Draws a figure with WebGL (ADR 110). No library: one mesh, one light setup, a few colours. Draws only when asked.

const VERTEX = `#version 300 es
in vec3 at; in vec3 normal; uniform mat4 view; uniform mat4 lens; out vec3 n; out vec3 own; out vec3 eye; out vec3 spot;
void main() { spot = at; vec4 p = view * vec4(at, 1.0); n = mat3(view) * normal; own = normal; eye = p.xyz; gl_Position = lens * p; }`;
// Light from the upper left, a cool fill from the right, light from the sky, and a soft edge. Eyes get iris and pupil from their own normals.
const PIXEL = `#version 300 es
precision highp float; in vec3 n; in vec3 own; in vec3 eye; in vec3 spot; uniform vec3 colour; uniform int kind; out vec4 to;
void main() {
  vec3 N = normalize(n), V = normalize(-eye); if (dot(N, V) < 0.0 && kind == 4) N = -N;
  vec3 c = colour; float shine = kind == 1 ? 0.04 : 0.14;
  if (kind == 2) { float f = normalize(own).z; c = f > 0.985 ? vec3(0.01) : f > 0.90 ? colour * 0.9 : vec3(0.86, 0.84, 0.82); shine = 0.8; }
  if (kind >= 3) { float t = atan(spot.x, spot.z); c *= 0.82 + 0.13 * sin(t * 61.0) + 0.09 * sin(t * 143.0 + 1.7); shine = 0.10; }
  vec3 key = normalize(vec3(-0.5, 0.7, 0.75)), fill = normalize(vec3(0.8, 0.1, 0.5));
  float k = max(0.0, dot(N, key) * 0.85 + 0.15), up = N.y * 0.5 + 0.5;
  vec3 light = vec3(1.0, 0.97, 0.92) * k * 0.95 + vec3(0.55, 0.65, 0.85) * max(0.0, dot(N, fill)) * 0.22 + mix(vec3(0.16, 0.14, 0.13), vec3(0.34, 0.35, 0.38), up);
  float s = pow(max(0.0, dot(N, normalize(key + V))), kind == 2 ? 90.0 : 24.0) * shine, rim = pow(1.0 - max(0.0, dot(N, V)), 3.0) * 0.12;
  vec3 o = c * light + s + rim * light; to = vec4(pow(o, vec3(1.0 / 2.2)), 1.0);
}`;
const KINDS = /** @type {const} */ (['skin', 'cloth', 'eyes', 'hair', 'long']);

/** "#rrggbb" as light amounts. @param {string} hex */
const linear = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

/** @param {HTMLCanvasElement} canvas @returns null when this PC's browser part has no WebGL */
export function createDrawer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of /** @type {[number, string][]} */ ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]])) {
    const s = /** @type {WebGLShader} */ (gl.createShader(type));
    gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  const where = (/** @type {string} */ u) => gl.getUniformLocation(program, u);
  const u = { view: where('view'), lens: where('lens'), colour: where('colour'), kind: where('kind') };
  const vao = gl.createVertexArray(), places = gl.createBuffer(), sides = gl.createBuffer(), order = gl.createBuffer();
  gl.bindVertexArray(vao);
  for (const [name, b] of /** @type {[string, WebGLBuffer][]} */ ([['at', places], ['normal', sides]])) {
    const l = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  /** @type {[number, number][]} */ let runs = [];
  return {
    /** @param {{ at: Float32Array, normals: Float32Array, tris: Record<string, Uint16Array> }} body */
    set(body) {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, places); gl.bufferData(gl.ARRAY_BUFFER, body.at, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, sides); gl.bufferData(gl.ARRAY_BUFFER, body.normals, gl.STATIC_DRAW);
      const all = new Uint16Array(KINDS.reduce((n, k) => n + body.tris[k].length, 0));
      let at = 0;
      runs = KINDS.map(k => { const r = /** @type {[number, number]} */ ([at, body.tris[k].length]); all.set(body.tris[k], at); at += r[1]; return r; });
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
    },
    /**
     * @param {{ yaw: number, pitch: number, zoom: number }} eye @param {number} tall the figure's height in cm
     * @param {{ skin: string, cloth: string, eyes: string, hair: string }} colours @param {number} look the height looked at, 0 to 1 of the figure
     */
    draw(eye, tall, colours, look = 0.5) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.useProgram(program); gl.bindVertexArray(vao);
      const f = 1 / Math.tan(0.26), away = tall * 0.54 * f / eye.zoom, near = away * 0.05, end = away + tall * 3;
      const [cy, sy, cp, sp] = [Math.cos(eye.yaw), Math.sin(eye.yaw), Math.cos(eye.pitch), Math.sin(eye.pitch)], mid = -tall * look;
      gl.uniformMatrix4fv(u.view, false, [cy, sp * sy, -cp * sy, 0, 0, cp, sp, 0, sy, -sp * cy, cp * cy, 0, 0, cp * mid, sp * mid - away, 1]);
      gl.uniformMatrix4fv(u.lens, false, [f * canvas.height / canvas.width, 0, 0, 0, 0, f, 0, 0, 0, 0, (end + near) / (near - end), -1, 0, 0, 2 * end * near / (near - end), 0]);
      KINDS.forEach((k, i) => {
        if (!runs[i]?.[1]) return;
        gl.uniform3fv(u.colour, linear(k === 'long' ? colours.hair : colours[k])); gl.uniform1i(u.kind, i);
        gl.drawElements(gl.TRIANGLES, runs[i][1], gl.UNSIGNED_SHORT, runs[i][0] * 2);
      });
    },
    free() { for (const b of [places, sides, order]) gl.deleteBuffer(b); gl.deleteVertexArray(vao); gl.deleteProgram(program); },
  };
}
