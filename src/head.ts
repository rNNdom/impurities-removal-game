import type { Bump, Character, Crease } from './character';
import { depthAt, depthOf } from './depth';
import { clamp, distance, lerp } from './geometry';
import { SCULPT } from './hideout';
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
export const BACK_DEPTH = 320;
export const ROUNDNESS = 2.4;
/** Ears are flat enough to treat them as a plane at this depth. */
export const EAR_Z = 6;

const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

interface Shape {
  /** Half width of the face at every height, from the top of the skull. */
  widths: Float64Array;
  bumps: Bump[];
  creases: (Crease & { x0: number; x1: number; y0: number; y1: number })[];
}

const shapes = new WeakMap<Character, Shape>();

/** What headZ needs from a character, worked out once: it runs hundreds of thousands of times per face. */
function shapeOf(c: Character): Shape {
  let shape = shapes.get(c);
  if (!shape) {
    const { top, bottom, bumps, creases } = c.relief;
    const widths = new Float64Array(bottom - top + 1);
    for (let i = 0; i < widths.length; i++) {
      const level = top + i + 0.001;
      for (let k = 0; k < c.face.length; k++) {
        const a = c.face[k];
        const b = c.face[(k + 1) % c.face.length];
        if (a.y > level === b.y > level) continue;
        widths[i] = Math.max(widths[i], Math.abs(a.x + ((level - a.y) / (b.y - a.y)) * (b.x - a.x) - ORIGIN.x));
      }
    }
    shape = {
      widths,
      bumps: Object.values(bumps),
      creases: creases.map((crease) => {
        const xs = crease.points.map((p) => p.x);
        const ys = crease.points.map((p) => p.y);
        const reach = crease.width * 3;
        return { ...crease, x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, y0: Math.min(...ys) - reach, y1: Math.max(...ys) + reach };
      }),
    };
    shapes.set(c, shape);
  }
  return shape;
}

/** Half width of the face at height y, read from its outline. */
export function halfWidth(c: Character, y: number): number {
  const { widths } = shapeOf(c);
  const i = clamp(y - c.relief.top, 0, widths.length - 1);
  const low = Math.floor(i);
  return lerp(widths[low], widths[Math.min(low + 1, widths.length - 1)], i - low);
}

/** Depth profile seen from the side: 1 at mid height, 0 at crown and chin. */
export function profile(c: Character, y: number): number {
  const { top, bottom } = c.relief;
  const t = Math.abs((y - (top + bottom) / 2) / ((bottom - top) / 2));
  return t >= 1 ? 0 : (1 - t ** 2.6) ** (1 / 2.6);
}

/** Depth of a wrinkle at a point, shallower towards both ends. */
function creaseDepth(crease: Crease, p: Point): number {
  const { points } = crease;
  let best = Infinity;
  let along = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const length = distance(a, b);
    const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length ** 2, 0, 1);
    const d = Math.hypot(p.x - lerp(a.x, b.x, t), p.y - lerp(a.y, b.y, t));
    if (d < best) [best, along] = [d, (i + t) / (points.length - 1)];
  }
  // One that starts on the centre line carries on over the other half of the face
  const start = points[0].x === 0 ? 1 : smooth(0, 0.3, along);
  return crease.depth * Math.exp(-((best / crease.width) ** 2)) * start * (1 - smooth(0.6, 1, along));
}

export function headZ(c: Character, x: number, y: number): number {
  const map = c.sculpture && depthOf(c.id);
  if (map) return depthAt(map, x, y);
  const w = halfWidth(c, y);
  const dx = Math.abs(x - ORIGIN.x);
  if (w <= 0 || dx >= w) return 0;
  const { bumps, creases } = shapeOf(c);
  const { bridge, lips, depth } = c.relief;
  const side = dx / w;
  const base = depth * profile(c, y) * (1 - side ** ROUNDNESS) ** (1 / ROUNDNESS);

  const down = smooth(440, 680, y);
  let z = lerp(...bridge.height, down) * Math.exp(-((dx / lerp(...bridge.width, down)) ** 2)) *
    smooth(400, 470, y) * (1 - smooth(...bridge.end, y));
  for (const b of bumps) z += b.height * Math.exp(-(((dx - b.x) / b.sx) ** 2) - ((y - b.y) / b.sy) ** 2);
  const { mouth } = c;
  if (dx < mouth.rx * 1.2) {
    const inside = 1 - smooth(mouth.rx * 0.8, mouth.rx * 1.15, dx);
    const level = ((y - mouth.y) / mouth.ry) * 34;
    z += inside * (lips.upper * Math.exp(-(((level + 15) / 11) ** 2)) + lips.lower * Math.exp(-(((level - 17) / 13) ** 2)));
    z -= inside * lips.line * Math.exp(-((level / 5) ** 2));
  }
  for (const crease of creases)
    if (dx > crease.x0 && dx < crease.x1 && y > crease.y0 && y < crease.y1) z -= creaseDepth(crease, { x: dx, y });
  return base + z * (1 - side ** 6);
}

