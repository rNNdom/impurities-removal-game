import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lerp } from '../geometry';
import { UNIT } from '../head';
import { STRIP, stripHalfWidth } from '../strip';
import type { ToolId } from '../types';

/** Tool with its working tip at the origin and its body along +Y. X is the wide side. */
export interface ToolModel {
  root: THREE.Group;
  /** 0 relaxed .. 1 fully applied. */
  press?: (amount: number) => void;
  /** Residue collected, 0-1. */
  soil?: (amount: number) => void;
  /** Stretches the working end sideways, 1 being its usual width. */
  widen?: (factor: number) => void;
  /** Camera height that frames the icon. */
  frame: { center: number; size: number };
}

const steel = new THREE.MeshStandardMaterial({ color: '#dfe7ea', metalness: 1, roughness: 0.2 });
const darkSteel = new THREE.MeshStandardMaterial({ color: '#8b999d', metalness: 1, roughness: 0.35 });
const green = new THREE.MeshPhysicalMaterial({ color: '#16443a', roughness: 0.35, clearcoat: 0.7 });
const white = new THREE.MeshPhysicalMaterial({ color: '#f8faf9', roughness: 0.3, clearcoat: 0.6 });
const coral = new THREE.MeshPhysicalMaterial({ color: '#ee6c5b', roughness: 0.4, clearcoat: 0.5 });
const yellow = new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.5 });
const glass = new THREE.MeshPhysicalMaterial({
  color: '#d9f4f6', roughness: 0.05, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false,
});

const cylinder = (material: THREE.Material, top: number, bottom: number, from: number, to: number, open = false) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, to - from, 32, 1, open), material);
  mesh.position.y = (from + to) / 2;
  return mesh;
};
const capsule = (material: THREE.Material, radius: number, from: number, to: number) => {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, to - from - radius * 2, 10, 24), material);
  mesh.position.y = (from + to) / 2;
  return mesh;
};
const block = (material: THREE.Material, w: number, h: number, d: number, y: number, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(0, y, z);
  return mesh;
};
const tube = (material: THREE.Material, radius: number, points: [number, number, number][], closed = false) =>
  new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), 48, radius, 12, closed),
    material,
  );

function weaveTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#ddd';
  for (let i = 0; i < 64; i += 16) {
    ctx.fillRect(i, 0, 8, 64);
    ctx.fillRect(0, i, 64, 8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 7);
  return texture;
}

export function createFinger(): THREE.Group {
  const finger = new THREE.Group();
  // A shade lighter and pinker than the face, so they still stand out against it
  const skin = new THREE.MeshStandardMaterial({ color: '#eeb08c', roughness: 0.55 });
  const nailPolish = new THREE.MeshPhysicalMaterial({ color: '#f7cfc0', roughness: 0.25, clearcoat: 0.8 });
  const points = [[0, 0], [0.1, 0.012], [0.19, 0.07], [0.245, 0.18], [0.265, 0.36], [0.268, 0.75], [0.278, 1.05], [0.292, 1.25], [0.284, 1.45], [0.29, 1.9], [0.31, 3], [0.34, 5], [0.38, 9]];
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(
      new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0))).getPoints(90)
        .map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 32),
    skin,
  );
  body.scale.z = 0.86;
  const nail = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 24, 16),
    nailPolish,
  );
  nail.scale.set(0.95, 1.3, 0.28);
  nail.position.set(0, 0.24, 0.185);
  nail.rotation.x = -0.16;
  finger.add(body, nail);
  // Knuckle creases
  for (const y of [1.17, 1.25, 1.33]) {
    const crease = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.012, 8, 40).rotateX(Math.PI / 2), skin);
    crease.position.y = y;
    crease.scale.z = 0.86;
    finger.add(crease);
  }
  finger.traverse((o) => (o.castShadow = true));
  return finger;
}

const clampSteel = new THREE.MeshPhysicalMaterial({ color: '#8f9ca3', metalness: 0.5, roughness: 0.42, clearcoat: 0.25 });

