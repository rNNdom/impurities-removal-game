import * as THREE from 'three';
import { clamp, lerp } from '../geometry';
import { UNIT } from '../head';
import type { RarePhase } from '../rares';
import type { Item, Rare } from '../types';
import { AMBER, noise, OXIDISED, PALE, ripple, SEBUM, Strand, type Shape } from './strand';

/** Share of the hair of an antenna between the skin and the tweezers. */
const ANTENNA_HOLD = 0.24;

const Z = new THREE.Vector3(0, 0, 1);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface FindPose extends RarePhase {
  open: boolean;
  /** How far it has been opened before pulling, 0 to 1. Nothing is opened first any more: always 0. */
  opening: number;
  /** Top of the skin over it, in head space. */
  root: THREE.Vector3;
  normal: THREE.Vector3;
  rotation: THREE.Quaternion;
  /** Points of the tweezers, if they hold it. */
  tip: THREE.Vector3 | null;
  force: number;
  /** Suction keeps things upright. */
  straight: boolean;
  /** 1 while in place; shrinks to 0 as the skin closes once it is gone. */
  shut: number;
  gone: boolean;
  time: number;
  /** Seconds since it was let go. */
  loose: number;
  /** Moves a point out of the skin, leaving room for a radius. */
  clear: (point: THREE.Vector3, radius: number) => void;
}

/** What a find looks like on the skin. */
export interface FindModel {
  root: THREE.Object3D;
  /** How far it raises the skin, in world units. */
  height: (phase: RarePhase) => number;
  pose: (p: FindPose) => void;
  dispose: () => void;
}

/** The find on its own, about one unit in radius, centred and seen from +Z. */
export interface Trophy {
  root: THREE.Group;
  /** Called with the seconds it has been on show. */
  animate: (time: number) => void;
  dispose: () => void;
}

export interface FindLook {
  skin: string;
  hair: string;
  /** Reflections, so that gold has something to mirror. */
  shine: THREE.Texture | null;
}

// --- Materials -------------------------------------------------------------

const GOLD = new THREE.Color('#e0a02c');
const DEEP_GOLD = new THREE.Color('#8a5510');

/** Turns a colour golden while keeping its light and dark. */
function gild(color: THREE.Color, amount: number): THREE.Color {
  if (!amount) return color;
  const light = clamp(color.r * 0.4 + color.g * 0.5 + color.b * 0.1, 0, 1);
  return color.lerp(new THREE.Color().copy(DEEP_GOLD).lerp(GOLD, clamp(0.25 + light * 1.1, 0, 1)), amount);
}

/** Metal in small doses on the skin, plenty once out. */
function polish(material: THREE.MeshStandardMaterial, amount: number, shine: THREE.Texture | null): void {
  if (!amount) return;
  if (shine && !material.envMap) {
    material.envMap = shine;
    material.needsUpdate = true;
  }
  material.metalness = 0.75 * amount;
  material.envMapIntensity = 0.3 + 1.1 * amount;
}

/** Frees every mesh under a root. Shared textures are left alone. */
function disposeAll(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}

/** Points of a curve walked step by step in a direction that may change on the way. */
function walk(steps: number, length: number, from: THREE.Vector3, heading: (walked: number, direction: THREE.Vector3) => void, clear?: (p: THREE.Vector3, walked: number) => void): THREE.Vector3[] {
  const points = [from.clone()];
  const at = from.clone();
  const direction = new THREE.Vector3();
  for (let i = 1; i <= steps; i++) {
    const walked = (i / steps) * length;
    heading(walked, direction);
    at.addScaledVector(direction.normalize(), length / steps);
    clear?.(at, walked);
    points.push(at.clone());
  }
  return points;
}

const along = (points: THREE.Vector3[], t: number) => points[Math.round(t * (points.length - 1))];

