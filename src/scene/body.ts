import * as THREE from 'three';
import type { Character, Lock } from '../character';
import { BACK_DEPTH, halfWidth, headZ, ORIGIN, profile, ROUNDNESS, toWorld, UNIT } from '../head';
import { SCULPT } from '../hideout';
import { noise } from './strand';

const FRONT_COLUMNS = 440;
const BACK_COLUMNS = 72;
const ROWS = 400;

const signedPower = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;

/** Closed head mesh whose front is exactly headZ(). */
/** `detail` below 1 gives a coarse version, enough to cast shadows. */
export function createHeadGeometry(c: Character, detail = 1): THREE.BufferGeometry {
  const frontColumns = Math.round(FRONT_COLUMNS * detail);
  const backColumns = Math.round(BACK_COLUMNS * detail);
  const rows = Math.round(ROWS * detail);
  const columns = frontColumns + backColumns;
  const positions: number[] = [];
  const uvs: number[] = [];
  const faces: number[] = [];
  const fronts: number[] = [];
  const index: number[] = [];
  const power = 2 / ROUNDNESS;
  const { top, bottom } = c.relief;
  for (let row = 0; row <= rows; row++) {
    const angle = 0.02 + (row / rows) * (Math.PI - 0.04);
    const y = (top + bottom) / 2 - ((bottom - top) / 2) * Math.cos(angle);
    const w = halfWidth(c, y);
    for (let column = 0; column < columns; column++) {
      const front = column <= frontColumns;
      const a = front
        ? -Math.PI / 2 + (column / frontColumns) * Math.PI
        : Math.PI / 2 + ((column - frontColumns) / backColumns) * Math.PI;
      const x = ORIGIN.x + w * signedPower(Math.sin(a), power);
      const z = front ? headZ(c, x, y) : -BACK_DEPTH * profile(c, y) * Math.abs(Math.cos(a)) ** power;
      const p = toWorld(x, y, z);
      positions.push(p.x, p.y, p.z);
      uvs.push(x / 1000, 1 - y / 1200);
      faces.push(x, y);
      fronts.push(front ? 1 : 0);
      if (row === rows) continue;
      const next = (column + 1) % columns;
      const i = row * columns + column;
      const j = row * columns + next;
      index.push(i, i + columns, j, j, i + columns, j + columns);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aFace', new THREE.Float32BufferAttribute(faces, 2));
  geometry.setAttribute('aFront', new THREE.Float32BufferAttribute(fronts, 1));
  geometry.setAttribute('aBump', new THREE.BufferAttribute(new Float32Array(positions.length / 3 * 4), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export interface Eye {
  /** Tinted red while the eye is dirty. */
  white: THREE.MeshStandardMaterial;
  root: THREE.Group;
  ball: THREE.Object3D;
  upper: THREE.Object3D;
  lower: THREE.Object3D;
}

export function createEye(c: Character, index: number): Eye {
  const { x, y } = c.eyes[index];
  const { eyelids, palette } = c;
  const radius = eyelids.ball * UNIT;
  const root = new THREE.Group();
  const p = toWorld(x, y, headZ(c, x, y));
  root.position.set(p.x, p.y, p.z - eyelids.sink * UNIT);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = palette.sclera ?? '#f6efe8';
  ctx.fillRect(0, 0, 512, 512);
  // Sphere UVs put +Z at u = 0.25 after the rotation below.
  const [cx, cy] = [256, 256];
  const disc = (rx: number, ry: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, 7);
    ctx.fill();
  };
  disc(43, 86, palette.irisRim);
  disc(39, 79, palette.iris);
  ctx.strokeStyle = palette.irisRays;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 17, cy + Math.sin(a) * 34);
    ctx.lineTo(cx + Math.cos(a) * (28 + (i % 4) * 2.5), cy + Math.sin(a) * (56 + (i % 4) * 5));
    ctx.stroke();
  }
  disc(17, 34, palette.pupil ?? '#0c0908');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const white = new THREE.MeshStandardMaterial({ map, roughness: 0.08 });
  const ball = new THREE.Group();
  const eyeball = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 32),
    white,
  );
  eyeball.rotation.y = -Math.PI / 2; // texture centre faces the viewer
  ball.add(eyeball);

  const lidMaterial = new THREE.MeshStandardMaterial({ color: palette.lid, roughness: 0.55 });
  const lid = (up: boolean) => {
    const group = new THREE.Group();
    const r = (up ? eyelids.upper : eyelids.lower) * UNIT;
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(r, 48, 20, 0, Math.PI * 2, up ? 0 : Math.PI / 2, Math.PI / 2),
      lidMaterial,
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r, up ? c.lashes : 0.022, 8, 48, Math.PI),
      up ? new THREE.MeshStandardMaterial({ color: palette.lash, roughness: 0.7 }) : lidMaterial,
    );
    rim.rotation.x = Math.PI / 2;
    shell.castShadow = up;
    group.add(shell, rim);
    return group;
  };
  const upper = lid(true);
  const lower = lid(false);
  upper.rotation.x = -eyelids.openUpper;
  lower.rotation.x = eyelids.openLower;
  root.add(ball, upper, lower);
  return { root, ball, upper, lower, white };
}

