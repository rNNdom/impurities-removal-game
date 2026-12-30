import * as THREE from 'three';
import type { Character } from '../../character';
import { depthOf, setDepth } from '../../depth';
import { SCULPT } from '../../hideout';
import { bake, type Part } from './bake';
import brontes from './brontes.glsl?raw';
import seta from './seta.glsl?raw';
import triz from './triz.glsl?raw';
import vlado from './vlado.glsl?raw';
import zib from './zib.glsl?raw';

type Role = 'skin' | 'rest' | 'lid' | 'comb' | 'monocle' | 'bell' | 'duck';

/** `front` is the part whose depth is what tools rest on. */
const SOURCES: Record<string, { code: string; front: number; parts: (Part & { role: Role })[] }> = {
  zib: {
    code: zib,
    front: 0,
    parts: [
      { id: 0, role: 'skin', min: [-1.42, -2, -1], max: [1.42, 1.78, 1.22], cell: 0.0165 },
      { id: 1, role: 'rest', min: [-1.95, -3.1, -1.2], max: [1.95, -1.3, 1.05], cell: 0.034 },
      { id: 2, role: 'rest', min: [-1.35, -1, -0.1], max: [1.35, 0.7, 1.2], cell: 0.0125 },
    ],
  },
  brontes: {
    code: brontes,
    front: 0,
    parts: [
      { id: 0, role: 'skin', min: [-1.75, -2.3, -1.05], max: [1.75, 1.75, 1.45], cell: 0.019 },
      { id: 1, role: 'rest', min: [-2.3, -3.5, -1.5], max: [2.3, -1.95, 1.1], cell: 0.038 },
      { id: 2, role: 'rest', min: [-0.35, -0.85, 0.9], max: [0.4, -0.45, 1.2], cell: 0.0095 },
      { id: 3, role: 'rest', min: [-0.25, 1.1, 0.05], max: [0.5, 2, 0.7], cell: 0.0135 },
      { id: 4, role: 'bell', min: [-0.25, -1.45, 0.7], max: [0.3, -0.95, 1.2], cell: 0.0085 },
    ],
  },
  seta: {
    code: seta,
    front: 9,
    parts: [
      { id: 0, role: 'skin', min: [-1.3, -2.1, -0.95], max: [1.3, 1.35, 1.4], cell: 0.0165 },
      { id: 1, role: 'rest', min: [-1.75, -3, -1.3], max: [1.75, -1.55, 0.75], cell: 0.034 },
      { id: 2, role: 'rest', min: [-1.5, 0.05, -1.5], max: [1.6, 2, 1.45], cell: 0.0185 },
    ],
  },
  triz: {
    code: triz,
    front: 0,
    parts: [
      { id: 0, role: 'skin', min: [-1.7, -2.2, -0.95], max: [1.7, 1.65, 1.4], cell: 0.0185 },
      { id: 1, role: 'rest', min: [-2.05, -3.3, -1.35], max: [2.05, -1.8, 0.95], cell: 0.036 },
      { id: 2, role: 'rest', min: [-0.62, -0.75, 0.55], max: [0.95, 0.65, 1.15], cell: 0.0105 },
      { id: 3, role: 'rest', min: [-1.6, 1, -0.3], max: [1.7, 2.1, 0.5], cell: 0.0145 },
      { id: 4, role: 'duck', min: [0.52, -0.65, 0.3], max: [0.96, -0.2, 0.72], cell: 0.0065 },
    ],
  },
  vlado: {
    code: vlado,
    front: 9,
    parts: [
      { id: 0, role: 'skin', min: [-1.7, -2.1, -0.95], max: [1.65, 1.3, 1.4], cell: 0.0175 },
      { id: 1, role: 'rest', min: [-2.1, -3.2, -1.3], max: [2.1, -1.5, 1], cell: 0.036 },
      { id: 2, role: 'rest', min: [-0.65, -2.2, -0.5], max: [0.65, -1.2, 0.85], cell: 0.018 },
      { id: 3, role: 'rest', min: [-1.3, -0.6, -1.05], max: [1.3, 1.75, 0.95], cell: 0.019 },
      { id: 4, role: 'lid', min: [-0.35, 0.6, -0.6], max: [1.35, 1.75, 0.95], cell: 0.016 },
      { id: 5, role: 'rest', min: [-0.28, -1.05, 0.8], max: [0.3, -0.5, 1.08], cell: 0.0085 },
      { id: 6, role: 'rest', min: [-0.75, -0.9, 0.6], max: [0.85, 0.75, 1.1], cell: 0.0105 },
      { id: 7, role: 'monocle', min: [-0.9, -1.5, 0.5], max: [0, 0.6, 0.95], cell: 0.0095 },
      { id: 8, role: 'comb', min: [0.12, 0.78, 0.42], max: [0.8, 1.35, 0.68], cell: 0.0075 },
    ],
  },
};