/** Two directions across a normal. */
function across(normal: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const helper = Math.abs(normal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(normal, helper).normalize();
  return [side, new THREE.Vector3().crossVectors(side, normal).normalize()];
}

// --- El Titán --------------------------------------------------------------

const CARAMEL = new THREE.Color('#7a4a22');
const IVORY = new THREE.Color('#f4ead2');

/** Colour and radius of the plug at a distance from its head, 0 to 1. It changes at every stretch. */
function plugMatter(seed: number, m: number, stretches: number, color: THREE.Color): number {
  const s = clamp(m, 0, 0.9999) * stretches;
  const band = (s / stretches) * 4; // the same four looks however many stretches there are
  const tones = [OXIDISED, CARAMEL, AMBER, SEBUM, PALE];
  const i = Math.min(3, Math.floor(band));
  color.copy(tones[i]).lerp(tones[i + 1], smooth(0.55, 1, band - i));
  const speck = ripple(seed + 2, m * 70);
  color.multiplyScalar(lerp(0.78, 1.14, speck));
  if (i === 1 || i === 2) color.multiplyScalar(0.86 + 0.18 * (0.5 + 0.5 * Math.sin(m * 330))); // growth rings
  // A neck where one stretch ends and the next begins
  const joint = Math.round(s);
  const neck = joint > 0 && joint < stretches ? Math.exp(-(((s - joint) / 0.07) ** 2)) : 0;
  color.multiplyScalar(1 - neck * 0.28);
  const lumps = [0.5, 0.26, 0.14, 0.34][i] * (ripple(seed, m * [44, 30, 14, 58][i]) - 0.5);
  const girth = [0.92, 1.08, 1, 0.84][i] + 0.16 * (ripple(seed + 1, m * 7) - 0.5);
  const tail = m > 0.93 ? lerp(1, 0.3, (m - 0.93) / 0.07) : 1;
  return (girth + lumps) * (1 - neck * 0.42) * tail;
}

const plugRelief = (seed: number, m: number, side: number) =>
  1 + 0.2 * (noise(seed + Math.floor(m * 60) * 0.013, Math.floor(side * 14)) - 0.5) + 0.07 * Math.sin(side * Math.PI * 6 + m * 40);

const PLUG_RINGS = 110;

function createGiant(item: Item, rare: Rare, look: FindLook): FindModel {
  const r = item.r * UNIT;
  const root = new THREE.Group();
  const seat = new THREE.Group();
  root.add(seat);
  const gold = rare.golden ? 1 : 0;

  // The pore, stretched open: a lip of skin, the dark gap inside it and the plug that fills it
  const skin = new THREE.Color(look.skin);
  const lip = new THREE.LatheGeometry(
    [[1.6, -0.08], [1.34, 0.1], [1.12, 0.24], [0.96, 0.24], [0.84, 0.1], [0.78, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 40).rotateX(Math.PI / 2);
  shade(lip, (x, y, _z, color) => {
    const d = Math.hypot(x, y);
    color.copy(skin).multiplyScalar(lerp(0.4, 1, smooth(0.76, 1.2, d)));
    color.r *= 1.05;
    color.g *= lerp(0.78, 0.97, smooth(0.9, 1.45, d));
    color.b *= lerp(0.7, 0.95, smooth(0.9, 1.45, d));
    return 1 - smooth(1.1, 1.55, d);
  });
  const rim = new THREE.Mesh(lip, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.55, depthWrite: false }));
  const well = new THREE.Mesh(new THREE.CircleGeometry(0.84, 32).translate(0, 0, 0.07), new THREE.MeshStandardMaterial({ color: '#1d0c07', roughness: 0.95 }));
  const crown = new THREE.SphereGeometry(0.7, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.94, 0.42);
  shade(crown, (x, y, z, color, set) => {
    const a = Math.atan2(y, x);
    const d = Math.hypot(x, y);
    const crumbs = ripple(item.seed + 1, x * 6 + 20) + ripple(item.seed + 2, y * 6 + x * 2 + 20) - 1;
    const edge = 1 + 0.14 * (ripple(item.seed, (a + 4) * 3.4) - 0.5) * smooth(0.3, 0.7, d);
    set(x * edge, y * edge, z * (1 + 0.45 * crumbs) + 0.05);
    color.copy(OXIDISED).multiplyScalar(0.55 + 0.45 * crumbs);
    // Dry, lighter layers towards the edge
    color.lerp(CARAMEL, 0.55 * smooth(0.36, 0.7, d) * ripple(item.seed + 3, a * 5 + 20));
    gild(color, gold * (0.12 + 0.55 * smooth(0.55, 0.85, ripple(item.seed + 4, a * 4 + d * 14 + 30))));
    return 1;
  });
  const cap = new THREE.Mesh(crown, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 }));
  polish(cap.material, gold * 0.6, look.shine);
  for (const m of [rim, well, cap]) m.receiveShadow = true;
  rim.renderOrder = 1;
  seat.add(rim, well, cap);

  const plug = new Strand(0.42, PLUG_RINGS, 14);
  polish(plug.mesh.material, gold * 0.8, look.shine);
  root.add(plug.mesh);
  const length = r * 15.5;

  return {
    root,
    height: ({ index, progress, count }) => r * lerp(0.42, 0.12, (index + progress) / count),
    pose(p) {
      const out = (p.index + smooth(0, 1, p.progress) * 0.6 + p.progress * 0.4) / p.count;
      seat.position.copy(p.root);
      seat.quaternion.copy(p.rotation);
      seat.scale.setScalar(r * Math.max(0.001, p.shut));
      cap.visible = out < 0.004 && !p.gone;
      plug.mesh.visible = !cap.visible && !p.gone;
      if (!plug.mesh.visible) return;
      const full = p.straight ? length * 0.36 : length;
      const visible = Math.max(r * 0.05, out * full);
      const [side, up] = across(p.normal);
      const turn = noise(item.seed, 3) * Math.PI * 2;
      const reach = r * 2.2;
      const points = walk(PLUG_RINGS, visible, p.root.clone().addScaledVector(p.normal, -r * 0.12), (walked, d) => {
        d.copy(p.normal);
        if (p.straight) return;
        // Stands up while short, then hangs from its own weight and curls
        const bend = 2.5 * smooth(0, 1, (walked - reach * 0.4) / (length * 0.62));
        const spin = turn + walked / (r * 3.1);
        d.multiplyScalar(Math.cos(bend * 0.8)).addScaledVector(side, Math.sin(bend) * 0.75 * Math.cos(spin)).addScaledVector(up, Math.sin(bend) * 0.45 * Math.sin(spin));
        d.y -= 1.15 * smooth(0.1, 0.75, walked / length);
      }, (at, walked) => {
        if (walked > r * 1.8) p.clear(at, r * 0.7);
      });
      const girth = r * (p.straight ? 0.42 : 0.6);
      plug.update((t, position, color) => {
        position.copy(along(points, t));
        const ahead = visible * (1 - t);
        const radius = plugMatter(item.seed, ahead / full, p.count, color);
        gild(color, gold * 0.72);
        return girth * radius * Math.sqrt(clamp(ahead / (girth * 0.9), 0.02, 1));
      }, (t, s) => plugRelief(item.seed, (visible * (1 - t)) / full, s));
    },
    dispose: () => disposeAll(root),
  };
}

