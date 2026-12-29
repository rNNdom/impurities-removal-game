import * as THREE from 'three';
import type { DepthMap } from '../../depth';
import { SCULPT } from '../../hideout';
import { timed } from '../../timing';
import tools from './tools.glsl?raw';

export interface Part {
  id: number;
  min: [number, number, number];
  max: [number, number, number];
  cell: number;
}

/** Cells on both sides of the surface that a distance can tell apart. */
const REACH = 3;
const POINTS = 1024;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;
const FULL_SCREEN = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`;

/*
 * On Windows, shaders go through a compiler that copies every function wherever it is called and unrolls every loop it can.
 * The sculptures are huge, so there it took minutes, or forever, with the browser frozen. Hence two rules here:
 * map() and surf() are called from a single place, and no loop has a length known beforehand (see `endless`).
 */

/** Four slices of the volume per pixel, one in each channel. */
const VOLUME = `
uniform vec3 uMin; uniform float uCell; uniform int uZ;
out vec4 frag;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 d = vec4(0);
  for (int i = 0; i < 4; i++) d += map(uMin + uCell * vec3(at, uZ + i)).x * vec4(equal(ivec4(0, 1, 2, 3), ivec4(i)));
  frag = clamp(d / (uCell * ${REACH * 2}.) + .5, 0., 1.);
}`;

/** Normal, shade of the folds and colour of each vertex. Normals take two bytes each: in one they show steps on shiny skin. */
const SURFACE = `
uniform highp sampler2D uPoints; uniform float uCell;
layout(location = 0) out vec4 outA; layout(location = 1) out vec4 outB; layout(location = 2) out vec4 outC;
vec2 two(float v) { v = clamp(v * .5 + .5, 0., 1.) * 255.; float h = floor(v); return vec2(h / 255., v - h); }
void main() {
  vec3 p = texelFetch(uPoints, ivec2(gl_FragCoord.xy), 0).xyz;
  vec3 n = vec3(0), s = vec3(0), t = vec3(0);
  float e = uCell * .45, o = 0., w = 1., m = 1., wetKind = 0., share = 0.;
  // In turns: 4 for the normal, 6 for the shade of the folds, 1 for what it is and, on the skin, 8 for what there is around.
  // What it is changes from one vertex to the next: asking around it as well turns steps into a soft border
  int turns = uPart == 0 ? 19 : 11;
  for (int i = 0; i < turns; i++) {
    vec3 k = i == 0 ? vec3(1, -1, -1) : i == 1 ? vec3(-1, -1, 1) : i == 2 ? vec3(-1, 1, -1) : vec3(1);
    float j = float(i - 3), far = .019 * j * j, an = float(i - 11) * .7854;
    vec3 off = i < 4 ? k * e : i < 10 ? n * far : i == 10 ? vec3(0) : (s * cos(an) + t * sin(an)) * uCell * (i % 2 == 1 ? 1.7 : .9);
    vec2 hit = map(p + off);
    if (i < 4) n += k * hit.x;
    else if (i < 10) { o += (far - hit.x) * w; w *= .72; }
    else if (i == 10) m = hit.y;
    if (i >= 10 && hit.y != 1.) { share += 1.; wetKind = hit.y; }
    if (i == 3) { n = normalize(n); s = normalize(cross(n, abs(n.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))); t = cross(n, s); }
  }
  float ao = clamp(1. - 1.9 * o, 0., 1.);
  share /= 9.;
  vec3 a = vec3(0), glow = vec3(0); float rough = 0.;
  int kinds = share > 0. ? 2 : 1;
  for (int i = 0; i < kinds; i++) {
    vec3 a1 = vec3(.5), blood = vec3(0), glow1 = vec3(0); float rough1 = .5, wet = .2;
    surf(p, n, ao, i == 1 ? wetKind : uPart == 0 ? 1. : m, a1, rough1, wet, blood, glow1);
    float part = i == 1 ? share : 1. - share;
    a += a1 * part; rough += rough1 * part; glow += glow1 * part;
  }
  outA = vec4(two(n.x), two(n.y));
  outB = vec4(two(n.z), ao, share * (wetKind == 8. ? 1. : .5));
  outC = vec4(sqrt(clamp(a + glow * .5, 0., 1.)), rough);
}`;

/** Looks at it straight from the front, one ray per sample. */
const FRONT = `
uniform vec2 uFrom; uniform float uStep;
out vec4 frag;
void main() {
  vec2 at = uFrom + vec2(1, -1) * uStep * floor(gl_FragCoord.xy);
  float z = 1.4; bool hit = false;
  for (int i = 0; i < 160; i++) {
    float d = map(vec3(at, z)).x;
    if (d < .0008) { hit = true; break; }
    z -= max(d * .6, .0006);
    if (z <= -.2) break;
  }
  float v = hit ? clamp(z / 1.5, 0., 1.) * 255. : 0.;
  frag = vec4(floor(v) / 255., fract(v), hit ? 1. : 0., 1.);
}`;

/** Makes the end of every loop depend on a uniform, always 0, so that no compiler can tell how long it is. */
export const endless = (code: string): string =>
  'uniform int uNil;\n' + code.replace(/(\bfor\s*\([^;]*;[^;<]*<=?\s*)([^;]+);/g, '$1$2 + uNil;');

/** Longer than this and the device is not up to it. */
const PATIENCE = 60_000;

/** Compiles them all at once and in the background, where the browser can: asking for the result too soon would freeze the page. */
async function link(gl: WebGL2RenderingContext, fragments: string[]): Promise<WebGLProgram[]> {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = fragments.map((fragment) => {
    const result = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, FULL_SCREEN], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(result, shader);
    }
    gl.linkProgram(result);
    return result;
  });
  const start = performance.now();
  for (const [i, result] of programs.entries()) {
    const linked = timed(`  compilar escultura ${i + 1}/${programs.length}`);
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(result, parallel.COMPLETION_STATUS_KHR)) {
      if (performance.now() - start > PATIENCE) throw new Error('The sculpture takes too long to prepare');
      await breathe(30);
    }
    if (!gl.getProgramParameter(result, gl.LINK_STATUS))
      throw new Error(gl.getAttachedShaders(result)?.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'The sculpture could not be prepared');
    linked();
  }
  return programs;
}

const breathe = (milliseconds = 0) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Lets the page go on, but only once it has been kept waiting for about a frame: stopping costs time too. */
function pacer(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < 12) return;
    await breathe();
    since = performance.now();
  };
}

/** Turns the sculpture into meshes, on this device and when loading: there is no model file. */
export async function bake(sculpture: string, parts: Part[], frontPart: number): Promise<{ geometries: THREE.BufferGeometry[]; depth: DepthMap }> {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');
  try {
    const [volume, surface, front] = await link(gl, [VOLUME, SURFACE, FRONT].map((main) => HEAD + endless(tools + sculpture + main)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);

    const geometries: THREE.BufferGeometry[] = [];
    for (const part of parts) {
      const size = part.max.map((v, i) => Math.ceil((v - part.min[i]) / part.cell) + 1) as [number, number, number];
      const done = timed(`  esculpir parte ${part.id}`);
      const field = await sample(gl, volume, part, size);
      const { positions, index } = surfaceNets(field, size, part);
      geometries.push(await dress(gl, surface, part, positions, index));
      done();
    }
    const measured = timed('  medir profundidad');
    const depth = await measure(gl, front, frontPart);
    measured();
    // Without a context everything reads as empty
    if (gl.isContextLost()) throw new Error('The graphics card gave up');
    return { geometries, depth };
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

function target(gl: WebGL2RenderingContext, slot: number, width: number, height: number): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + slot, gl.TEXTURE_2D, texture, 0);
  return texture;
}

async function sample(gl: WebGL2RenderingContext, program: WebGLProgram, part: Part, [nx, ny, nz]: [number, number, number]): Promise<Uint8Array> {
  const texture = target(gl, 0, nx, ny);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.useProgram(program);
  gl.viewport(0, 0, nx, ny);
  gl.uniform1i(gl.getUniformLocation(program, 'uPart'), part.id);
  gl.uniform3f(gl.getUniformLocation(program, 'uMin'), ...part.min);
  gl.uniform1f(gl.getUniformLocation(program, 'uCell'), part.cell);
  const z = gl.getUniformLocation(program, 'uZ');
  const slab = new Uint8Array(nx * ny * 4);
  const field = new Uint8Array(nx * ny * nz);
  const pause = pacer();
  for (let from = 0; from < nz; from += 4) {
    gl.uniform1i(z, from);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, slab);
    for (let k = 0; k < 4 && from + k < nz; k++) {
      const base = (from + k) * nx * ny;
      for (let i = 0; i < nx * ny; i++) field[base + i] = slab[i * 4 + k];
    }
    await pause();
  }
  gl.deleteTexture(texture);
  return field;
}

/** Depth of the front of the skin over the plane of the face. */
async function measure(gl: WebGL2RenderingContext, program: WebGLProgram, part: number): Promise<DepthMap> {
  const map = { x: 80, y: 110, step: 2, columns: 421, rows: 461 };
  const texture = target(gl, 0, map.columns, map.rows);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.useProgram(program);
  gl.viewport(0, 0, map.columns, map.rows);
  gl.uniform1i(gl.getUniformLocation(program, 'uPart'), part);
  gl.uniform2f(gl.getUniformLocation(program, 'uFrom'), (map.x - SCULPT.x) / SCULPT.scale, (SCULPT.y - map.y) / SCULPT.scale);
  gl.uniform1f(gl.getUniformLocation(program, 'uStep'), map.step / SCULPT.scale);
  const pixels = new Uint8Array(map.columns * map.rows * 4);
  // In strips: Windows resets a graphics card that is busy for two seconds with the same thing
  const strip = 24;
  const pause = pacer();
  gl.enable(gl.SCISSOR_TEST);
  for (let from = 0; from < map.rows; from += strip) {
    const rows = Math.min(strip, map.rows - from);
    gl.scissor(0, from, map.columns, rows);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, from, map.columns, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels, from * map.columns * 4);
    await pause();
  }
  gl.disable(gl.SCISSOR_TEST);
  gl.deleteTexture(texture);
  const z = new Float32Array(map.columns * map.rows);
  for (let i = 0; i < z.length; i++) if (pixels[i * 4 + 2]) z[i] = Math.max(1, ((pixels[i * 4] + pixels[i * 4 + 1] / 255) / 255) * 1.5 * SCULPT.scale);
  return { ...map, z };
}

/** One vertex per cell the surface crosses, in the middle of its crossings; one quad per crossed edge. */
export function surfaceNets(field: Uint8Array, [nx, ny, nz]: [number, number, number], { min, cell }: Pick<Part, 'min' | 'cell'>): { positions: Float32Array; index: Uint32Array } {
  const LEVEL = 127.5;
  const stride = [1, nx, nx * ny];
  const corners = Array.from({ length: 8 }, (_, i) => (i & 1) + ((i >> 1) & 1) * nx + ((i >> 2) & 1) * nx * ny);
  const edges: [number, number, number][] = [];
  for (let a = 0; a < 8; a++) for (let axis = 0; axis < 3; axis++) if (!(a & (1 << axis))) edges.push([a, a | (1 << axis), axis]);
  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const index: number[] = [];
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const at = x + y * nx + z * nx * ny;
        let mask = 0;
        for (let i = 0; i < 8; i++) if (field[at + corners[i]] < LEVEL) mask |= 1 << i;
        if (mask === 0 || mask === 255) continue;
        const sum = [0, 0, 0];
        let count = 0;
        for (const [a, b, axis] of edges) {
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const [va, vb] = [field[at + corners[a]], field[at + corners[b]]];
          for (let i = 0; i < 3; i++) sum[i] += ((a >> i) & 1) + (i === axis ? (LEVEL - va) / (vb - va) : 0);
          count++;
        }
        vertexOf[at] = positions.length / 3;
        [x, y, z].forEach((v, i) => positions.push(min[i] + (v + sum[i] / count) * cell));
        const here = [x, y, z];
        for (let axis = 0; axis < 3; axis++) {
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
          if (!here[u] || !here[w] || (mask & 1) === ((mask >> (1 << axis)) & 1)) continue;
          const [a, b, c, d] = [at, at - stride[u], at - stride[u] - stride[w], at - stride[w]].map((i) => vertexOf[i]);
          if (mask & 1) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
  return { positions: new Float32Array(positions), index: new Uint32Array(index) };
}

async function dress(gl: WebGL2RenderingContext, program: WebGLProgram, part: Part, positions: Float32Array, index: Uint32Array): Promise<THREE.BufferGeometry> {
  const count = positions.length / 3;
  const rows = Math.ceil(count / POINTS);
  const padded = new Float32Array(POINTS * rows * 4);
  for (let i = 0; i < count; i++) padded.set(positions.subarray(i * 3, i * 3 + 3), i * 4);
  const points = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, points);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, POINTS, rows, 0, gl.RGBA, gl.FLOAT, padded);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const textures = [0, 1, 2].map((slot) => target(gl, slot, POINTS, rows));
  gl.drawBuffers([0, 1, 2].map((slot) => gl.COLOR_ATTACHMENT0 + slot));
  gl.bindTexture(gl.TEXTURE_2D, points);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'uPart'), part.id);
  gl.uniform1f(gl.getUniformLocation(program, 'uCell'), part.cell);
  gl.viewport(0, 0, POINTS, rows);
  gl.enable(gl.SCISSOR_TEST);
  const [a, b, c] = [0, 1, 2].map(() => new Uint8Array(POINTS * rows * 4));
  const strip = 8;
  const pause = pacer();
  for (let from = 0; from < rows; from += strip) {
    const height = Math.min(strip, rows - from);
    gl.scissor(0, from, POINTS, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Read as it goes: all of it at the end would be a single long wait for everything still to be drawn
    [a, b, c].forEach((pixels, slot) => {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + slot);
      gl.readPixels(0, from, POINTS, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels, from * POINTS * 4);
    });
    await pause();
  }
  gl.disable(gl.SCISSOR_TEST);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  for (const slot of [1, 2]) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + slot, gl.TEXTURE_2D, null, 0);
  for (const texture of [...textures, points]) gl.deleteTexture(texture);

  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  /** Shade of the folds, roughness, and where it is: 0 skin, 0.5 mouth and holes, 1 inside the pouch. */
  const extra = new Float32Array(count * 3);
  const two = (high: number, low: number) => ((high + low / 255) / 255) * 2 - 1;
  for (let i = 0; i < count; i++) {
    const k = i * 4;
    normals.set([two(a[k], a[k + 1]), two(a[k + 2], a[k + 3]), two(b[k], b[k + 1])], i * 3);
    colors.set([(c[k] / 255) ** 2, (c[k + 1] / 255) ** 2, (c[k + 2] / 255) ** 2], i * 3);
    extra.set([b[k + 2] / 255, c[k + 3] / 255, b[k + 3] / 255], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}
