import type { Character } from './character';
import { clamp, lerp } from './geometry';
import type { Item, Point } from './types';

/**
 * The front of the head is a height field z = headZ(x, y) over the same 1000 x 1200 plane the
 * generator uses. Everything (mesh, impurities, pointer picking) shares this one function.
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** World units per plane unit. World is centred on the face, Y up, Z towards the viewer. */
export const UNIT = 0.01;
export const ORIGIN = { x: 500, y: 600 };
export const HEAD = { top: 130, bottom: 1002, frontDepth: 270, backDepth: 320, roundness: 2.4 };
/** Ears are flat enough to treat them as a plane at this depth. */
export const EAR_Z = 6;
/** Eyelids are spheres sitting in their sockets, rotated open around the X axis. */
export const EYELID = { ball: 60, upper: 66, lower: 64.2, sink: 27, openUpper: 0.5, openLower: 0.42 };

const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const widthTables = new WeakMap<Character, Float64Array>();

/** Half width of the face at height y, read from its outline. */
export function halfWidth(c: Character, y: number): number {
  let table = widthTables.get(c);
  if (!table) {
    table = new Float64Array(HEAD.bottom - HEAD.top + 1);
    for (let i = 0; i < table.length; i++) {
      const level = HEAD.top + i + 0.001;
      for (let k = 0; k < c.face.length; k++) {
        const a = c.face[k];
        const b = c.face[(k + 1) % c.face.length];
        if (a.y > level === b.y > level) continue;
        table[i] = Math.max(table[i], Math.abs(a.x + ((level - a.y) / (b.y - a.y)) * (b.x - a.x) - ORIGIN.x));
      }
    }
    widthTables.set(c, table);
  }
  const i = clamp(y - HEAD.top, 0, table.length - 1);
  const low = Math.floor(i);
  return lerp(table[low], table[Math.min(low + 1, table.length - 1)], i - low);
}

/** Depth profile seen from the side: 1 at mid height, 0 at crown and chin. */
export function profile(y: number): number {
  const t = Math.abs((y - (HEAD.top + HEAD.bottom) / 2) / ((HEAD.bottom - HEAD.top) / 2));
  return t >= 1 ? 0 : (1 - t ** 2.6) ** (1 / 2.6);
}

