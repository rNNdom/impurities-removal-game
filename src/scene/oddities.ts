import * as THREE from 'three';
import type { Character, Oddity } from '../character';
import { headZ, ORIGIN, toWorld, UNIT } from '../head';
import { noise } from './strand';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A tube along some points that gets thinner towards the end. `rings` cuts grooves around it. */
function taper(points: THREE.Vector3[], radius: number, tip: number, rings = 0): THREE.BufferGeometry {
  const SEGMENTS = 60;
  const SIDES = 18;
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(curve, SEGMENTS, 1, SIDES);
  const position = geometry.getAttribute('position');
  const p = new THREE.Vector3();
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    const center = curve.getPointAt(t);
    const width = THREE.MathUtils.lerp(radius, tip, t) * (1 + (rings ? 0.07 * Math.sin(t * rings * Math.PI * 2) : 0));
    for (let k = 0; k <= SIDES; k++) {
      const n = i * (SIDES + 1) + k;
      p.fromBufferAttribute(position, n).sub(center).multiplyScalar(width).add(center);
      position.setXYZ(n, p.x, p.y, p.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

const BUILD: Record<Oddity, (c: Character) => THREE.Object3D[]> = {
  antennae(c) {
    const skin = new THREE.MeshStandardMaterial({ color: c.palette.oddity, roughness: 0.5 });
    const glow = new THREE.MeshStandardMaterial({ color: '#c9fff4', emissive: '#4fe0c8', emissiveIntensity: 0.9, roughness: 0.3 });
    return [-1, 1].flatMap((side) => {
      const stalk = new THREE.Mesh(taper([v(side * 1.1, 4.3, 0.9), v(side * 1.35, 5, 1.15), v(side * 1.75, 5.45, 1.35), v(side * 2.25, 5.5, 1.5)], 0.17, 0.07), skin);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.27, 28, 20), glow);
      bulb.position.set(side * 2.35, 5.5, 1.53);
      return [stalk, bulb];
    });
  },
  horn(c) {
    const bone = new THREE.MeshStandardMaterial({ color: c.palette.oddity, roughness: 0.5 });
    return [new THREE.Mesh(taper([v(0, 3.9, 1.5), v(0, 4.7, 2), v(0, 5.35, 2.15), v(0, 5.85, 2)], 0.62, 0.05, 6), bone)];
  },
  /** Through the towel. */
  horns(c) {
    const bone = new THREE.MeshStandardMaterial({ color: c.palette.oddity, roughness: 0.5 });
    return [-1, 1].map((side) =>
      new THREE.Mesh(taper([v(side * 2, 4.2, 1.6), v(side * 2.65, 4.75, 1.85), v(side * 3, 5.3, 1.85), v(side * 2.95, 5.8, 1.6)], 0.4, 0.04, 5), bone));
  },
  cap(c) {
    const profile = [[0.01, 6], [1.3, 5.9], [2.6, 5.45], [3.7, 4.65], [4.35, 3.7], [4.45, 3.2], [4.2, 2.98], [3.7, 3.08], [3.05, 3.4]];
    const outline = new THREE.CatmullRomCurve3(profile.map(([r, y]) => v(r, y, 0))).getPoints(70);
    const geometry = new THREE.LatheGeometry(outline.map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)).reverse(), 96);
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    // From the gills, at the bottom of the canvas, up to the crown
    ctx.fillStyle = c.palette.oddity!;
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#f0e2c6';
    ctx.fillRect(0, 390, 1024, 122);
    ctx.strokeStyle = 'rgba(120,86,54,0.5)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 1024; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 394);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    ctx.fillStyle = '#f8f0de';
    for (let i = 0; i < 46; i++) {
      const y = 110 + noise(i, 2) * 240;
      const r = 9 + noise(i, 3) * 17;
      // Narrower towards the rim, where the texture is stretched the most
      ctx.beginPath();
      ctx.ellipse(((i * 0.618) % 1) * 1024, y, r * (1.5 - y / 500), r, 0, 0, 7);
      ctx.fill();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.42, side: THREE.DoubleSide }));
    mesh.scale.z = 0.88;
    mesh.rotation.x = -0.05;
    return [mesh];
  },
  fangs(c) {
    const enamel = new THREE.MeshStandardMaterial({ color: '#fdf8ea', roughness: 0.2 });
    return [-1, 1].map((side) => {
      const x = ORIGIN.x + side * c.mouth.rx * 0.36;
      const y = c.mouth.y + 1;
      const at = toWorld(x, y, headZ(c, x, y) + 9);
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.32, 16), enamel);
      fang.position.set(at.x, at.y - 0.13, at.z);
      fang.rotation.x = Math.PI - 0.1;
      return fang;
    });
  },
  collar(c) {
    const COLUMNS = 60;
    const ROWS = 14;
    const positions: number[] = [];
    const index: number[] = [];
    for (let row = 0; row <= ROWS; row++)
      for (let column = 0; column <= COLUMNS; column++) {
        // Open at the front, tallest and widest at both sides of the face
        const a = Math.PI * (0.22 + (column / COLUMNS) * 1.56);
        const t = row / ROWS;
        const side = Math.abs(Math.sin(a));
        const height = (2.3 + 2.1 * side ** 2) * Math.min(1, 4 * Math.min(column, COLUMNS - column) / COLUMNS + 0.35);
        const r = 2.5 + t * (1.5 + 0.9 * side);
        positions.push(Math.sin(a) * r, -5.3 + t * height, Math.cos(a) * r * 0.62 - 0.9);
        if (row === ROWS || column === COLUMNS) continue;
        const i = row * (COLUMNS + 1) + column;
        index.push(i, i + 1, i + COLUMNS + 1, i + 1, i + COLUMNS + 2, i + COLUMNS + 1);
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const outside = new THREE.MeshStandardMaterial({ color: c.palette.oddity, roughness: 0.8, side: THREE.BackSide });
    const lining = new THREE.MeshStandardMaterial({ color: '#a3142e', roughness: 0.55, side: THREE.FrontSide });
    return [new THREE.Mesh(geometry, outside), new THREE.Mesh(geometry, lining)];
  },
};

/** Whatever this character has that nobody else does. Null for ordinary people. */
export function createOddities(c: Character): THREE.Group | null {
  if (!c.oddities?.length) return null;
  const group = new THREE.Group();
  for (const oddity of c.oddities) group.add(...BUILD[oddity](c));
  group.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return group;
}

/** Pulls the upper outer part of an ear into a point. The geometry is centred on the ear and faces the viewer. */
export function pointEar(geometry: THREE.BufferGeometry, c: Character, ry: number, side: number): void {
  if (!c.earTip) return;
  const position = geometry.getAttribute('position');
  const height = ry * UNIT;
  for (let i = 0; i < position.count; i++) {
    const t = Math.max(0, position.getY(i) / height);
    position.setX(i, position.getX(i) * (1 - 0.45 * t ** 2) + side * c.earTip * 0.4 * t ** 3);
    position.setY(i, position.getY(i) + c.earTip * t ** 3);
  }
  geometry.computeVertexNormals();
}
