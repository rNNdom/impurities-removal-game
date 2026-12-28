import * as THREE from 'three';
import { distance, lerp } from '../geometry';
import { createRng } from '../rng';
import type { Point } from '../types';

/** Area of the face plane covered by the layer textures, and its resolution (2 units per texel). */
export const LAYER_AREA = { x: 150, y: 270, w: 700, h: 760 };
const W = 350;
const H = 380;
const TEXEL = LAYER_AREA.w / W;

const CHANNELS = {
  irritation: [0, 0], moisture: [0, 1], foam: [0, 2], cream: [0, 3],
  dust: [1, 2], dry: [1, 3],
} as const;
export type Channel = keyof typeof CHANNELS;

/** What currently covers the skin, painted on the CPU and displaced and shaded by the skin material. */
export class SkinLayers {
  private readonly data = [new Uint8Array(W * H * 4), new Uint8Array(W * H * 4)];
  readonly textures = this.data.map((d) => {
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  });
  private clock = 0;

  clear(channel?: Channel): void {
    if (!channel) {
      this.data.forEach((d) => d.fill(0));
      this.textures.forEach((t) => (t.needsUpdate = true));
      return;
    }
    const [index, offset] = CHANNELS[channel];
    const d = this.data[index];
    for (let i = offset; i < d.length; i += 4) d[i] = 0;
    this.textures[index].needsUpdate = true;
  }

  /** Copy of everything on the skin, to put it back later with restore(). */
  snapshot(): Uint8Array[] {
    return this.data.map((d) => d.slice());
  }

  restore(snapshot: Uint8Array[]): void {
    this.data.forEach((d, i) => d.set(snapshot[i]));
    this.textures.forEach((t) => (t.needsUpdate = true));
  }

  /** Adds (or, with a negative amount, removes) a soft disc. `hardness` is the solid share of it. */
  splat(channel: Channel, p: Point, radius: number, amount: number, hardness = 0.35): void {
    const [index, offset] = CHANNELS[channel];
    const d = this.data[index];
    const cx = (p.x - LAYER_AREA.x) / TEXEL;
    const cy = (p.y - LAYER_AREA.y) / TEXEL;
    const r = radius / TEXEL;
    // Leaves a clean border: clamped sampling would smear it over the rest of the head.
    const x1 = Math.min(W - 2, Math.ceil(cx + r));
    const y1 = Math.min(H - 2, Math.ceil(cy + r));
    for (let y = Math.max(1, Math.floor(cy - r)); y <= y1; y++)
      for (let x = Math.max(1, Math.floor(cx - r)); x <= x1; x++) {
        const t = Math.hypot(x - cx, y - cy) / r;
        if (t >= 1) continue;
        const f = t < hardness ? 1 : 1 - (t - hardness) / (1 - hardness);
        const i = (y * W + x) * 4 + offset;
        d[i] = Math.max(0, Math.min(255, d[i] + amount * 255 * f * f * (3 - 2 * f)));
      }
    this.textures[index].needsUpdate = true;
  }

  stroke(channel: Channel, a: Point, b: Point, radius: number, amount: number, hardness?: number): void {
    const steps = Math.max(1, Math.ceil(distance(a, b) / (radius * 0.3)));
    for (let i = 1; i <= steps; i++)
      this.splat(channel, { x: lerp(a.x, b.x, i / steps), y: lerp(a.y, b.y, i / steps) }, radius, amount, hardness);
  }

  /** Skin slowly drinks the cream. */
  update(dt: number, foamFades: boolean): void {
    this.clock += dt;
    if (this.clock < 0.1) return;
    this.clock = 0;
    const a = this.data[0];
    let changed = false;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] > 0) {
        a[i + 3] = Math.max(0, a[i + 3] - 5);
        a[i + 1] = Math.min(200, a[i + 1] + 4);
        changed = true;
      }
      if (foamFades && a[i + 2] > 0) {
        a[i + 2] = Math.max(0, a[i + 2] - 6);
        changed = true;
      }
    }
    if (changed) this.textures[0].needsUpdate = true;
  }
}

/** Tileable noise. R: pores, G: soft clumps, B: grain, A: bubbles. */
export function createNoiseTexture(): THREE.DataTexture {
  const N = 256;
  const rng = createRng(7);
  const data = new Uint8Array(N * N * 4);

  const clumps = new Float32Array(N * N);
  let weight = 0;
  for (const cells of [8, 16, 32, 64]) {
    const lattice = Float32Array.from({ length: cells * cells }, () => rng());
    const strength = 8 / cells;
    weight += strength;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = (x / N) * cells;
        const v = (y / N) * cells;
        const x0 = Math.floor(u);
        const y0 = Math.floor(v);
        const fx = (u - x0) ** 2 * (3 - 2 * (u - x0));
        const fy = (v - y0) ** 2 * (3 - 2 * (v - y0));
        const at = (i: number, j: number) => lattice[(j % cells) * cells + (i % cells)];
        clumps[y * N + x] +=
          strength * lerp(lerp(at(x0, y0), at(x0 + 1, y0), fx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
      }
  }

  /** Distance field to scattered dots, wrapped around the edges. */
  const dots = (count: number, min: number, max: number) => {
    const field = new Float32Array(N * N);
    for (let k = 0; k < count; k++) {
      const [cx, cy, r] = [rng() * N, rng() * N, lerp(min, max, rng())];
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const t = Math.hypot(x - cx, y - cy) / r;
          const i = ((y + N) % N) * N + ((x + N) % N);
          if (t < 1) field[i] = Math.max(field[i], Math.sqrt(1 - t * t));
        }
    }
    return field;
  };
  const pores = dots(900, 2, 4.2);
  const bubbles = dots(1500, 3, 9);

  for (let i = 0; i < N * N; i++) {
    data[i * 4] = 255 * (1 - pores[i]);
    data[i * 4 + 1] = (255 * clumps[i]) / weight;
    data[i * 4 + 2] = 255 * rng();
    data[i * 4 + 3] = 255 * bubbles[i];
  }
  const texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