const TINTS = {
  milky: { iris: '#a9b5ab', irisRim: '#8b978e', irisRays: 'rgba(235,240,232,0.5)', pupil: '#8d988f' },
  green: { iris: '#5f9a2c', irisRim: '#23400e', irisRays: 'rgba(215,245,140,0.5)' },
  red: { iris: '#c8321e', irisRim: '#560d06', irisRays: 'rgba(255,180,120,0.55)' },
};

/** The lids of a sculpted eye are part of the skin: these ones wait behind them for a blink. */
export function createSculptedEye(c: Character, index: number): Eye {
  const { x, y, z, r, tint } = c.sculpture!.eyes[index];
  const palette = { ...c.palette, ...(tint && TINTS[tint]) };
  const eye = createEye({ ...c, palette }, index);
  const scale = (r * SCULPT.scale) / c.eyelids.ball;
  eye.root.scale.setScalar(scale);
  eye.root.position.set((x * SCULPT.scale) / 100, (y * SCULPT.scale + 600 - SCULPT.y) / 100, (z * SCULPT.scale) / 100);
  return eye;
}

export function createEar(c: Character, index: number): THREE.Mesh {
  const ear = c.ears[index];
  const outline = new THREE.CatmullRomCurve3(
    [[0, -0.12], [0.2, -0.1], [0.34, 0.0], [0.46, 0.08], [0.58, 0.0], [0.72, 0.06], [0.86, 0.2], [0.97, 0.15], [1, 0], [0.86, -0.14], [0, -0.22]]
      .map(([r, h]) => new THREE.Vector3(r, h, 0)),
  );
  const points = outline.getPoints(60).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  const geometry = new THREE.LatheGeometry(points, 56);
  const skin = new THREE.Color(c.palette.skin);
  const inner = c.palette.blood ? new THREE.Color(c.palette.blood).multiplyScalar(0.3) : new THREE.Color('#5a2416');
  const colors: number[] = [];
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    const front = position.getY(i) > -0.13;
    const tint = skin.clone().lerp(inner, front ? Math.max(0, 0.85 - r * 1.9) : 0);
    tint.lerp(new THREE.Color(c.palette.blood ?? '#d0614a'), front ? 0.16 : 0.05);
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.rotateX(Math.PI / 2);
  // rotateX(+90°) turns the lathe axis towards the viewer.
  geometry.scale((ear.rx + 6) * UNIT, ear.ry * UNIT, 1);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
  );
  const p = toWorld(ear.x, ear.y, 0);
  mesh.position.set(p.x, p.y, 0);
  mesh.rotation.z = ear.x < 500 ? 0.1 : -0.1;
  if (c.earrings) {
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshStandardMaterial({ color: c.earrings, roughness: 0.25, metalness: 0.8 }));
    stud.position.set(0, -ear.ry * 0.84 * UNIT, 0.12);
    mesh.add(stud);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Hair showing below the towel, on both sides, as a single mesh. */
export function createLocks(c: Character): THREE.Mesh {
  const positions: number[] = [];
  const index: number[] = [];
  for (const lock of c.locks) for (const side of [-1, 1]) growLock(lock, side, positions, index);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: c.palette.hair, roughness: 0.5 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Several thin strands side by side, ending in a point. */
function growLock(lock: Lock, side: number, positions: number[], index: number[]): void {
  const RINGS = 28;
  const SIDES = 5;
  const STRANDS = Math.round(16 + lock.radius);
  const curve = new THREE.CatmullRomCurve3(lock.points.map((p) => {
    const at = toWorld(ORIGIN.x + side * p.x, p.y, p.z);
    return new THREE.Vector3(at.x, at.y, at.z);
  }));
  const radius = lock.radius * UNIT;
  for (let k = 0; k < STRANDS; k++) {
    const angle = k * 2.4;
    const reach = Math.sqrt((k + 0.5) / STRANDS) * radius;
    const end = 0.78 + 0.22 * noise(k + 1, lock.radius);
    const first = positions.length / 3;
    for (let ring = 0; ring <= RINGS; ring++) {
      const t = ring / RINGS;
      const center = curve.getPoint(t * end);
      // Tight where the towel holds it, fullest a little below, gathered towards the tip
      const gather = 0.55 + 0.45 * Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) - 0.5 * t ** 1.5;
      const wave = 0.12 * radius * Math.sin(t * 9 + k * 1.7);
      center.x += Math.cos(angle) * reach * gather + wave;
      center.z += Math.sin(angle) * reach * gather;
      const thickness = radius * 0.13 * (1 - t ** 3);
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2;
        positions.push(center.x + Math.cos(a) * thickness, center.y, center.z + Math.sin(a) * thickness);
        if (ring === RINGS) continue;
        const [i, j] = [first + ring * SIDES + s, first + ring * SIDES + ((s + 1) % SIDES)];
        index.push(i, j, i + SIDES, j, j + SIDES, i + SIDES);
      }
    }
  }
}