/** Skin or eyelid, whichever is in front: what tools and the pointer touch. */
export function surfaceZ(c: Character, x: number, y: number): number {
  const { upper, sink } = c.eyelids;
  let z = headZ(c, x, y);
  if (c.sculpture) return z; // its eyes are in there already
  for (const eye of c.eyes) {
    const d2 = (x - eye.x) ** 2 + (y - eye.y) ** 2;
    if (d2 < upper ** 2) z = Math.max(z, headZ(c, eye.x, eye.y) - sink + Math.sqrt(upper ** 2 - d2));
  }
  return z;
}

/** Vertical gap between the lids at a given x, or null beside the eye. */
export function eyeOpening(c: Character, index: number, x: number): { top: number; bottom: number } | null {
  const eye = c.eyes[index];
  if (c.sculpture) {
    const { r: radius, up, down } = c.sculpture.eyes[index];
    const r = radius * SCULPT.scale;
    const s = (x - eye.x) / r;
    if (Math.abs(s) >= 1) return null;
    const open = r * Math.sqrt(1 - s * s);
    return { top: eye.y - open * up, bottom: eye.y + open * down };
  }
  const { upper, lower, openUpper, openLower } = c.eyelids;
  const t = (x - eye.x) / upper;
  if (Math.abs(t) >= 1) return null;
  const depth = Math.sqrt(1 - t * t);
  return {
    top: eye.y - upper * depth * Math.sin(openUpper),
    bottom: eye.y + lower * depth * Math.sin(openLower),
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
/** Sculpted ears are where they are; the others, on a plane. */
const earZ = (c: Character, i: Item) => (c.sculpture && depthOf(c.id) ? headZ(c, i.x, i.y) : EAR_Z);
export const itemPosition = (c: Character, i: Item): Vec3 =>
  toWorld(i.x, i.y, onEar(i) ? earZ(c, i) : isEyeItem(i) ? surfaceZ(c, i.x, i.y) : headZ(c, i.x, i.y));
export const itemNormal = (c: Character, i: Item): Vec3 =>
  onEar(i) ? { x: 0, y: 0, z: 1 } : isEyeItem(i) ? surfaceNormal(c, i.x, i.y) : headNormal(c, i.x, i.y);

/**
 * Turn of the camera to look closely at an item, slightly from the side, so whatever comes out is seen in profile.
 * Ears are looked at from the outside: from the other side the camera would end up inside the head.
 */
export function closeUpYaw(c: Character, i: Item): number {
  if (onEar(i)) return i.x < ORIGIN.x ? -0.55 : 0.55;
  const n = itemNormal(c, i);
  const around = Math.atan2(n.x, n.z);
  return clamp(around - Math.sign(around || 1) * 0.55, -1.1, 1.1);
}

/** Where a ray (in head space) meets the face or an ear, whichever comes first, in plane coordinates. */
export function pickFace(c: Character, origin: Vec3, direction: Vec3): Point | null {
  if (direction.z >= -1e-4) return null;
  const at = (t: number) => ({
    x: (origin.x + direction.x * t) / UNIT + ORIGIN.x,
    y: ORIGIN.y - (origin.y + direction.y * t) / UNIT,
    z: (origin.z + direction.z * t) / UNIT,
  });
  const inside = (t: number) => {
    const p = at(t);
    const map = c.sculpture && depthOf(c.id);
    if (map) {
      const z = depthAt(map, p.x, p.y);
      return z > 0 && p.z <= z;
    }
    return Math.abs(p.x - ORIGIN.x) < halfWidth(c, p.y) && p.y > c.relief.top && p.y < c.relief.bottom && p.z <= surfaceZ(c, p.x, p.y);
  };
  // Seen from the side, the cheek is right behind the ear
  const earT = (EAR_Z * UNIT - origin.z) / direction.z;
  const p = at(earT);
  const ear = !(c.sculpture && depthOf(c.id)) && c.ears.some((e) => ((p.x - e.x) / (e.rx + 22)) ** 2 + ((p.y - e.y) / (e.ry + 10)) ** 2 < 1) ? { x: p.x, y: p.y } : null;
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
    if (ear && earT < t) return ear;
    const hit = at(t);
    return { x: hit.x, y: hit.y };
  }
  return ear;
}