/** Rounded, so that its edges catch the light. */
const rounded = (w: number, h: number, d: number, y: number, z: number, material: THREE.Material) => {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.42), material);
  m.position.set(0, y, z);
  return m;
};

export interface ClampModel {
  root: THREE.Group;
  /** 1 jaws apart, 0 biting. */
  gape: (amount: number) => void;
  /** Where the cord is tied, in the space of the clamp. */
  ring: THREE.Vector3;
}

/** Bites at the origin with its body along +Y. Same scale as the tools of the game. */
export function createClamp(): ClampModel {
  const root = new THREE.Group();
  const jaws = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.62, side * 0.07);
    pivot.add(rounded(0.52, 0.62, 0.05, -0.24, side * 0.03, clampSteel), ...[-0.42, -0.3, -0.18].map((y) => rounded(0.5, 0.05, 0.05, y, side * 0.06, darkSteel)), rounded(0.36, 0.6, 0.09, 0.32, side * 0.06, coral));
    const teeth = Array.from({ length: 6 }, (_, i) => {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 4).rotateX(side * Math.PI / 2), clampSteel);
      t.position.set(-0.2 + i * 0.08, -0.55, side * -0.02);
      return t;
    });
    pivot.add(...teeth);
    root.add(pivot);
    return { pivot, side };
  });
  const spring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 10, 24), darkSteel);
  spring.rotation.y = Math.PI / 2;
  spring.position.y = 0.62;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.66, 12).rotateZ(Math.PI / 2), darkSteel);
  pin.position.y = 0.62;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 10, 24), darkSteel);
  ring.position.y = 1.2;
  root.add(spring, pin, ring);
  root.traverse((o) => void (o.castShadow = true));
  return {
    root, ring: new THREE.Vector3(0, 1.28, 0),
    gape: (amount) => jaws.forEach(({ pivot, side }) => (pivot.rotation.x = side * (-0.05 - amount * 0.42))),
  };
}


