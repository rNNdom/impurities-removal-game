import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DecorId, Placed } from '../contracts';
import { noise } from './strand';

const WALL_Z = -9;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const matte = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
const glowing = (color: string, strength = 1) => new THREE.MeshStandardMaterial({ color: '#201a1c', emissive: color, emissiveIntensity: strength, roughness: 0.4 });
const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
};

function drawing(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Light that spills onto the wall. Painted, not real: another lamp would cost every pixel of the face. */
function halo(color: string, width: number, height: number, strength: number): THREE.Mesh {
  const map = drawing(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, '#777');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.userData.noShadow = m.userData.halo = true;
  return m;
}

// --- Walls -------------------------------------------------------------------

interface Finish {
  /** World units covered by one repeat of the drawing. */
  size: [number, number];
  roughness: number;
  pixels: [number, number];
  draw: (ctx: CanvasRenderingContext2D) => void;
}

const tiles = (tile: string, grout: string): Finish => ({
  size: [2, 2], roughness: 0.42, pixels: [256, 256],
  draw(ctx) {
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = tile;
    ctx.beginPath();
    ctx.roundRect(5, 5, 246, 246, 10);
    ctx.fill();
  },
});

const FINISHES: Partial<Record<DecorId, Finish>> = {
  'wall-mint': tiles('#a4c9bc', '#dbeae4'),
  'wall-coral': tiles('#e7a593', '#f8e2d8'),
  'wall-wood': {
    size: [8, 12], roughness: 0.6, pixels: [512, 768],
    draw(ctx) {
      ['#b98556', '#c49263', '#ad7a4c', '#bf8c5e'].forEach((color, plank) => {
        const x = plank * 128;
        ctx.fillStyle = color;
        ctx.fillRect(x, 0, 128, 768);
        for (let i = 0; i < 22; i++) {
          ctx.strokeStyle = `rgba(88,50,24,${0.08 + noise(i, plank) * 0.16})`;
          ctx.lineWidth = 1 + noise(i, plank + 4) * 2;
          const at = x + 6 + noise(i, plank + 8) * 116;
          // Whole waves, so that it meets itself above and below
          const bend = 6 * noise(i, plank + 12);
          ctx.beginPath();
          for (let y = 0; y <= 768; y += 16) ctx.lineTo(Math.min(x + 122, Math.max(x + 6, at + Math.sin((y / 768) * Math.PI * 4) * bend)), y);
          ctx.stroke();
        }
        ctx.fillStyle = '#4d2f1a';
        ctx.fillRect(x, 0, 5, 768);
      });
    },
  },
  'wall-stars': {
    size: [7, 7], roughness: 0.75, pixels: [512, 512],
    draw(ctx) {
      ctx.fillStyle = '#26315f';
      ctx.fillRect(0, 0, 512, 512);
      const star = (x: number, y: number, r: number) => {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const d = i % 2 ? r * 0.45 : r;
          ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
        ctx.fill();
      };
      ctx.fillStyle = '#f3cf72';
      for (const [x, y, r] of [[90, 100, 30], [330, 60, 18], [230, 230, 24], [430, 190, 28], [90, 340, 20], [320, 400, 30], [470, 450, 16], [160, 465, 17]]) star(x, y, r);
      ctx.fillStyle = '#93a3dd';
      for (let i = 0; i < 34; i++) {
        ctx.beginPath();
        ctx.arc(10 + noise(i, 1) * 492, 10 + noise(i, 2) * 492, 2 + noise(i, 3) * 2.5, 0, 7);
        ctx.fill();
      }
    },
  },
};

function createWall(id: DecorId, width = 68, height = 48): THREE.Mesh {
  const { size, roughness, pixels, draw } = FINISHES[id]!;
  const map = drawing(...pixels, draw);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(width / size[0], height / size[1]);
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, roughness }));
}

// --- Pieces ------------------------------------------------------------------
// Built around their own centre, about four units tall, with their back at z = 0.

function shelf(width: number, y: number): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(width, 0.16, 1.7), matte('#e9efee', 0.4), 0, y, 0.85);
}

function pot(color: string, y: number, radius: number, height: number): THREE.Mesh {
  const outline = [[0, 0], [0.7, 0], [0.95, 0.82], [1.08, 0.82], [1.08, 1], [0.9, 1], [0.86, 0.9], [0, 0.88]].map(([r, h]) => new THREE.Vector2(r * radius, h * height));
  return mesh(new THREE.LatheGeometry(outline, 40), matte(color, 0.7), 0, y, 0.9);
}

