import * as THREE from 'three';
import type { Character } from '../../character';
import { depthOf, setDepth } from '../../depth';
import { FOLD, POUCH, SCULPT, toPouch } from '../../pouch';
import { bake, type Part } from './bake';
import zib from './zib.glsl?raw';

const SOURCES: Record<string, { code: string; parts: Part[] }> = {
  zib: {
    code: zib,
    parts: [
      { id: 0, min: [-1.42, -2, -1], max: [1.42, 1.78, 1.22], cell: 0.0165 },
      { id: 1, min: [-1.95, -3.1, -1.2], max: [1.95, -1.3, 1.05], cell: 0.034 },
      { id: 2, min: [-1.35, -1, -0.1], max: [1.35, 0.7, 1.2], cell: 0.0125 },
    ],
  },
};

export interface Sculpture {
  skin: THREE.BufferGeometry;
  /** Clothes, teeth and what sticks to the nose. */
  rest: THREE.BufferGeometry[];
}

const ready = new Map<string, Sculpture>();
const pending = new Map<string, Promise<void>>();

export const sculptureOf = (c: Character): Sculpture | undefined => ready.get(c.id);

/** Models a sculpted character, once. Everyone else is always ready. */
export function prepareSculpture(c: Character): Promise<void> {
  if (!c.sculpture || ready.has(c.id)) return Promise.resolve();
  let work = pending.get(c.id);
  if (!work) {
    work = model(c).finally(() => pending.delete(c.id));
    pending.set(c.id, work);
  }
  return work;
}

async function model(c: Character): Promise<void> {
  const { code, parts } = SOURCES[c.id];
  const { geometries, depth } = await bake(code, parts);
  // Eyes are not part of the skin, and the hole of the pouch is not there while it is shut
  const { z, columns, x: x0, y: y0, step } = depth;
  const [ct, st, cr, sr] = [Math.cos(POUCH.turn), Math.sin(POUCH.turn), Math.cos(POUCH.roll), Math.sin(POUCH.roll)];
  for (let i = 0; i < z.length; i++) {
    const x = (x0 + (i % columns) * step - SCULPT.x) / SCULPT.scale;
    const y = (SCULPT.y - y0 - Math.floor(i / columns) * step) / SCULPT.scale;
    for (const eye of c.sculpture!.eyes) {
      const d2 = (x - eye.x) ** 2 + (y - eye.y) ** 2;
      if (d2 < eye.r ** 2) z[i] = Math.max(z[i], (eye.z + Math.sqrt(eye.r ** 2 - d2)) * SCULPT.scale);
    }
    const q = toPouch({ x, y, z: POUCH.z + 0.2 });
    const across = (q.y - FOLD.middle) / (FOLD.halfY + 0.05);
    if ((q.x / FOLD.halfX) ** 2 + across ** 2 > 1) continue;
    const level = 0.26 - across * 0.08;
    z[i] = Math.max(z[i], (POUCH.z + (level + st * (cr * (x - POUCH.x) + sr * (y - POUCH.y))) / ct) * SCULPT.scale);
  }
  setDepth(c.id, depth);

  const [skin, ...rest] = geometries;
  for (const g of geometries) {
    const s = SCULPT.scale / 100;
    g.scale(s, s, s).translate(0, (600 - SCULPT.y) / 100, 0);
  }
  // What the skin of the game needs to know: where each point is on the plane, and whether it can be seen from the front
  const position = skin.getAttribute('position');
  const normal = skin.getAttribute('normal');
  const face = new Float32Array(position.count * 2);
  const front = new Float32Array(position.count);
  const map = depthOf(c.id)!;
  for (let i = 0; i < position.count; i++) {
    const [px, py] = [500 + position.getX(i) * 100, 600 - position.getY(i) * 100];
    face.set([px, py], i * 2);
    const at = Math.round((py - map.y) / step) * columns + Math.round((px - map.x) / step);
    front[i] = normal.getZ(i) > 0.02 && position.getZ(i) * 100 > (map.z[at] ?? 1e3) - 14 ? 1 : 0;
  }
  skin.setAttribute('aFace', new THREE.BufferAttribute(face, 2));
  skin.setAttribute('aFront', new THREE.BufferAttribute(front, 1));
  skin.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
  ready.set(c.id, { skin, rest });
}