export function createTool(id: ToolId): ToolModel {
  const root = new THREE.Group();
  const model: ToolModel = { root, frame: { center: 1.4, size: 3.2 } };
  switch (id) {
    case 'gauze': {
      const cloth = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, bumpMap: weaveTexture(), bumpScale: 1.1 });
      for (let layer = 0; layer < 3; layer++) {
        const sheet = new THREE.BoxGeometry(0.56, 0.022, 0.5, 18, 1, 16);
        const p = sheet.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const [x, z] = [p.getX(i), p.getZ(i)];
          // Soft folds, with the corners lifting off the skin
          p.setY(i, p.getY(i) + 0.014 * Math.sin(x * 11 + layer) * Math.cos(z * 9) + (x * x + z * z) * 0.55);
        }
        sheet.computeVertexNormals();
        const mesh = new THREE.Mesh(sheet, cloth);
        mesh.position.y = 0.02 + layer * 0.028;
        mesh.rotation.y = layer * 0.09 - 0.08;
        root.add(mesh);
      }
      const finger = createFinger();
      finger.position.y = 0.07;
      finger.rotation.set(-0.95, 0, 0.35); // comes in from below, leaving the pad in view
      root.add(finger);
      model.press = (p) => (finger.position.y = lerp(0.12, 0.07, p));
      model.soil = (s) => cloth.color.set('#ffffff').lerp(new THREE.Color('#b99a5e'), s * 0.75);
      model.frame = { center: 0.08, size: 0.95 };
      break;
    }
    case 'brush': {
      const bristle = new THREE.MeshStandardMaterial({ color: '#ead3b6', roughness: 1 });
      const hairs = new THREE.InstancedMesh(new THREE.ConeGeometry(0.022, 1, 5), bristle, 380);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (let i = 0; i < 380; i++) {
        const r = Math.sqrt(i / 380);
        const a = i * 2.39996;
        const lean = new THREE.Vector3(Math.cos(a) * r * 0.42, -1, Math.sin(a) * r * 0.42).normalize();
        q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean);
        const length = 0.95 - r * r * 0.22;
        m.compose(
          new THREE.Vector3(Math.cos(a) * r * 0.18, 0.92, Math.sin(a) * r * 0.18).addScaledVector(lean, length / 2),
          q, new THREE.Vector3(1.3, length, 1.3));
        hairs.setMatrixAt(i, m);
      }
      root.add(hairs, cylinder(steel, 0.17, 0.23, 0.82, 1.2), capsule(green, 0.17, 1.1, 2.9));
      model.press = (p) => hairs.scale.set(1 + p * 0.35, 1 - p * 0.1, 1 + p * 0.35);
      model.frame = { center: 1.4, size: 3.1 };
      break;
    }
    case 'foam': {
      root.add(cylinder(white, 0.07, 0.07, 0.35, 0.65), capsule(white, 0.17, 0.5, 0.95), cylinder(green, 0.3, 0.42, 0.85, 1.12), cylinder(coral, 0.43, 0.43, 1.12, 2.9), cylinder(white, 0.436, 0.436, 1.5, 2.4), cylinder(darkSteel, 0.44, 0.44, 2.88, 2.98));
      model.frame = { center: 1.65, size: 2.9 };
      break;
    }
    case 'razor': {
      const head = new THREE.Group();
      head.add(block(green, 0.74, 0.2, 0.13, 0.14, 0.07));
      for (let i = 0; i < 3; i++) head.add(block(steel, 0.66, 0.018, 0.04, 0.06 + i * 0.055, 0.0));
      const strip = block(new THREE.MeshStandardMaterial({ color: '#8fe0cf', roughness: 0.4 }), 0.66, 0.035, 0.05, 0.235, 0.0);
      const foam = block(new THREE.MeshStandardMaterial({ color: '#eef3f3', roughness: 0.9 }), 0.7, 0.15, 0.09, 0.13, -0.03);
      head.add(strip, foam);
      root.add(head, tube(steel, 0.06, [[0, 0.18, 0.1], [0, 0.45, 0.22], [0, 0.8, 0.2]]), capsule(green, 0.12, 0.7, 2.6));
      root.children[2].position.z = 0.18;
      model.soil = (s) => {
        foam.visible = s > 0.05;
        foam.scale.set(1, 0.4 + s, 0.4 + s * 2);
      };
      model.soil(0);
      model.widen = (factor) => (head.scale.x = factor);
      model.frame = { center: 1.3, size: 2.8 };
      break;
    }
    case 'trimmer': {
      root.add(cylinder(steel, 0.09, 0.075, 0, 0.42), cylinder(darkSteel, 0.095, 0.095, 0.05, 0.09), cylinder(darkSteel, 0.095, 0.095, 0.14, 0.17));
      root.add(cylinder(steel, 0.2, 0.11, 0.42, 0.62), capsule(green, 0.24, 0.45, 2.5));
      const button = capsule(yellow, 0.07, 1.15, 1.5);
      button.position.z = 0.2;
      root.add(button);
      model.frame = { center: 1.25, size: 2.7 };
      break;
    }
    case 'needle': {
      root.add(new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.7, 16).rotateX(Math.PI).translate(0, 0.35, 0), steel));
      root.add(cylinder(steel, 0.06, 0.024, 0.68, 0.85), capsule(coral, 0.085, 0.8, 2.5), cylinder(steel, 0.088, 0.088, 1.02, 1.08), cylinder(steel, 0.088, 0.088, 1.14, 1.2));
      model.frame = { center: 1.25, size: 2.7 };
      break;
    }
    case 'tweezers': {
      const arms = [-1, 1].map((side) => {
        const pivot = new THREE.Group();
        pivot.position.y = 2.3;
        const arm = tube(steel, 0.036, [[side * 0.012, -2.3, 0], [side * 0.05, -2.05, 0], [side * 0.17, -1.4, 0], [side * 0.17, -0.7, 0], [0, 0, 0]]);
        arm.scale.z = 2.2;
        pivot.add(arm);
        root.add(pivot);
        return { pivot, side };
      });
      root.add(capsule(coral, 0.1, 2.1, 2.5));
      model.press = (p) => arms.forEach(({ pivot, side }) => (pivot.rotation.z = side * lerp(0.055, 0, Math.min(1, p * 4))));
      model.press(0);
      model.frame = { center: 1.25, size: 2.7 };
      break;
    }
    case 'clamp': {
      const clamp = createClamp();
      clamp.gape(0.5);
      root.add(clamp.root);
      model.press = (p) => clamp.gape(lerp(0.8, 0.1, p));
      model.frame = { center: 0.65, size: 1.7 };
      break;
    }
    case 'scraper': {
      const spoon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 18).scale(1, 1.35, 0.3), steel);
      spoon.position.y = 0.3;
      const load = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#d7a72f', roughness: 0.22, clearcoat: 1 }));
      load.position.set(0, 0.3, 0.05);
      root.add(spoon, load, cylinder(steel, 0.05, 0.07, 0.55, 1.7), capsule(coral, 0.12, 1.5, 4.4));
      model.soil = (s) => load.scale.set(s + 0.001, s * 1.2 + 0.001, s * 0.6 + 0.001);
      model.soil(0);
      model.frame = { center: 1.3, size: 3 };
      break;
    }
    case 'fingers': {
      // Only used for the tray icon and while hovering; squeezing places each finger separately.
      const pair = [-1, 1].map((side) => {
        const finger = createFinger();
        finger.position.x = side * 0.3;
        finger.rotation.z = side * -0.42;
        root.add(finger);
        return { finger, side };
      });
      model.press = (p) => pair.forEach(({ finger, side }) => (finger.position.x = side * lerp(0.3, 0.2, p)));
      model.frame = { center: 0.85, size: 2.3 };
      break;
    }
    case 'extractor': {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.024, 12, 48), steel);
      loop.rotation.x = -0.58; // lies flat on the skin at the tool's working angle
      root.add(loop, tube(steel, 0.024, [[0, 0.17, -0.11], [0, 0.32, -0.1], [0, 0.6, 0], [0, 0.9, 0]]), capsule(darkSteel, 0.07, 0.85, 2.3));
      for (let y = 1.05; y < 2.1; y += 0.1) root.add(cylinder(steel, 0.078, 0.078, y, y + 0.04));
      model.frame = { center: 1.15, size: 2.6 };
      break;
    }
    case 'vacuum': {
      const tip = cylinder(glass, 0.2, 0.17, 0, 1.1, true);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 10, 40).rotateX(Math.PI / 2), glass);
      root.add(tip, lip, cylinder(steel, 0.26, 0.21, 1.08, 1.26), capsule(white, 0.34, 1.12, 3.2));
      const screen = capsule(green, 0.16, 1.8, 2.45);
      screen.position.z = 0.21;
      const light = capsule(yellow, 0.05, 1.95, 2.3);
      light.position.z = 0.35;
      root.add(screen, light);
      model.frame = { center: 1.6, size: 3.4 };
      break;
    }
    case 'strip': {
      // Only seen as an icon: on the face, the stage draws the real one
      const sheet = (color: string, scale: number, y: number) => {
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(STRIP.length * UNIT, 1, 30, 4),
          new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }),
        );
        const p = mesh.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          p.setXYZ(i, x * scale, p.getY(i) * 2 * stripHalfWidth(x / UNIT) * UNIT * scale, -((x * scale) ** 2) * 0.45);
        }
        mesh.geometry.rotateX(-Math.PI / 2); // lies flat on the skin
        mesh.geometry.computeVertexNormals();
        mesh.position.y = y;
        root.add(mesh);
      };
      sheet('#17647f', 1, 0.2);
      sheet('#3fa3c4', 0.86, 0.212);
      // What it is for: the plugs it pulled out
      const plug = new THREE.MeshStandardMaterial({ color: '#f3dfa6', roughness: 0.5 });
      const tip = new THREE.MeshStandardMaterial({ color: '#4a2c1a', roughness: 0.6 });
      for (const [x, z] of [[-0.42, 0.02], [-0.25, -0.12], [-0.2, 0.13], [-0.04, 0], [0.12, -0.13], [0.17, 0.12], [0.33, -0.01], [0.47, 0.1]]) {
        const base = 0.2 - x * x * 0.45;
        const stem = cylinder(plug, 0.022, 0.03, base, base + 0.11);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), tip);
        head.position.y = base + 0.12;
        for (const part of [stem, head]) {
          part.position.x = x;
          part.position.z = z;
          root.add(part);
        }
      }
      model.frame = { center: 0.1, size: 1.6 };
      break;
    }
    case 'roller': {
      const stone = new THREE.MeshPhysicalMaterial({ color: '#a8dfe6', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.92 });
      const wheel = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.5, 12, 32).rotateZ(Math.PI / 2), stone);
      wheel.position.y = 0.21;
      root.add(wheel);
      for (const side of [-1, 1]) root.add(tube(steel, 0.03, [[side * 0.47, 0.21, 0], [side * 0.5, 0.45, 0], [side * 0.25, 0.75, 0], [0, 0.9, 0]]));
      root.add(capsule(white, 0.13, 0.85, 2.5));
      model.frame = { center: 1.2, size: 2.7 };
      break;
    }
    case 'cream': {
      const finger = createFinger();
      const dab = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), white);
      dab.scale.set(1.1, 0.5, 0.9);
      dab.position.y = 0.03;
      root.add(finger, dab);
      // Here "soil" is the cream still on the fingertip.
      model.soil = (left) => {
        dab.visible = left > 0.03;
        dab.scale.set(0.5 + left * 0.6, 0.2 + left * 0.35, 0.4 + left * 0.5);
      };
      model.frame = { center: 0.85, size: 2 };
      break;
    }
  }
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material !== glass) o.castShadow = true;
  });
  return model;
}