/** An arched leaf made of small ones on both sides. */
function fern(angle: number, length: number, rise: number, positions: number[], index: number[]): void {
  const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
  const at = (t: number) => v(dx * length * t, rise * Math.sin(t * 2.3) * length, Math.max(-0.35, dz * length * t * 0.7));
  const LEAVES = 15;
  for (let i = 1; i <= LEAVES; i++) {
    const t = i / LEAVES;
    const p = at(t);
    const along = at(Math.min(1.05, t + 0.05)).sub(at(t - 0.05)).normalize();
    const across = new THREE.Vector3().crossVectors(along, v(0, 1, 0.25)).normalize();
    const size = 0.52 * Math.sin(Math.min(1, t * 1.25 + 0.15) * Math.PI * 0.86) + 0.06;
    for (const side of [-1, 1]) {
      const first = positions.length / 3;
      const tip = p.clone().addScaledVector(across, side * size).addScaledVector(along, size * 0.45);
      tip.y -= size * 0.2;
      const middle = p.clone().lerp(tip, 0.45);
      const wide = along.clone().multiplyScalar(0.085);
      for (const q of [p, middle.clone().add(wide), tip, middle.clone().sub(wide)]) positions.push(q.x, q.y, q.z);
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
}

function candle(x: number, y: number, z: number): THREE.Object3D[] {
  const flame = mesh(new THREE.SphereGeometry(0.1, 14, 12), glowing('#ffb648', 2.2), x, y + 0.62, z);
  flame.scale.set(1, 2, 1);
  const glow = halo('#ffb055', 1.5, 1.5, 0.5);
  glow.position.set(x, y + 0.62, z + 0.12);
  return [mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.5, 18), matte('#fbf4e2', 0.5), x, y + 0.22, z), flame, glow];
}