export function headZ(c: Character, x: number, y: number): number {
  const w = halfWidth(c, y);
  const dx = Math.abs(x - ORIGIN.x);
  if (w <= 0 || dx >= w) return 0;
  const side = dx / w;
  const base = HEAD.frontDepth * profile(y) * (1 - side ** HEAD.roundness) ** (1 / HEAD.roundness);
  const bump = (cx: number, cy: number, sx: number, sy: number, height: number) =>
    height * Math.exp(-(((dx - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);

  const bridge = smooth(440, 680, y);
  let z =
    bump(110, 436, 95, 28, 16) + // brow ridge
    bump(138, 520, 66, 44, -44) + // eye sockets
    bump(185, 655, 85, 70, 20) + // cheeks
    bump(272, 430, 50, 90, -12) + // temples
    lerp(8, 72, bridge) * Math.exp(-((dx / (22 + bridge * 14)) ** 2)) * smooth(400, 470, y) * (1 - smooth(692, 738, y)) +
    bump(0, 684, 42, 34, 34) + // nose tip
    bump(52, 702, 24, 22, 32) + // nose wings
    bump(32, 717, 15, 10, -46) + // nostrils
    bump(0, 820, 120, 75, 20) + // muzzle
    bump(0, 765, 10, 20, -5) + // philtrum
    bump(0, 895, 60, 14, -9) +
    bump(0, 945, 62, 36, 28); // chin
  if (dx < 125) {
    const mouth = 1 - smooth(78, 112, dx);
    z += mouth * (13 * Math.exp(-(((y - 825) / 11) ** 2)) + 17 * Math.exp(-(((y - 857) / 13) ** 2)));
    z -= mouth * 13 * Math.exp(-(((y - 840) / 5) ** 2));
  }
  return base + z * (1 - side ** 6);
}

/** Skin or eyelid, whichever is in front: what tools and the pointer touch. */
export function surfaceZ(c: Character, x: number, y: number): number {
  let z = headZ(c, x, y);
  for (const eye of c.eyes) {
    const d2 = (x - eye.x) ** 2 + (y - eye.y) ** 2;
    if (d2 < EYELID.upper ** 2) z = Math.max(z, headZ(c, eye.x, eye.y) - EYELID.sink + Math.sqrt(EYELID.upper ** 2 - d2));
  }
  return z;
}

/** Vertical gap between the lids at a given x, or null beside the eye. */
export function eyeOpening(c: Character, index: number, x: number): { top: number; bottom: number } | null {
  const eye = c.eyes[index];
  const t = (x - eye.x) / EYELID.upper;
  if (Math.abs(t) >= 1) return null;
  const depth = Math.sqrt(1 - t * t);
  return {
    top: eye.y - EYELID.upper * depth * Math.sin(EYELID.openUpper),
    bottom: eye.y + EYELID.lower * depth * Math.sin(EYELID.openLower),
  };
}

export function surfaceNormal(c: Character, x: number, y: number): Vec3 {
  return normalFrom(surfaceZ, c, x, y);
}

export function headNormal(c: Character, x: number, y: number): Vec3 {
  return normalFrom(headZ, c, x, y);
}

function normalFrom(depth: typeof headZ, c: Character, x: number, y: number): Vec3 {
  const e = 3;
  const dzdx = (depth(c, x + e, y) - depth(c, x - e, y)) / (2 * e);
  const dzdy = (depth(c, x, y + e) - depth(c, x, y - e)) / (2 * e);
  const length = Math.hypot(dzdx, dzdy, 1);
  return { x: -dzdx / length, y: dzdy / length, z: 1 / length };
}

export const toWorld = (x: number, y: number, z: number): Vec3 => ({
  x: (x - ORIGIN.x) * UNIT,
  y: (ORIGIN.y - y) * UNIT,
  z: z * UNIT,
});

export const isEyeItem = (item: Item) => item.kind === 'crust' || item.kind === 'grime';
const onEar = (item: Item) => item.kind === 'ear';
export const itemPosition = (c: Character, i: Item): Vec3 =>
  toWorld(i.x, i.y, onEar(i) ? EAR_Z : isEyeItem(i) ? surfaceZ(c, i.x, i.y) : headZ(c, i.x, i.y));
export const itemNormal = (c: Character, i: Item): Vec3 =>
  onEar(i) ? { x: 0, y: 0, z: 1 } : isEyeItem(i) ? surfaceNormal(c, i.x, i.y) : headNormal(c, i.x, i.y);

/** Where a ray (in head space) meets the face or an ear, in plane coordinates. */
export function pickFace(c: Character, origin: Vec3, direction: Vec3): Point | null {
  if (direction.z >= -1e-4) return null;
  const at = (t: number) => ({
    x: (origin.x + direction.x * t) / UNIT + ORIGIN.x,
    y: ORIGIN.y - (origin.y + direction.y * t) / UNIT,
    z: (origin.z + direction.z * t) / UNIT,
  });
  const inside = (t: number) => {
    const p = at(t);
    return Math.abs(p.x - ORIGIN.x) < halfWidth(c, p.y) && p.y > HEAD.top && p.y < HEAD.bottom && p.z <= surfaceZ(c, p.x, p.y);
  };
  const enter = (420 * UNIT - origin.z) / direction.z;
  const leave = -origin.z / direction.z;
  const steps = 90;
  let before = enter;
  for (let i = 0; i <= steps; i++) {
    let t = lerp(enter, leave, i / steps);
    if (!inside(t)) {
      before = t;
      continue;
    }
    for (let k = 0; k < 14; k++) {
      const middle = (before + t) / 2;
      if (inside(middle)) t = middle;
      else before = middle;
    }
    const p = at(t);
    return { x: p.x, y: p.y };
  }
  const ear = at((EAR_Z * UNIT - origin.z) / direction.z);
  return c.ears.some((e) => ((ear.x - e.x) / (e.rx + 22)) ** 2 + ((ear.y - e.y) / (e.ry + 10)) ** 2 < 1)
    ? { x: ear.x, y: ear.y }
    : null;
}