// --- La Interminable -------------------------------------------------------

const INK = new THREE.Color('#1c100c');
const TURNS = 8.5;
const LOOP_RINGS = 300;

/** The tangle seen from above, in a disc of radius 1. `height` goes from 0 to 1 as it passes over itself. */
function tangle(seed: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  const a = t * TURNS * Math.PI * 2 + seed * 9;
  const reach = 0.34 + 0.5 * Math.abs(Math.sin(a * 0.29 + seed * 5)) + 0.13 * Math.sin(a * 1.61);
  const drift = 0.2 * Math.sin(a * 0.13 + 1);
  return out.set(Math.cos(a) * reach + drift, Math.sin(a) * reach * 0.88 + 0.16 * Math.cos(a * 0.17), 0.5 + 0.5 * Math.sin(a * 2.37 + seed * 3));
}

function createEndless(item: Item, rare: Rare, look: FindLook): FindModel {
  const r = item.r * UNIT;
  const gold = rare.golden ? 1 : 0;
  const root = new THREE.Group();
  const nest = new Strand(0.4, LOOP_RINGS, 5);
  const pulled = new Strand(0.38, 420, 5);
  for (const s of [nest, pulled]) polish(s.mesh.material, gold * 0.8, look.shine);
  const ink = INK.clone();
  const skin = new THREE.Color(look.skin);
  const flesh = skin.clone().multiply(new THREE.Color(0.93, 0.7, 0.62));

  // Skin stretched thin over the tangle
  const film = new THREE.RingGeometry(0.001, 1.5, 40, 12);
  const height = (d: number) => Math.exp(-((d / 1.25) ** 2));
  shade(film, (x, y, _z, color, set) => {
    const d = Math.hypot(x, y);
    set(x, y, height(d) - 1);
    color.copy(flesh).lerp(skin, smooth(0.5, 1.3, d));
    return 0.78 * (1 - smooth(0.7, 1.45, d)) * lerp(0.72, 1, smooth(0, 0.6, d));
  });
  const cover = new THREE.Mesh(film, new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
  cover.receiveShadow = true;
  const slit = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), new THREE.MeshStandardMaterial({ color: '#5a1c14', roughness: 0.4 }));
  root.add(nest.mesh, pulled.mesh, cover, slit);
  const thick = r * 0.052;
  const spot = new THREE.Vector3();

  return {
    root,
    height: ({ index, progress, count }) => r * lerp(0.62, 0.14, (index + progress) / count),
    pose(p) {
      const out = (p.index + p.progress) / p.count;
      const mound = this.height(p);
      const [side, up] = [new THREE.Vector3(1, 0, 0).applyQuaternion(p.rotation), new THREE.Vector3(0, 1, 0).applyQuaternion(p.rotation)];
      const drawn = p.open ? 1 : p.opening;
      const left = 1 - out * 0.86;
      nest.mesh.visible = !p.gone;
      if (!p.gone)
        nest.update((t, position, color) => {
          tangle(item.seed, t * left + out * 0.86, spot);
          // Turns on itself as it is reeled out
          const a = out * 9;
          const size = lerp(1, 0.55, out);
          const [x, y] = [(spot.x * Math.cos(a) - spot.y * Math.sin(a)) * size, (spot.x * Math.sin(a) + spot.y * Math.cos(a)) * size];
          const over = spot.z;
          position.copy(p.root).addScaledVector(side, x * r).addScaledVector(up, y * r)
            .addScaledVector(p.normal, mound * (height(Math.hypot(x, y)) - 1) + r * (0.012 + 0.055 * over));
          gild(color.copy(ink), gold * 0.75).lerp(flesh, 0.12 + 0.42 * (1 - over));
          return thick * (0.8 + 0.3 * over);
        });
      cover.position.copy(p.root).addScaledVector(p.normal, r * 0.1);
      cover.quaternion.copy(p.rotation);
      cover.scale.set(r, r, Math.max(1e-4, mound));
      cover.material.opacity = p.gone ? p.shut : 1;
      slit.visible = drawn > 0.4;
      slit.position.copy(p.root).addScaledVector(p.normal, r * 0.12);
      slit.quaternion.copy(p.rotation);
      slit.scale.setScalar(r * Math.max(0.001, p.shut) * smooth(0.4, 1, drawn));

      pulled.mesh.visible = drawn > 0 && !p.gone;
      if (!pulled.mesh.visible) return;
      const from = p.root.clone().addScaledVector(p.normal, r * 0.05);
      const { tip } = p;
      if (!tip) {
        // The free end stands up as a spring, longer the more has come out
        const length = r * (1.3 * drawn + out * 2.6);
        const coils = 0.6 + out * 5;
        pulled.update((t, position, color) => {
          const a = t * coils * Math.PI * 2;
          const wide = r * (0.2 + 0.5 * out) * smooth(0, 0.25, t);
          position.copy(from).addScaledVector(p.normal, t * length)
            .addScaledVector(side, Math.cos(a) * wide - wide * (1 - t) + t * t * r * 0.5).addScaledVector(up, Math.sin(a) * wide - t * t * length * 0.35);
          if (t > 0.2) p.clear(position, thick);
          gild(color.copy(ink), gold * 0.85);
          return thick * (1.05 - 0.4 * t);
        });
        return;
      }
      // Held: a taut stretch up to the tweezers, and everything that already came out balled up around them
      const share = 0.1;
      const ball = r * (0.3 + 1.15 * Math.sqrt(out));
      const loops = 1 + out * 30;
      const hang = tip.clone();
      hang.y -= ball * 0.7;
      const slack = r * 0.35 * (1 - Math.min(1, p.force));
      pulled.update((t, position, color) => {
        gild(color.copy(ink), gold * 0.85);
        if (t < share) {
          const u = t / share;
          position.lerpVectors(from, tip, u).addScaledVector(up, -Math.sin(u * Math.PI) * slack);
          return thick * 1.05;
        }
        const u = (t - share) / (1 - share);
        skein(item.seed, u * loops, position);
        position.multiplyScalar(ball).add(hang);
        position.lerp(tip, 1 - smooth(0, 0.03, u));
        p.clear(position, thick);
        return thick * (1 - 0.35 * smooth(0.96, 1, u));
      });
    },
    dispose: () => disposeAll(root),
  };
}