/** How a tool looks in the tray and the shop: the tool itself, unless what the hand holds would not explain it. */
export function createIcon(id: ToolId): ToolModel {
  if (id === 'gauze') {
    // White on a pale tray says nothing: coloured edges between the layers draw its outline
    const model = createTool(id);
    const sheets = model.root.children.filter((o) => o instanceof THREE.Mesh);
    ['#2f8f86', '#7cc4ba', '#f4faf8'].forEach((color, layer) => {
      const sheet = sheets[layer];
      sheet.material = (sheet.material as THREE.MeshStandardMaterial).clone();
      (sheet.material as THREE.MeshStandardMaterial).color.set(color);
      sheet.scale.set(1.14 - layer * 0.13, 1, 1.14 - layer * 0.13);
    });
    return model;
  }
  if (id !== 'cream') return createTool(id);
  // In use it is a dab on a fingertip; on its own, an open jar says it better
  const root = new THREE.Group();
  const jar = new THREE.Group();
  jar.add(
    cylinder(coral, 0.62, 0.56, 0, 0.62),
    cylinder(white, 0.625, 0.6, 0.2, 0.44),
    cylinder(darkSteel, 0.58, 0.58, 0.6, 0.7),
  );
  const swirl = [[0, 1.13], [0.05, 1.08], [0.1, 0.98], [0.22, 0.93], [0.25, 0.87], [0.4, 0.83], [0.43, 0.77], [0.54, 0.74], [0.55, 0.68]];
  jar.add(new THREE.Mesh(new THREE.LatheGeometry(swirl.reverse().map(([r, y]) => new THREE.Vector2(r, y)), 40), white));
  const lid = new THREE.Group();
  lid.add(cylinder(green, 0.6, 0.6, 0, 0.2));
  lid.position.set(0.42, 0.5, -0.5);
  lid.rotation.set(1.25, 0, -0.35);
  jar.add(lid);
  jar.rotation.set(0.32, 0, 0.3); // undoes the tilt every icon gets, and shows what is inside
  root.add(jar);
  return { root, frame: { center: 0.52, size: 2 } };
}