/** Terry cloth turban wrapped over the hair. */
export function createTowel(c: Character, style: NonNullable<Character['towelStyle']>): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshPhysicalMaterial({
    color: c.palette.towel, roughness: 1, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(c.palette.towelSheen),
    bumpMap: clothTexture(), bumpScale: 2.2,
  });
  const { width, knot } = style;
  const edge = (angle: number) => {
    const x = Math.sin(angle) * 3.12;
    const front = toWorld(500, c.towelLine(500 + (x * width) / UNIT), 0).y;
    // Drops a little further behind the ears.
    return front - Math.max(0, -Math.cos(angle)) * 0.9;
  };
  const columns = 180;
  const rows = 60;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const crown = 6.05;
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) {
      const t = row / rows;
      const angle = (column / columns) * Math.PI * 2;
      const lift = Math.sin((t * Math.PI) / 2);
      const spread = Math.max(0.001, Math.cos((t * Math.PI) / 2)) ** 0.72;
      const fold = 0.2 * Math.abs(Math.sin(angle * 2 + t * 4.2)) ** 0.7 * Math.sin(Math.min(1, t * 5) * (Math.PI / 2)) * spread;
      const r = spread * (1 + 0.05 * Math.sin(t * Math.PI)) + fold / 3;
      const bottom = edge(angle);
      positions.push(Math.sin(angle) * r * 3.2, bottom + (crown - bottom) * lift + fold * 0.4, Math.cos(angle) * r * 2.85 - 0.12);
      uvs.push((column / columns) * 26, t * 12);
      if (row === rows || column === columns) continue;
      const i = row * (columns + 1) + column;
      index.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, material));

  const rimPoints = Array.from({ length: 64 }, (_, i) => {
    const angle = (i / 64) * Math.PI * 2;
    return new THREE.Vector3(Math.sin(angle) * 3.17, edge(angle) + 0.2, Math.cos(angle) * 2.72 - 0.1);
  });
  const rim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints, true), 160, 0.27, 14, true),
    material.clone(),
  );
  rim.material.bumpMap = clothTexture(60, 4);
  group.add(rim);

  const roll = (points: number[][], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, 50, radius, 16), rim.material);
  };
  if (knot === 'twist') {
    // One end twisted and thrown back over the crown
    group.add(
      roll([[-1.3, 3.55, 2.62], [-0.55, 4.0, 2.95], [0.1, 4.75, 2.85], [0.2, 5.6, 2.0], [0.05, 6.2, 0.6], [0, 6.1, -0.9]], 0.4),
      roll([[1.3, 3.55, 2.62], [0.6, 3.95, 2.92], [0.1, 4.5, 2.86], [-0.25, 5.4, 2.2], [-0.2, 6.15, 0.8], [0, 6.05, -0.8]], 0.36),
    );
  } else {
    // Two crossed rolls, at the front or above one ear
    const crossed = new THREE.Group();
    for (const side of [-1, 1])
      crossed.add(roll([[side * 1.5, 3.75, 2.5], [side * 0.62, 4.15, 2.88], [side * -0.1, 4.6, 2.86], [side * -0.55, 5.1, 2.35], [side * -0.75, 5.6, 1.5]], 0.34));
    if (knot === 'side') crossed.rotation.y = 0.75;
    group.add(crossed);
  }
  group.scale.x = width;
  group.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  return group;
}

function clothTexture(repeatX = 1, repeatY = 1): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#555';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    const v = 90 + ((i * 67) % 160);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc((i * 47.3) % 128, (i * 83.7) % 128, 3.4, i, i + 3.6);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  return texture;
}

export function createBust(c: Character): THREE.Group {
  const group = new THREE.Group();
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.85, 3.4, 48),
    new THREE.MeshStandardMaterial({ color: c.palette.skin, roughness: 0.6 }),
  );
  neck.position.set(0, -4.3, -0.75);
  const cloth = new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 1, bumpMap: clothTexture(18, 10), bumpScale: 2 });
  const profilePoints = [[1.7, -4.7], [2.3, -4.95], [3.6, -5.45], [4.8, -6.1], [5.3, -7.2], [5.4, -10]];
  const robe = new THREE.Mesh(
    new THREE.LatheGeometry(
      new THREE.CatmullRomCurve3(profilePoints.map(([r, y]) => new THREE.Vector3(r, y, 0))).getPoints(40)
        .map((p) => new THREE.Vector2(p.x, p.y)).reverse(), 80),
    cloth,
  );
  robe.scale.z = 0.56;
  robe.position.z = -0.7;
  const { neck: neckWidth, shoulders } = c.bust;
  neck.scale.set(neckWidth, 1, neckWidth);
  robe.scale.x = shoulders;
  group.add(neck, robe);
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 1.75, -4.35, -1.2),
          new THREE.Vector3(side * 1.85, -4.75, 0),
          new THREE.Vector3(side * 1.2, -5.6, 1.15),
          new THREE.Vector3(side * 0.1, -7.2, 1.9),
        ]), 40, 0.36, 14),
      cloth,
    );
    lapel.scale.x = shoulders;
    group.add(lapel);
  }
  group.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  return group;
}