/** Yarn wound at random around a ball of radius 1. `turns` counts how many times around. */
function skein(seed: number, turns: number, out: THREE.Vector3): THREE.Vector3 {
  const a = turns * Math.PI * 2;
  const tilt = turns * 0.83 + seed * 7;
  const lean = 0.9 * Math.sin(turns * 0.37 + seed * 3);
  const reach = 0.8 + 0.2 * Math.sin(turns * 2.1 + seed) + 0.1 * Math.sin(a * 0.31);
  const [x, y] = [Math.cos(a) * reach, Math.sin(a) * reach];
  const [y2, z] = [y * Math.cos(lean), y * Math.sin(lean)];
  return out.set(x * Math.cos(tilt) + z * Math.sin(tilt), y2, z * Math.cos(tilt) - x * Math.sin(tilt));
}

// --- El Volcán -------------------------------------------------------------

const PUS = new THREE.Color('#f3cf86');

interface Vent {
  x: number;
  y: number;
  size: number;
  /** Eruption that empties it, as a share of all of them. */
  turn: number;
}

/** The crater erupts last, the smaller heads around it before. */
function ventsOf(seed: number): Vent[] {
  const vents: Vent[] = [];
  for (let k = 0; k < 5; k++) {
    const a = seed * 9 + (k / 5) * Math.PI * 2 + (noise(seed, k) - 0.5) * 0.5;
    const d = 0.66 + noise(seed, k + 9) * 0.2;
    vents.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, size: 0.13 + noise(seed, k + 20) * 0.1, turn: k % 2 ? 0.5 : 0 });
  }
  return [...vents, { x: 0, y: 0, size: 0.4, turn: 1 }];
}