const PIECES: Partial<Record<DecorId, () => THREE.Object3D[]>> = {
  poster() {
    const map = drawing(480, 640, (ctx) => {
      ctx.fillStyle = '#f6c9a8';
      ctx.fillRect(0, 0, 480, 640);
      ctx.fillStyle = '#ee6c5b';
      ctx.beginPath();
      ctx.arc(240, 700, 330, 0, 7);
      ctx.fill();
      for (const [x, y, r] of [[165, 230, 108], [325, 330, 108]]) {
        for (const [size, color] of [[1, '#3f7a42'], [0.88, '#dcefb4'], [0.62, '#c5e092']] as const) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, r * size, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = '#f7fbe2';
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, 14, 7, a, 0, 7);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#fff7ec';
      ctx.font = "400 76px 'Bagel Fat One', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText('RESPIRA', 240, 560);
    });
    return [mesh(new THREE.BoxGeometry(3.3, 4.3, 0.16), matte('#fbfaf5', 0.5), 0, 0, 0.1),
      mesh(new THREE.PlaneGeometry(3, 4), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), 0, 0, 0.19)];
  },
  neon() {
    const tube = (points: THREE.Vector3[], color: string, closed = false) =>
      new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), 90, 0.085, 10, closed), glowing(color, 1.5));
    const ring = (rx: number, ry: number, y = 0) => Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return v(Math.cos(a) * rx, y + Math.sin(a) * ry, 0.32);
    });
    const back = mesh(new THREE.BoxGeometry(4.6, 4, 0.14), matte('#2a2233', 0.5), 0, 0, 0.1);
    const glow = halo('#ff5fa2', 9, 8, 0.4);
    glow.position.z = 0.02;
    // A relaxed face with its towel on
    return [back, glow,
      tube(ring(1.25, 1.35, -0.25), '#ff4f94', true),
      tube([v(-1.3, 0.35, 0.34), v(-1.35, 1.1, 0.34), v(-0.5, 1.7, 0.34), v(0.6, 1.65, 0.34), v(1.4, 1, 0.34), v(1.3, 0.35, 0.34), v(0, 0.75, 0.34)], '#39e0d0', true),
      ...[-1, 1].map((side) => tube([v(side * 0.8, -0.1, 0.34), v(side * 0.52, -0.3, 0.34), v(side * 0.24, -0.1, 0.34)], '#ffd84a')),
      tube([v(-0.5, -0.85, 0.34), v(0, -1.12, 0.34), v(0.5, -0.85, 0.34)], '#ffd84a')];
  },
  mirror() {
    const gold = new THREE.MeshStandardMaterial({ color: '#d9a441', roughness: 0.3, metalness: 0.75 });
    const map = drawing(256, 256, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 256, 256);
      for (const [at, color] of [[0, '#c9dfe4'], [0.34, '#eef7f8'], [0.42, '#ffffff'], [0.5, '#d5e6e9'], [1, '#9dbac2']] as const) g.addColorStop(at, color);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    });
    const glass = mesh(new THREE.CircleGeometry(2.2, 64), new THREE.MeshStandardMaterial({ map, roughness: 0.12, metalness: 0.1 }), 0, 0, 0.14);
    const frame = mesh(new THREE.TorusGeometry(2.25, 0.2, 18, 80), gold, 0, 0, 0.16);
    const beads = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      return new THREE.SphereGeometry(0.15, 14, 10).translate(Math.cos(a) * 2.52, Math.sin(a) * 2.52, 0.14);
    });
    return [glass, frame, mesh(mergeGeometries(beads), gold)];
  },
  cactus() {
    const green = matte('#4f9a62', 0.75);
    const limb = (points: THREE.Vector3[], radius: number) => {
      const curve = new THREE.CatmullRomCurve3(points);
      const end = points.at(-1)!;
      return [new THREE.Mesh(new THREE.TubeGeometry(curve, 30, radius, 18), green), mesh(new THREE.SphereGeometry(radius, 18, 14), green, end.x, end.y, end.z)];
    };
    const spines = Array.from({ length: 70 }, (_, i) => {
      const a = noise(i, 1) * Math.PI - Math.PI / 2;
      const turn = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), v(Math.sin(a), 0.2, Math.cos(a)).normalize());
      return new THREE.ConeGeometry(0.018, 0.2, 5).applyQuaternion(turn).translate(Math.sin(a) * 0.6, -0.5 + noise(i, 2) * 1.9, 0.9 + Math.cos(a) * 0.6);
    });
    return [shelf(3, -1.9), pot('#d9694f', -1.82, 0.85, 1.15),
      ...limb([v(0, -0.9, 0.9), v(0, 0, 0.9), v(0, 1.45, 0.9)], 0.56),
      ...limb([v(0.4, 0, 0.9), v(1.05, 0, 0.9), v(1.15, 0.75, 0.9)], 0.27),
      ...limb([v(-0.4, 0.4, 0.9), v(-0.98, 0.42, 0.9), v(-1.06, 1, 0.9)], 0.24),
      mesh(mergeGeometries(spines), matte('#fff6d8')), mesh(new THREE.IcosahedronGeometry(0.26, 1), matte('#f2709c', 0.6), 0.1, 2.02, 1)];
  },
  ferns() {
    const plant = (x: number, y: number, count: number, length: number, shade: string) => {
      const positions: number[] = [];
      const index: number[] = [];
      for (let i = 0; i < count; i++) fern((i / count) * Math.PI * 2 + 0.3, length * (0.75 + noise(i, 5) * 0.4), 0.25 + noise(i, 6) * 0.5, positions, index);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      return mesh(geometry, new THREE.MeshStandardMaterial({ color: shade, roughness: 0.7, side: THREE.DoubleSide }), x, y, 0.95);
    };
    const low = pot('#f3ead6', -1.82, 0.95, 1.3);
    const high = pot('#5b8a7d', 0.55, 0.6, 0.8);
    high.position.x = 0.9;
    const step = shelf(2, 0.47);
    step.position.x = 0.9;
    return [shelf(3.6, -1.9), low, plant(0, -0.65, 17, 2, '#3f8a4c'), step, high, plant(0.9, 1.25, 13, 1.45, '#62a84f')];
  },
  aquarium() {
    const water = new THREE.MeshStandardMaterial({ color: '#4fb9cf', emissive: '#1f7f9c', emissiveIntensity: 0.5, transparent: true, opacity: 0.55, roughness: 0.1 });
    const steel = matte('#33474d', 0.4);
    const fish = (x: number, y: number, z: number, color: string, side: number) => {
      const body = mesh(new THREE.SphereGeometry(0.27, 20, 14), matte(color, 0.4), x, y, z);
      body.scale.set(1.45, 0.9, 0.5);
      const tail = mesh(new THREE.ConeGeometry(0.22, 0.36, 4), matte(color, 0.4), x - side * 0.5, y, z);
      tail.rotation.z = side * -Math.PI / 2;
      tail.scale.z = 0.3;
      return [body, tail, mesh(new THREE.SphereGeometry(0.045, 10, 8), matte('#101418', 0.2), x + side * 0.24, y + 0.05, z + 0.13)];
    };
    const weed = (x: number, height: number) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
      Array.from({ length: 6 }, (_, i) => v(x + Math.sin(i * 1.8) * 0.12, -1.4 + (i / 5) * height, 0.7))), 24, 0.06, 6), matte('#4fae5f'));
    const box = mesh(new THREE.BoxGeometry(3.9, 2.5, 1.3), water, 0, -0.3, 0.85);
    box.userData.noShadow = true;
    return [shelf(4.4, -1.75), mesh(new THREE.BoxGeometry(4, 0.16, 1.4), steel, 0, -1.6, 0.85), mesh(new THREE.BoxGeometry(4, 0.3, 1.4), steel, 0, 1.05, 0.85),
      mesh(new THREE.BoxGeometry(3.8, 0.22, 1.2), matte('#ecd9a8'), 0, -1.42, 0.85),
      ...fish(-0.8, 0.2, 1, '#ff8a3c', 1), ...fish(0.9, -0.35, 1.1, '#ffd34d', -1), ...fish(0.1, -0.85, 0.9, '#f0618a', 1),
      weed(-1.5, 1.7), weed(-1.2, 1.1), weed(1.4, 1.8), weed(1.65, 1.2), box];
  },
  lantern() {
    const paper = new THREE.MeshStandardMaterial({ color: '#fff0d2', emissive: '#ffc878', emissiveIntensity: 0.55, roughness: 0.9 });
    const outline = Array.from({ length: 121 }, (_, i) => {
      const a = (i / 120) * Math.PI;
      const ribs = 1 - 0.035 * Math.abs(Math.sin(a * 11));
      return new THREE.Vector2(Math.max(0.35, Math.sin(a) * 1.55 * ribs), -Math.cos(a) * 1.35);
    });
    const glow = halo('#ffc46b', 7, 7, 0.35);
    return [mesh(new THREE.CylinderGeometry(0.03, 0.03, 8, 8), matte('#5b4a3c'), 0, 5.3, 1.7), mesh(new THREE.LatheGeometry(outline, 48), paper, 0, 0, 1.7),
      mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.14, 24), matte('#5b4a3c'), 0, 1.37, 1.7), mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.14, 24), matte('#5b4a3c'), 0, -1.37, 1.7), glow];
  },
  chandelier() {
    const iron = new THREE.MeshStandardMaterial({ color: '#4a3a36', roughness: 0.45, metalness: 0.5 });
    const parts: THREE.Object3D[] = [mesh(new THREE.CylinderGeometry(0.05, 0.05, 8, 10), iron, 0, 4.4, 1.7), mesh(new THREE.SphereGeometry(0.34, 24, 18), iron, 0, 0.35, 1.7),
      mesh(new THREE.ConeGeometry(0.22, 0.7, 18).rotateX(Math.PI), iron, 0, -0.75, 1.7), mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 18), iron, 0, -0.1, 1.7)];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const at = (r: number, y: number) => v(Math.sin(a) * r, y, 1.7 + Math.cos(a) * r * 0.8);
      const end = at(1.85, 0.12);
      parts.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.1, -0.35), at(0.8, -0.75), at(1.6, -0.5), end]), 30, 0.07, 10), iron),
        mesh(new THREE.CylinderGeometry(0.26, 0.14, 0.12, 20), iron, end.x, end.y, end.z), ...candle(end.x, end.y, end.z));
    }
    const glow = halo('#ff9a3d', 9, 7, 0.28);
    glow.position.y = 0.6;
    return [...parts, glow];
  },
  lava() {
    const steel = new THREE.MeshStandardMaterial({ color: '#c8ced2', roughness: 0.25, metalness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({ color: '#a8ff5a', emissive: '#4fc41a', emissiveIntensity: 0.55, transparent: true, opacity: 0.42, roughness: 0.08 });
    const outline = [[0.62, -1.35], [0.95, -0.7], [0.9, 0.2], [0.55, 1.5]].map(([r, y]) => v(r, y, 0));
    const bottle = mesh(new THREE.LatheGeometry(new THREE.CatmullRomCurve3(outline).getPoints(30).map((p) => new THREE.Vector2(p.x, p.y)), 40), glass, 0, 0.1, 1);
    bottle.userData.noShadow = true;
    const wax = glowing('#b6ff2e', 1.25);
    const blobs = [[0, -1, 0.55, 0.75], [0.2, -0.2, 0.34, 1.15], [-0.22, 0.42, 0.27, 1], [0.1, 0.95, 0.24, 1.25], [-0.28, -0.42, 0.16, 1]].map(([x, y, r, tall]) => {
      const blob = mesh(new THREE.SphereGeometry(r, 24, 18), wax, x, y + 0.1, 1);
      blob.scale.y = tall;
      return blob;
    });
    const glow = halo('#8dff3a', 9, 9, 0.42);
    return [glow, shelf(2.6, -2.5), mesh(new THREE.CylinderGeometry(0.62, 1, 1.1, 36), steel, 0, -1.85, 1), mesh(new THREE.CylinderGeometry(0.34, 0.56, 0.55, 36), steel, 0, 1.88, 1), ...blobs, bottle];
  },
};

/** Where each spot is on the wall, clear of whoever is sitting in front. */
const SPOTS = { sign: v(-7.4, 2.9, 0), light: v(7.6, 3.2, 0), corner: v(7.3, -3.4, 0) };

function createPiece(id: DecorId): THREE.Group {
  const group = new THREE.Group();
  group.add(...PIECES[id]!());
  group.traverse((o) => {
    if (o.userData.noShadow) return;
    o.castShadow = o.receiveShadow = true;
  });
  return group;
}

/** The wall and everything on it. */
export function createDecor(placed: Placed): THREE.Group {
  const group = new THREE.Group();
  const wall = createWall(placed.wall ?? 'wall-mint');
  wall.receiveShadow = true;
  group.add(wall);
  for (const slot of ['sign', 'light', 'corner'] as const) {
    const id = placed[slot];
    if (!id) continue;
    const piece = createPiece(id);
    piece.position.copy(SPOTS[slot]);
    group.add(piece);
  }
  group.position.z = WALL_Z;
  return group;
}

/** Something to show in the shop: a sample of the wall or the piece on its own, five units tall at most. */
export function createSample(id: DecorId): THREE.Object3D {
  if (FINISHES[id]) return createWall(id, 7, 7);
  const piece = createPiece(id);
  // With no wall behind there is nothing for the light to fall on
  piece.traverse((o) => void (o.visible = !o.userData.halo));
  return piece;
}

/** The treatment chair, for when nobody is sitting on it. */
export function createChair(): THREE.Group {
  const group = new THREE.Group();
  const leather = matte('#f4efe4', 0.5);
  const cushion = (width: number, height: number, y: number, z: number) => {
    const outline = new THREE.Shape();
    const [w, h, r] = [width / 2, height / 2, Math.min(width, height) * 0.28];
    outline.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
      .lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
    return mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.6, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 6, curveSegments: 16 }), leather, 0, y, z);
  };
  const towel = mesh(new THREE.CapsuleGeometry(0.42, 2.7, 12, 32).rotateZ(Math.PI / 2), matte('#ee6c5b', 1), 0, 0.3, 0.55);
  const steel = new THREE.MeshStandardMaterial({ color: '#b9c4c6', roughness: 0.3, metalness: 0.6 });
  group.add(cushion(2.7, 1.5, 1.4, -0.2), cushion(4, 9, -4.4, -0.4), cushion(5.4, 1.5, -6.6, 1.4), towel, mesh(new THREE.CylinderGeometry(0.14, 0.14, 2, 14), steel, 0, 0.4, -0.2));
  for (const side of [-1, 1])
    group.add(mesh(new THREE.CapsuleGeometry(0.4, 2.4, 8, 20).rotateX(Math.PI / 2), leather, side * 2.9, -3.9, 1.2), mesh(new THREE.CylinderGeometry(0.16, 0.16, 6, 14), steel, side * 2.9, -7, 0.4));
  group.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  group.position.z = -2.5;
  return group;
}