export interface Sculpture {
  skin: THREE.BufferGeometry;
  /** Clothes, teeth and whatever else does not move. */
  rest: THREE.BufferGeometry[];
  /** What moves on its own. `at` is where its middle goes; the lid stays where it was modelled. */
  pieces: Partial<Record<Role, { geometry: THREE.BufferGeometry; at: THREE.Vector3 }>>;
}

const ready = new Map<string, Sculpture>();
const pending = new Map<string, Promise<void>>();

export const sculptureOf = (c: Character): Sculpture | undefined => ready.get(c.id);

/** Models a sculpted character, once. Everyone else is always ready. */
export function prepareSculpture(c: Character): Promise<void> {
  if (!c.sculpture || ready.has(c.id)) return Promise.resolve();
  let work = pending.get(c.id);
  if (!work) {
    // One that failed stays: trying again would take just as long, until the page is loaded anew
    work = model(c).then(() => void pending.delete(c.id));
    pending.set(c.id, work);
  }
  return work;
}

async function model(c: Character): Promise<void> {
  const { code, front, parts } = SOURCES[c.id];
  const { geometries, depth } = await bake(code, parts, front);
  // Eyes are not part of the skin, and the hole of the pouch is not there while it is shut
  const { z, columns, x: x0, y: y0, step } = depth;
  const { eyes, hideout } = c.sculpture!;
  for (let i = 0; i < z.length; i++) {
    const x = (x0 + (i % columns) * step - SCULPT.x) / SCULPT.scale;
    const y = (SCULPT.y - y0 - Math.floor(i / columns) * step) / SCULPT.scale;
    for (const eye of eyes) {
      const d2 = (x - eye.x) ** 2 + (y - eye.y) ** 2;
      if (d2 < eye.r ** 2) z[i] = Math.max(z[i], (eye.z + Math.sqrt(eye.r ** 2 - d2)) * SCULPT.scale);
    }
    if (!hideout || hideout === 'lid') continue;
    for (const fold of [hideout].flat()) {
      const { place, roll, turn, middle, halfX, halfY, lipZ } = fold.shape;
      const q = fold.fromSculpt({ x, y, z: place.z + lipZ.upper });
      const across = (q.y - middle) / (halfY + 0.05);
      if ((q.x / halfX) ** 2 + across ** 2 > 1) continue;
      const level = (lipZ.upper + lipZ.lower) / 2 - 0.02 - (across * (lipZ.lower - lipZ.upper)) / 2;
      const along = Math.cos(roll) * (x - place.x) + Math.sin(roll) * (y - place.y);
      z[i] = Math.max(z[i], (place.z + (level + Math.sin(turn) * along) / Math.cos(turn)) * SCULPT.scale);
    }
  }
  setDepth(c.id, depth);

  for (const g of geometries) {
    const s = SCULPT.scale / 100;
    g.scale(s, s, s).translate(0, (600 - SCULPT.y) / 100, 0);
  }
  const skin = geometries[0];
  const rest: THREE.BufferGeometry[] = [];
  const pieces: Sculpture['pieces'] = {};
  parts.forEach(({ role }, i) => {
    const geometry = geometries[i];
    if (role === 'rest') rest.push(geometry);
    if (role === 'rest' || role === 'skin') return;
    const at = new THREE.Vector3();
    if (role !== 'lid') {
      geometry.computeBoundingBox();
      // The chain hangs from the monocle: its middle is that of the rim
      if (role === 'monocle') at.set(-0.355 * 2.5, 0.26 * 2.5 + (600 - SCULPT.y) / 100, 0.75 * 2.5);
      else geometry.boundingBox!.getCenter(at);
      geometry.translate(-at.x, -at.y, -at.z);
    }
    pieces[role] = { geometry, at };
  });
  // What the skin of the game needs to know: where each point is on the plane, and whether it can be seen from the front
  const position = skin.getAttribute('position');
  const normal = skin.getAttribute('normal');
  const face = new Float32Array(position.count * 2);
  const facing = new Float32Array(position.count);
  const map = depthOf(c.id)!;
  for (let i = 0; i < position.count; i++) {
    const [px, py] = [500 + position.getX(i) * 100, 600 - position.getY(i) * 100];
    face.set([px, py], i * 2);
    const at = Math.round((py - map.y) / step) * columns + Math.round((px - map.x) / step);
    facing[i] = normal.getZ(i) > 0.02 && position.getZ(i) * 100 > (map.z[at] ?? 1e3) - 14 ? 1 : 0;
  }
  skin.setAttribute('aFace', new THREE.BufferAttribute(face, 2));
  skin.setAttribute('aFront', new THREE.BufferAttribute(facing, 1));
  skin.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
  ready.set(c.id, { skin, rest, pieces });
}