function createVolcano(item: Item, rare: Rare, look: FindLook): FindModel {
  const r = item.r * UNIT;
  const gold = rare.golden ? 1 : 0;
  const root = new THREE.Group();
  const flesh = new THREE.Color(look.skin).multiply(new THREE.Color(1, 0.5, 0.44));
  const vents = ventsOf(item.seed).map((vent) => {
    const seat = new THREE.Group();
    const main = vent.turn === 1;
    const crater = new THREE.LatheGeometry(
      [[1.7, -0.3], [1.32, 0.14], [1.08, 0.3], [0.9, 0.14], [0.6, -0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateX(Math.PI / 2);
    shade(crater, (x, y, z, color, set) => {
      const a = Math.atan2(y, x);
      const uneven = 1 + 0.16 * (ripple(item.seed + vent.x, (a + 4) * 2.1) - 0.5);
      set(x * uneven, y * uneven, z * (0.8 + 0.4 * ripple(item.seed, (a + 4) * 3)));
      const d = Math.hypot(x, y);
      color.copy(flesh).multiplyScalar(lerp(0.62, 1.02, smooth(0.62, 1.1, d)));
      return 1 - smooth(1.15, 1.65, d);
    });
    const wall = new THREE.Mesh(crater, new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.35, clearcoat: 0.5 }));
    const pit = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24).translate(0, 0, 0.03), new THREE.MeshStandardMaterial({ color: '#5e1a14', roughness: 0.35 }));
    const blister = new THREE.SphereGeometry(0.9, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, main ? 0.55 : 0.75);
    shade(blister, (x, y, z, color, set) => {
      const lump = 1 + 0.12 * (ripple(item.seed + 5, x * 3 + 9) + ripple(item.seed + 6, y * 3 + 9) - 1);
      set(x, y, z * lump);
      const d = Math.hypot(x, y);
      color.copy(PUS).lerp(PALE, 0.75 * (1 - smooth(0.15, 0.75, d))).multiplyScalar(0.94 + 0.1 * noise(item.seed, Math.round(x * 90 + y * 70)));
      gild(color, gold * 0.62);
      return 1;
    });
    const head = new THREE.Mesh(blister, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
    polish(head.material, gold * 0.5, look.shine);
    wall.renderOrder = 1;
    for (const m of [wall, pit, head]) m.receiveShadow = true;
    seat.add(wall, pit, head);
    const jet = new Strand(0.2, main ? 90 : 40, 10);
    polish(jet.mesh.material, gold * 0.75, look.shine);
    root.add(seat, jet.mesh);
    return { ...vent, seat, head, pit, jet, main };
  });
  const profile = (x: number, y: number) => Math.exp(-((x * x + y * y) / 1.25 ** 2));

  return {
    root,
    height: ({ index, count, progress }) => r * lerp(0.98, 0.16, (index + smooth(0.05, 0.9, progress)) / count),
    pose(p) {
      const mound = this.height(p);
      const [side, up] = [new THREE.Vector3(1, 0, 0).applyQuaternion(p.rotation), new THREE.Vector3(0, 1, 0).applyQuaternion(p.rotation)];
      vents.forEach((v, k) => {
        // With fewer or more eruptions than usual, the heads share out whatever there is
        const turn = Math.round(v.turn * (p.count - 1));
        const flow = p.gone || p.index > turn ? 1 : p.index < turn ? 0 : p.progress;
        const fall = profile(v.x, v.y);
        const at = p.root.clone().addScaledVector(side, v.x * r).addScaledVector(up, v.y * r).addScaledVector(p.normal, mound * (fall - 1));
        const outward = p.normal.clone()
          .addScaledVector(side, ((v.x * 2 * fall) / 1.25 ** 2) * (mound / r)).addScaledVector(up, ((v.y * 2 * fall) / 1.25 ** 2) * (mound / r)).normalize();
        v.seat.position.copy(at).addScaledVector(outward, r * 0.01);
        v.seat.quaternion.setFromUnitVectors(Z, outward);
        v.seat.scale.setScalar(r * v.size * Math.max(0.001, p.shut) * (p.gone ? 0.8 : 1));
        v.head.visible = flow < 0.35;
        // Swells just before giving in
        v.head.scale.set(1, 1, flow > 0 ? 1.35 - flow * 3 : v.main && p.open ? 1.12 : 1);
        v.pit.visible = !v.head.visible || flow > 0;
        v.jet.mesh.visible = flow > 0 && !p.gone;
        if (!v.jet.mesh.visible) return;
        const girth = r * v.size * (v.main ? 0.62 : 0.72);
        const length = girth * (v.main ? 26 : 17);
        const visible = Math.max(girth * 0.1, smooth(0, 1, flow) * length);
        const heading = noise(item.seed, k + 50) * Math.PI * 2;
        const points = walk(v.jet.rings, visible, at.clone().addScaledVector(outward, -girth * 0.5), (walked, d) => {
          const bend = 2.3 * smooth(0.08, 0.6, walked / length);
          const spin = heading + (walked / length) * (v.main ? 13 : 8);
          d.copy(outward).multiplyScalar(Math.cos(bend)).addScaledVector(side, Math.sin(bend) * Math.cos(spin)).addScaledVector(up, Math.sin(bend) * Math.sin(spin));
          d.y -= 0.9 * (walked / length);
        }, (point, walked) => {
          if (walked > girth * 3) p.clear(point, girth * 1.1);
        });
        v.jet.update((t, position, color) => {
          position.copy(along(points, t));
          const ahead = visible * (1 - t);
          return girth * pusMatter(item.seed + k, ahead / length, gold, color) * Math.sqrt(clamp(ahead / (girth * 1.1), 0.02, 1));
        });
      });
    },
    dispose: () => disposeAll(root),
  };
}

function pusMatter(seed: number, m: number, gold: number, color: THREE.Color): number {
  color.copy(PUS).lerp(PALE, clamp(m * 1.1 - 0.1 + (ripple(seed, m * 14) - 0.5) * 0.5, 0, 1));
  color.multiplyScalar(0.92 + 0.12 * ripple(seed + 2, m * 50));
  gild(color, gold * 0.88);
  return 0.78 + 0.42 * ripple(seed + 1, m * 17) + 0.1 * ripple(seed, m * 45);
}

// --- El Fósil --------------------------------------------------------------

/** Strata from the outside in, plus the slab that is left with the shell on it. */
const STRATA = ['#a08c6c', '#5f4c3b', '#cf9d50', '#e6d3ab'].map((c) => new THREE.Color(c));
const SLAB = new THREE.Color('#7a6a55');
const SHELL = [new THREE.Color('#e6cf9f'), new THREE.Color('#8a5a34')];

