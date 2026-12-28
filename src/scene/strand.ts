import * as THREE from 'three';
import { clamp, lerp } from '../geometry';

const RINGS = 34;
const SIDES = 10;

/** Deterministic noise in [0, 1). */
export const noise = (seed: number, n: number) => {
  const v = Math.sin(seed * 9973 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Smooth 1D noise along a strand. */
export const ripple = (seed: number, t: number) => {
  const i = Math.floor(t);
  const f = t - i;
  return lerp(noise(seed, i), noise(seed, i + 1), f * f * (3 - 2 * f));
};

export type Shape = (t: number, position: THREE.Vector3, color: THREE.Color) => number;
/** Unevenness around the tube: scales the radius at t for a side given in [0, 1). */
export type Relief = (t: number, side: number) => number;

/** A soft tube rebuilt on the CPU: used for whatever is being pulled or squeezed out. */
export class Strand {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly position: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;

  constructor(roughness = 0.35, readonly rings = RINGS, private readonly sides = SIDES) {
    this.position = new THREE.BufferAttribute(new Float32Array((rings + 2) * sides * 3), 3);
    this.color = new THREE.BufferAttribute(new Float32Array((rings + 2) * sides * 3), 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('color', this.color);
    const index: number[] = [];
    for (let ring = 0; ring <= rings; ring++)
      for (let s = 0; s < sides; s++) {
        const a = ring * sides + s;
        const b = ring * sides + ((s + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** `shape` gives centre, colour and (as return value) radius for t from root (0) to tip (1). */
  update(shape: Shape, relief?: Relief): void {
    const { rings, sides } = this;
    const centers: THREE.Vector3[] = [];
    const radii: number[] = [];
    const colors: THREE.Color[] = [];
    for (let i = 0; i <= rings; i++) {
      const center = new THREE.Vector3();
      const color = new THREE.Color();
      radii.push(shape(i / rings, center, color));
      centers.push(center);
      colors.push(color);
    }
    const tangent = new THREE.Vector3();
    const u = new THREE.Vector3(0.31, 0.17, 0.93);
    const v = new THREE.Vector3();
    for (let ring = 0; ring <= rings + 1; ring++) {
      const i = Math.min(ring, rings);
      if (ring <= rings) {
        tangent.subVectors(centers[Math.min(i + 1, rings)], centers[Math.max(i - 1, 0)]);
        if (tangent.lengthSq() < 1e-12) tangent.set(0, 0, 1);
        tangent.normalize();
        // Parallel transport keeps the tube from twisting.
        u.addScaledVector(tangent, -u.dot(tangent));
        if (u.lengthSq() < 1e-6) u.set(tangent.y, -tangent.x, 0.01).addScaledVector(tangent, 0);
        u.normalize();
        v.crossVectors(tangent, u);
      }
      const radius = ring > rings ? 0 : radii[i]; // last ring closes the tip
      const c = centers[i];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const k = ring * sides + s;
        const bulge = relief ? radius * relief(i / rings, s / sides) : radius;
        const [cos, sin] = [Math.cos(a) * bulge, Math.sin(a) * bulge];
        this.position.setXYZ(k, c.x + u.x * cos + v.x * sin, c.y + u.y * cos + v.y * sin, c.z + u.z * cos + v.z * sin);
        this.color.setXYZ(k, colors[i].r, colors[i].g, colors[i].b);
      }
    }
    this.position.needsUpdate = this.color.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export const OXIDISED = new THREE.Color('#3b271b');
export const AMBER = new THREE.Color('#a97a3c');
export const SEBUM = new THREE.Color('#efdca4');
export const PALE = new THREE.Color('#fbf3dc');

export interface Extrusion {
  root: THREE.Vector3;
  normal: THREE.Vector3;
  /** Full length and radius in world units. */
  length: number;
  radius: number;
  seed: number;
  kind: 'plug' | 'pus';
  /** Suction keeps it upright instead of letting it curl over. */
  straight?: boolean;
  /** Colours of the inside, from deep to pale. Ordinary sebum by default. */
  goo?: [THREE.Color, THREE.Color];
}

/**
 * Material squeezed out of a pore. Lumps and colour belong to the material, not to the pore,
 * so they travel outwards as it emerges, and older material has curled over further.
 */
export function extrusionShape(e: Extrusion, out: number): Shape {
  const visible = Math.max(0.0001, out * e.length);
  const helper = Math.abs(e.normal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(e.normal, helper).normalize();
  const up = new THREE.Vector3().crossVectors(side, e.normal).normalize();
  const heading = noise(e.seed, 3) * Math.PI * 2;
  const curl = (e.straight ? 0.12 : 1) * (e.kind === 'pus' ? 5.4 : 2.6) * (0.7 + noise(e.seed, 4) * 0.6);

  const [deep, pale] = e.goo ?? [SEBUM, PALE];

  const point = e.root.clone();
  const direction = new THREE.Vector3();
  let walked = 0;
  return (t, position, color) => {
    const s = t * visible;
    // Integrates the bend from the pore outwards; called with increasing t.
    while (walked < s - 1e-6) {
      const step = Math.min(s - walked, visible / RINGS);
      const bend = curl * (walked / e.length) ** 1.35;
      const spin = heading + walked * (e.kind === 'pus' ? 9 : 2.4);
      direction.copy(e.normal).multiplyScalar(Math.cos(bend));
      direction.addScaledVector(side, Math.sin(bend) * Math.cos(spin)).addScaledVector(up, Math.sin(bend) * Math.sin(spin));
      if (!e.straight) direction.y -= 0.25 + 0.5 * (walked / e.length);
      point.addScaledVector(direction.normalize(), step);
      walked += step;
    }
    position.copy(point);
    const fromHead = visible - s; // material coordinate
    const m = fromHead / e.length;
    const lumps = 0.78 + 0.42 * ripple(e.seed, m * 13) + 0.12 * ripple(e.seed + 1, m * 37);
    const cap = Math.sqrt(clamp(fromHead / (e.radius * 1.1), 0.02, 1));
    const tail = m > 0.82 ? lerp(1, 0.25, (m - 0.82) / 0.18) : 1;
    if (e.kind === 'plug') {
      const tone = ripple(e.seed + 2, m * 9) * 0.3;
      if (m < 0.09) color.copy(OXIDISED);
      else if (m < 0.24) color.copy(OXIDISED).lerp(AMBER, (m - 0.09) / 0.15);
      else if (m < 0.42) color.copy(AMBER).lerp(deep, (m - 0.24) / 0.18);
      else color.copy(deep).lerp(pale, clamp((m - 0.42) * 1.6 + tone - 0.1, 0, 1));
    } else color.copy(deep).lerp(pale, clamp(m * 1.3 + ripple(e.seed, m * 8) * 0.4, 0, 1));
    return e.radius * lumps * cap * tail;
  };
}

/** Hair held between its root and the tweezers. `slack` bends it. */
export function hairShape(root: THREE.Vector3, tip: THREE.Vector3, bulge: THREE.Vector3, radius: number, hue: string, bulb: boolean): Shape {
  const base = new THREE.Color(hue);
  const pale = new THREE.Color('#e9d6b4');
  return (t, position, color) => {
    position.lerpVectors(root, tip, t).addScaledVector(bulge, Math.sin(t * Math.PI));
    color.copy(base);
    if (bulb && t < 0.14) {
      color.lerp(pale, 1 - t / 0.14);
      return radius * (1 + 1.4 * Math.sin((t / 0.14) * Math.PI));
    }
    return radius * (1 - 0.45 * t);
  };
}