/** Ragged slab with chipped edges, lying on z = 0. */
function slabGeometry(seed: number, radius: number, thickness: number, tone: THREE.Color, gold: number): THREE.BufferGeometry {
  const sides = 13;
  const positions: number[] = [];
  const colors: number[] = [];
  const ring = (scale: number, z: number, jag: number, n: number) => Array.from({ length: sides }, (_, i) => {
    const a = ((i + (noise(seed, i + 60) - 0.5) * 0.6) / sides) * Math.PI * 2;
    const d = radius * scale * (0.8 + 0.34 * noise(seed, i)) * (1 + (noise(seed + 0.07 * n, i + 30) - 0.5) * jag);
    return new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d * 0.9, z * thickness);
  });
  const rings = [ring(1, 0, 0, 0), ring(1.03, 0.45, 0.1, 1), ring(0.9, 1, 0.12, 2), ring(0.5, 1.12, 0.3, 3)];
  const peak = new THREE.Vector3(radius * 0.06, 0, thickness * 1.02);
  const color = new THREE.Color();
  let face = 0;
  const triangle = (...points: THREE.Vector3[]) => {
    color.copy(tone).multiplyScalar(0.8 + 0.36 * noise(seed + 0.3, face));
    gild(color, gold * (noise(seed + 0.5, face) > 0.45 ? 0.7 : 0.25));
    face++;
    for (const p of points) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      triangle(rings[k][i], rings[k][j], rings[k + 1][i]);
      triangle(rings[k][j], rings[k + 1][j], rings[k + 1][i]);
    }
  for (let i = 0; i < sides; i++) triangle(rings[3][i], rings[3][(i + 1) % sides], peak);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const stone = (gold: number, shine: THREE.Texture | null) => {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  polish(material, gold, shine);
  return material;
};

/** A coiled shell with ribs, flat on XY. */
function shellStrand(gold: number, shine: THREE.Texture | null, rings: number): Strand {
  const strand = new Strand(0.38, rings, 12);
  polish(strand.mesh.material, gold, shine);
  const turns = 2.6;
  strand.update((t, position, color) => {
    const size = Math.exp((t - 1) * 1.95);
    const a = -t * turns * Math.PI * 2;
    position.set(Math.cos(a) * size * 0.72, Math.sin(a) * size * 0.72, 0);
    const rib = 0.5 + 0.5 * Math.sin(t * turns * 74);
    color.copy(SHELL[1]).lerp(SHELL[0], 0.25 + 0.75 * rib);
    gild(color, gold * 0.85);
    return size * 0.27 * (0.86 + 0.2 * rib);
  });
  return strand;
}

function createFossil(item: Item, rare: Rare, look: FindLook): FindModel {
  const r = item.r * UNIT;
  const gold = rare.golden ? 1 : 0;
  const root = new THREE.Group();
  const step = r * 0.2;
  const slab = new THREE.Mesh(slabGeometry(item.seed + 0.9, r, step * 0.9, SLAB, gold), stone(gold * 0.6, look.shine));
  const shell = shellStrand(gold * 0.7, look.shine, 90).mesh;
  shell.scale.setScalar(r * 0.6);
  shell.position.z = step * 1.15;
  root.add(slab, shell);
  // Biggest at the bottom, so the edge of every layer shows from above
  const plates = STRATA.map((tone, k) => {
    const level = STRATA.length - 1 - k;
    const mesh = new THREE.Mesh(slabGeometry(item.seed + k * 0.17, r * (0.98 - level * 0.17), step * 0.85, tone, gold), stone(gold * 0.6, look.shine));
    mesh.position.set((noise(item.seed, k + 70) - 0.5) * r * 0.16, (noise(item.seed, k + 80) - 0.5) * r * 0.16, step * (0.7 + level * 0.85));
    mesh.rotation.z = noise(item.seed, k + 90) * 6;
    root.add(mesh);
    return mesh;
  });
  root.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  const places = plates.map((m) => m.position.clone());

  return {
    root,
    height: () => 0,
    pose(p) {
      root.visible = !p.gone;
      // One layer per stop; the last one is the shell itself, coming loose
      const worn = ((p.index + p.progress) / p.count) * (plates.length + 1);
      plates.forEach((plate, k) => {
        const own = clamp(worn - k, 0, 1);
        plate.visible = own < 1;
        plate.scale.set(1 - own * 0.16, 1 - own * 0.16, 1 - own * 0.45);
        plate.position.copy(places[k]);
        plate.position.x += Math.sin(own * 40) * r * 0.05 * (own > 0 ? 1 : 0);
        plate.rotation.x = own * 0.16;
      });
      const rocking = clamp(worn - plates.length, 0, 1);
      root.children[0].rotation.z = shell.rotation.z = Math.sin(rocking * 26) * 0.14;
    },
    dispose: () => disposeAll(root),
  };
}

// --- La Antena -------------------------------------------------------------

function createAntenna(item: Item, rare: Rare, look: FindLook, direction: THREE.Vector3): FindModel {
  const length = item.r * UNIT;
  const gold = rare.golden ? 1 : 0;
  const thick = 0.0175;
  const strand = new Strand(0.32, 120, 8);
  polish(strand.mesh.material, gold * 0.85, look.shine);
  const hue = new THREE.Color(look.hair).multiplyScalar(0.8);
  const root = new THREE.Group();
  root.add(strand.mesh);
  const turn = noise(item.seed, 5) * Math.PI * 2;

  return {
    root,
    height: () => 0,
    pose(p) {
      root.visible = !p.gone;
      if (p.gone) return;
      const out = (p.index + p.progress) / p.count;
      const from = p.root.clone().addScaledVector(p.normal, -thick * 0.5);
      const held = length * ANTENNA_HOLD;
      const [side, up] = across(direction);
      const taut = p.tip?.clone().sub(from);
      const pull = taut?.clone().normalize();
      const swing = p.tip ? 0.16 * p.force * Math.sin(p.time * 31) : 0.5 * Math.exp(-p.loose * 3.2) * Math.sin(p.loose * 24);
      const points = walk(strand.rings, length * (p.tip ? 1 : 1 + out * 0.15), from, (walked, d) => {
        const t = walked / length;
        const free = p.tip ? smooth(ANTENNA_HOLD, 1, t) : t;
        d.copy(p.tip ? pull! : direction);
        // A lazy S that hooks over at the end
        d.addScaledVector(side, 0.55 * Math.sin(free * 5.2 + turn) * free + swing * free);
        d.addScaledVector(up, 0.4 * Math.sin(free * 7.5 + turn) * free + (p.tip ? 0 : 1.5 * smooth(0.8, 1, free)));
        if (p.tip) d.addScaledVector(p.normal, -0.9 * free);
        d.y -= (p.tip ? 2 : 1.1) * free * free;
      }, (at, walked) => {
        if (walked > length * 0.12) p.clear(at, thick);
      });
      // Up to the tweezers it is a straight, stretched line; the rest hangs from them
      const stretch = taut ? held / taut.length() : 1;
      const bulb = smooth(0.55, 0.95, out);
      const grip = Math.round(ANTENNA_HOLD * strand.rings);
      const shift = taut ? p.tip!.clone().sub(points[grip]) : null;
      strand.update((t, position, color) => {
        const i = Math.round(t * strand.rings);
        if (shift && i <= grip) {
          position.lerpVectors(from, p.tip!, i / grip);
          if (i > grip * 0.3) p.clear(position, thick);
        } else {
          position.copy(points[i]);
          if (shift) {
            position.add(shift);
            p.clear(position, thick);
          }
        }
        color.copy(hue).lerp(PALE, 0.1 * smooth(0.7, 1, t));
        gild(color, gold * 0.8);
        const width = thick * (t < 0.1 ? 1 : lerp(1, 0.32, ((t - 0.1) / 0.9) ** 1.4));
        if (bulb && t < 0.05) {
          color.lerp(IVORY, bulb * (1 - (t / 0.05) ** 2));
          return width * (1 + 1.1 * bulb * Math.sin((t / 0.05) * Math.PI));
        }
        return i < grip ? width * Math.sqrt(clamp(stretch, 0.4, 1)) : width;
      });
    },
    dispose: () => disposeAll(root),
  };
}

/** Distance from the skin to the tweezers, for the finds that are pulled. */
export function pullLength(item: Item, { index, count, progress }: RarePhase, force: number): number {
  const r = item.r * UNIT;
  if (item.rare!.id === 'antenna') {
    // Resists, stretching more than it gives, until it finally lets go
    return r * ANTENNA_HOLD * (0.75 + 1.35 * (index + progress) / count + 0.4 * Math.min(1.15, force));
  }
  // Hand over hand: two pulls per stop, each starting close to the skin again
  const pull = clamp(progress * 2, 0, 1.9999);
  const t = pull % 1;
  const first = index === 0 && pull < 1;
  const reach = !first && t < 0.16 ? lerp(5.6, 1.9, smooth(0, 0.16, t)) : lerp(1.9, 5.6, first ? t : (t - 0.16) / 0.84);
  return r * (reach + force * 0.4);
}

export function createFind(item: Item, look: FindLook, direction: THREE.Vector3): FindModel {
  const rare = item.rare!;
  switch (rare.id) {
    case 'giant': return createGiant(item, rare, look);
    case 'endless': return createEndless(item, rare, look);
    case 'volcano': return createVolcano(item, rare, look);
    case 'fossil': return createFossil(item, rare, look);
    case 'antenna': return createAntenna(item, rare, look, direction);
  }
}

// --- On show ---------------------------------------------------------------

/** The find by itself, whole, for the celebration and the album. */
export function createTrophy({ id, golden }: Rare, look: FindLook, seed = 0.37): Trophy {
  const root = new THREE.Group();
  const gold = golden ? 1 : 0;
  let animate: Trophy['animate'] = () => {};
  const strand = (roughness: number, rings: number, sides: number, shape: Shape, relief?: Parameters<Strand['update']>[1]) => {
    const s = new Strand(roughness, rings, sides);
    polish(s.mesh.material, gold, look.shine);
    s.update(shape, relief);
    root.add(s.mesh);
    return s;
  };

  if (id === 'giant') {
    const length = 3.1;
    const points = walk(PLUG_RINGS, length, new THREE.Vector3(0.62, -0.78, 0), (walked, d) => {
      const t = walked / length;
      const a = 1.0 + 2.6 * Math.sin(t * 4.6 + 0.3) * (0.35 + t * 0.5);
      d.set(Math.cos(a), Math.sin(a) * 0.95 + 0.25, 0.5 * Math.cos(t * 6));
    });
    center(points);
    strand(0.42, PLUG_RINGS, 16, (t, position, color) => {
      position.copy(along(points, t));
      const radius = plugMatter(seed, 1 - t, 4, color);
      gild(color, gold * 0.78);
      return 0.205 * radius * Math.sqrt(clamp(((1 - t) * length) / 0.18, 0.02, 1));
    }, (t, s) => plugRelief(seed, 1 - t, s));
  } else if (id === 'endless') {
    strand(0.36, 1100, 6, (t, position, color) => {
      const tail = smooth(0.955, 1, t);
      skein(seed, t * 46, position);
      position.multiplyScalar(0.78);
      position.x += tail * 0.5;
      position.y -= tail * 0.66;
      gild(color.copy(INK).multiplyScalar(1.5), gold * 0.9);
      return 0.026 * (1 - 0.5 * tail);
    });
  } else if (id === 'volcano') {
    // The core with everything it threw out still attached
    const core = new THREE.SphereGeometry(0.5, 56, 40);
    shade(core, (x, y, z, color, set) => {
      const lump = 1 + 0.16 * Math.sin(x * 7 + seed * 9) * Math.sin(y * 6) + 0.12 * Math.sin(z * 8 + x * 3) + 0.05 * Math.sin(y * 17 + z * 13);
      set(x * lump, y * lump * 0.92, z * lump);
      color.copy(AMBER).lerp(PUS, clamp(0.75 + (lump - 1) * 3, 0, 1)).lerp(PALE, clamp((lump - 1) * 5, 0, 0.5));
      gild(color, gold * 0.9);
      return 1;
    });
    const mesh = new THREE.Mesh(core, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
    polish(mesh.material, gold, look.shine);
    root.add(mesh);
    const directions = [[0.2, 1, 0.3], [0.95, 0.25, 0.3], [-0.9, 0.35, 0.35], [-0.5, -0.8, 0.4], [0.55, -0.75, 0.3], [0, 0.15, -1]];
    directions.forEach((where, k) => {
      const outward = new THREE.Vector3(...where).normalize();
      const [side, up] = across(outward);
      const length = k ? 0.85 : 1.25;
      const points = walk(40, length, outward.clone().multiplyScalar(0.36), (walked, d) => {
        const bend = 4.4 * (walked / length) ** 1.5;
        d.copy(outward).multiplyScalar(Math.cos(bend)).addScaledVector(side, Math.sin(bend) * Math.cos(k * 2 + walked * 4)).addScaledVector(up, Math.sin(bend) * Math.sin(k * 2 + walked * 4));
      });
      strand(0.2, 40, 10, (t, position, color) => {
        position.copy(along(points, t));
        return (k ? 0.1 : 0.14) * pusMatter(seed + k, 1 - t, gold, color) * Math.sqrt(clamp(((1 - t) * length) / 0.12, 0.02, 1));
      });
    });
  } else if (id === 'fossil') {
    const whole = new THREE.Group();
    const layers: [number, number, THREE.Color][] = [[1, -0.3, SLAB], [0.93, -0.14, STRATA[2]], [0.84, 0, STRATA[1]]];
    layers.forEach(([radius, z, tone], k) => {
      const mesh = new THREE.Mesh(slabGeometry(seed + k * 0.21, radius, 0.2, tone, gold), stone(gold * 0.8, look.shine));
      mesh.position.z = z;
      whole.add(mesh);
    });
    const shell = shellStrand(gold, look.shine, 200).mesh;
    shell.scale.setScalar(0.66);
    shell.position.z = 0.27;
    whole.add(shell);
    whole.rotation.set(-0.35, 0.3, 0);
    root.add(whole);
  } else {
    const hue = new THREE.Color(look.hair).multiplyScalar(0.8);
    // Winds up on itself: laid out straight it would not fit anywhere
    const shape = (shake: number): Shape => (t, position, color) => {
      const a = t * 17;
      const wide = lerp(0.24, 0.78, Math.sin(t * Math.PI) ** 0.8);
      position.set(Math.cos(a) * wide + shake * Math.sin(t * 9) * t, lerp(-1.02, 1.05, t) + 0.08 * Math.sin(a * 1.5), Math.sin(a) * wide * 0.8 + shake * t);
      color.copy(hue).lerp(PALE, 0.1 * smooth(0.7, 1, t));
      gild(color, gold * 0.88);
      const width = 0.06 * lerp(1, 0.35, t ** 1.4);
      if (t < 0.05) {
        color.lerp(IVORY, 1 - t / 0.05);
        return width * (1 + 1.3 * Math.sin((t / 0.05) * Math.PI));
      }
      return width;
    };
    const s = strand(0.32, 300, 10, shape(0));
    animate = (time) => s.update(shape(0.32 * Math.exp(-time * 2.2) * Math.sin(time * 26)));
  }
  return { root, animate, dispose: () => disposeAll(root) };
}

function center(points: THREE.Vector3[]): void {
  const middle = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
  for (const p of points) p.sub(middle);
}

/** Colours every vertex, and lets it be moved. `paint` returns its opacity. */
function shade(
  geometry: THREE.BufferGeometry,
  paint: (x: number, y: number, z: number, color: THREE.Color, set: (x: number, y: number, z: number) => void) => number,
): void {
  const p = geometry.getAttribute('position');
  const colors = new Float32Array(p.count * 4);
  const color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const alpha = paint(p.getX(i), p.getY(i), p.getZ(i), color, (x, y, z) => p.setXYZ(i, x, y, z));
    colors.set([color.r, color.g, color.b, alpha], i * 4);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geometry.computeVertexNormals();
}
