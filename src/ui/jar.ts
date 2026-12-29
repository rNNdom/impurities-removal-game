import type { JarView } from '../contracts';
import { createRng } from '../rng';
import type { GoalKind } from '../types';

/** What can be told apart inside the glass. Every hair ends up in the same tangle, wherever it grew. */
export type Layer = 'sebum' | 'stone' | 'shroom' | 'spore' | 'grime' | 'pimple' | 'blackhead' | 'crust' | 'ingrown' | 'hair' | 'dust';

const LAYER_OF: Partial<Record<GoalKind, Layer>> = {
  sebum: 'sebum', stone: 'stone', shroom: 'shroom', spore: 'spore', grime: 'grime', pimple: 'pimple', boil: 'pimple', blackhead: 'blackhead', crust: 'crust', ingrown: 'ingrown', dust: 'dust',
  beard: 'hair', mustache: 'hair', brow: 'hair', nose: 'hair', ear: 'hair',
};
/** From the bottom up: what is wet and heavy sinks, dust settles on top. Always the same, so layers never swap places. */
const SETTLED: Layer[] = ['stone', 'sebum', 'shroom', 'grime', 'pimple', 'blackhead', 'crust', 'ingrown', 'hair', 'spore', 'dust'];

export const LAYERS: Record<Layer, { name: string; color: string }> = {
  sebum: { name: 'Sebo', color: '#d7a72f' },
  stone: { name: 'Piedras de sebo', color: '#ece0ba' },
  shroom: { name: 'Hongos', color: '#a8623a' },
  spore: { name: 'Esporas', color: '#a884cf' },
  grime: { name: 'Mugre de ojos', color: '#666d47' },
  pimple: { name: 'Espinillas', color: '#efdf9f' },
  blackhead: { name: 'Puntos negros', color: '#7a5433' },
  crust: { name: 'Lagañas', color: '#cf962f' },
  ingrown: { name: 'Encarnados', color: '#d9a08c' },
  hair: { name: 'Pelos', color: '#33261f' },
  dust: { name: 'Polvo', color: '#b9ae9c' },
};

/** A layer thinner than this could not be recognised. */
const THINNEST = 0.07;

/** Adds up the contents by layer, in settling order. Shares add up to 1. */
export function layersOf(contents: JarView['contents']): { layer: Layer; share: number }[] {
  const shares = new Map<Layer, number>();
  for (const { kind, share } of contents) {
    const layer = LAYER_OF[kind];
    if (layer && share > 0) shares.set(layer, (shares.get(layer) ?? 0) + share);
  }
  const total = [...shares.values()].reduce((sum, s) => sum + s, 0);
  return SETTLED.filter((l) => shares.has(l)).map((layer) => ({ layer, share: shares.get(layer)! / total }));
}

// The drawing is 100 units wide and 126 tall
export const JAR_RATIO = 126 / 100;
const TOP = 36;
const BOTTOM = 113;
const CENTER = 50;
const HALF = 37;
/** Height of the ellipses: how much the jar is seen from above. */
const TILT = 4.6;

interface Site { x: number; y: number; a: number; b: number; c: number }
const packings = new Map<string, Site[]>();

/** Where every piece lies. It does not depend on what is inside, so nothing jumps while the jar fills up. */
function packing(seed: number, grain: number): Site[] {
  const key = `${seed}/${grain}`;
  let sites = packings.get(key);
  if (!sites) {
    const rng = createRng(seed * 7919 + 13);
    sites = [];
    for (let row = 0, y = BOTTOM + 6; y > TOP - 6; row++, y -= grain * 0.8)
      for (let x = CENTER - HALF - 2 + (row % 2) * grain * 0.5; x < CENTER + HALF + 2; x += grain)
        sites.push({ x: x + (rng() - 0.5) * grain * 0.9, y: y + (rng() - 0.5) * grain * 0.9, a: rng(), b: rng(), c: rng() });
    for (let i = sites.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [sites[i], sites[j]] = [sites[j], sites[i]];
    }
    if (packings.size > 80) packings.clear();
    packings.set(key, sites);
  }
  return sites;
}

const pick = <T>(list: T[], at: number): T => list[Math.floor(at * list.length) % list.length];
type Context = CanvasRenderingContext2D;

function dot(c: Context, x: number, y: number, rx: number, ry: number, fill: string, angle = 0): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  c.fill();
}

/** One piece of each layer, `g` units big. */
const PIECES: Record<Layer, (c: Context, site: Site, g: number) => void> = {
  // Waxy plugs with their dark cap
  blackhead(c, { x, y, a, b, c: v }, g) {
    const angle = a * Math.PI * 2;
    const long = g * (0.45 + b * 0.45);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    dot(c, x + 0.2, y + 0.35, long, g * 0.36, '#2a170c80', angle);
    dot(c, x, y, long, g * 0.33, pick(['#c9a86a', '#e2cc92', '#a67c45', '#8a6236', '#d6b97c'], v), angle);
    dot(c, x + dx * long * 0.75, y + dy * long * 0.75, g * 0.36, g * 0.32, pick(['#2c1a10', '#412615', '#1f120b'], b), angle);
    dot(c, x - dx * long * 0.2 - dy * 0.1, y - dy * long * 0.2 - g * 0.1, long * 0.4, g * 0.07, '#fff8dc99', angle);
  },
  // Thick, creamy and a bit too shiny
  pimple(c, { x, y, a, b, c: v }, g) {
    const r = g * (0.5 + b * 0.35);
    dot(c, x + 0.15, y + 0.4, r, r * 0.85, '#a9853d70');
    dot(c, x, y, r, r * 0.85, pick(['#f7edbd', '#f0dc93', '#e8cd78', '#faf4d6', '#e9d9a0'], v), a);
    if (a > 0.86) dot(c, x + r * 0.2, y + r * 0.1, r * 0.4, r * 0.25, '#c4574888', b * 3);
    dot(c, x - r * 0.3, y - r * 0.35, r * 0.3, r * 0.16, '#ffffffd0', -0.5);
  },
  // Amber crumbs with a lit facet
  crust(c, { x, y, a, b, c: v }, g) {
    const r = g * (0.45 + b * 0.4);
    const corner = (i: number, k: number) => {
      const angle = a * 6.3 + (i / 5) * Math.PI * 2;
      const reach = r * k * (0.75 + 0.35 * Math.sin(i * 2.4 + b * 9));
      return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach] as const;
    };
    c.beginPath();
    for (let i = 0; i < 5; i++) c.lineTo(...corner(i, 1));
    c.closePath();
    c.fillStyle = pick(['#e0a63a', '#c98a22', '#f0c666', '#a96c17', '#dba548'], v);
    c.fill();
    c.strokeStyle = '#6e430c90';
    c.lineWidth = g * 0.07;
    c.stroke();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(...corner(3, 0.9));
    c.lineTo(...corner(4, 0.9));
    c.fillStyle = '#fff0b8a0';
    c.fill();
  },
  // Fat, shiny lumps melting into each other
  sebum(c, { x, y, a, b, c: v }, g) {
    dot(c, x, y, g * (0.75 + b * 0.5), g * (0.55 + a * 0.25), pick(['#d7a72f', '#e6bd4d', '#c6942a', '#dfb03c'], v), (a - 0.5) * 0.8);
    dot(c, x - g * 0.2, y - g * 0.22, g * 0.3, g * 0.1, '#fff3c0c0', -0.4);
  },
  // Pale, dry and full of holes
  stone(c, { x, y, a, b, c: v }, g) {
    const r = g * (0.55 + b * 0.35);
    dot(c, x + 0.15, y + 0.3, r, r * 0.85, '#8a743c90');
    dot(c, x, y, r, r * 0.85, pick(['#efe4c0', '#e4d5a6', '#f6eed6'], v), a * 3);
    dot(c, x + r * 0.3, y - r * 0.1, r * 0.16, r * 0.13, '#a88f54');
    dot(c, x - r * 0.25, y + r * 0.25, r * 0.13, r * 0.1, '#a88f54');
  },
  // Little caps, with their stem
  shroom(c, { x, y, a, b, c: v }, g) {
    const r = g * (0.7 + b * 0.4);
    dot(c, x, y + r * 0.5, r * 0.24, r * 0.6, '#e9dcb8', (a - 0.5) * 1.4);
    dot(c, x, y, r, r * 0.55, pick(['#a8623a', '#8c4a2c', '#bb7a48'], v), (a - 0.5) * 1.4);
    dot(c, x - r * 0.3, y - r * 0.1, r * 0.2, r * 0.12, '#f0e2c0');
  },
  // Fine lilac powder
  spore(c, { x, y, a, b, c: v }, g) {
    const color = pick(['#a884cf', '#c7abe6', '#8d68b8'], v);
    for (let i = 0; i < 4; i++) dot(c, x + Math.cos(a * 6 + i * 1.7) * g * 0.5, y + Math.sin(a * 6 + i * 1.7) * g * 0.4, g * (0.16 + b * 0.12), g * (0.16 + b * 0.1), color);
  },
  // Greasy smears
  grime(c, { x, y, a, b, c: v }, g) {
    dot(c, x, y, g * (0.6 + b * 0.5), g * 0.38, pick(['#5c643d', '#747b50', '#4a5233', '#8b8a57', '#6a6440'], v), (a - 0.5) * 0.9);
    dot(c, x - g * 0.15, y - g * 0.15, g * 0.35, g * 0.07, '#e4e8b680', (a - 0.5) * 0.9);
  },
  // Little springs still wearing their root
  ingrown(c, { x, y, a, b, c: v }, g) {
    if (v < 0.5) dot(c, x, y, g * 0.6, g * 0.45, pick(['#e8b7a4', '#cc8f7a', '#f0cbbb'], b), a * 3);
    c.strokeStyle = pick(['#3a231a', '#5a3627', '#2a1912'], v);
    c.lineWidth = g * 0.13;
    c.beginPath();
    for (let i = 0; i <= 14; i++) {
      const angle = a * 6.3 + i * 0.62;
      const r = g * (0.12 + i * 0.045);
      c.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r * 0.8);
    }
    c.stroke();
    dot(c, x, y, g * 0.16, g * 0.16, '#fbeee2');
  },
  hair(c, { x, y, a, b, c: v }, g) {
    const angle = (a - 0.5) * 2.4;
    const long = g * (1.3 + b * 1.6);
    const dx = Math.cos(angle) * long;
    const dy = Math.sin(angle) * long * 0.6;
    const bend = (v - 0.5) * long * 1.7;
    c.strokeStyle = pick(['#120c09', '#4d382a', '#6f5440', '#2a1d16', '#a39788', '#85664b'], b * 0.37 + v * 0.63);
    c.lineWidth = g * (0.1 + a * 0.08);
    c.beginPath();
    c.moveTo(x - dx, y - dy);
    c.bezierCurveTo(x - dx * 0.3, y - dy - bend, x + dx * 0.3, y + dy + bend, x + dx, y + dy);
    c.stroke();
  },
  // Fluff
  dust(c, { x, y, a, b, c: v }, g) {
    dot(c, x, y, g * (0.6 + b * 0.5), g * (0.45 + a * 0.3), pick(['#cfc6b699', '#a99d8a99', '#ded7c999', '#968b7a88'], v), a * 3);
    c.strokeStyle = v > 0.5 ? '#f1ece2b0' : '#7d725f90';
    c.lineWidth = g * 0.07;
    c.beginPath();
    c.arc(x, y, g * (0.3 + b * 0.4), a * 6.3, a * 6.3 + 1.8);
    c.stroke();
  },
};

/** Outline of the glass, or of its inside when shrunk by `inset`. */
function glass(c: Context, inset: number): void {
  const l = 8 + inset;
  const r = 92 - inset;
  const b = 122 - inset * 1.6;
  c.beginPath();
  c.moveTo(22 + inset, 16);
  c.lineTo(22 + inset, 22);
  c.bezierCurveTo(22 + inset, 29, l, 28, l, 42);
  c.lineTo(l, b - 13);
  c.quadraticCurveTo(l, b - 2, l + 14, b - 1);
  c.quadraticCurveTo(CENTER, b + 2, r - 14, b - 1);
  c.quadraticCurveTo(r, b - 2, r, b - 13);
  c.lineTo(r, 42);
  c.bezierCurveTo(r, 28, 78 - inset, 29, 78 - inset, 22);
  c.lineTo(78 - inset, 16);
  c.closePath();
}

const across = (stops: [number, string][], c: Context, from = 8, to = 92) => {
  const gradient = c.createLinearGradient(from, 0, to, 0);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
};

/** Front edge of a level surface, as seen through the round wall. */
const sag = (x: number) => TILT * Math.sqrt(Math.max(0, 1 - ((x - CENTER) / (HALF + 1)) ** 2));

function drawContents(c: Context, jar: JarView, seed: number, grain: number): void {
  const layers = layersOf(jar.contents);
  if (!layers.length || jar.fill <= 0) return;
  const level = BOTTOM - (BOTTOM - TOP) * Math.min(1, Math.max(0.03, jar.fill));
  const weights = layers.map(({ share }) => Math.max(share, THINNEST));
  const sum = weights.reduce((s, w) => s + w, 0);
  const height = BOTTOM - 2 - level; // edges sag in front, so the lowest one ends where the glass does
  let rest = level + height;
  /** Upper edge of each layer. */
  const tops = weights.map((w) => (rest -= (w / sum) * height));
  const wave = (x: number, i: number) => Math.sin(x * 0.16 + seed + i * 2.1) * 1.1 + Math.sin(x * 0.37 + i * 4) * 0.6;
  const edge = (x: number, i: number) => tops[i] + sag(x) + (i === layers.length - 1 ? 0 : wave(x, i));

  c.save();
  glass(c, 4);
  c.clip();
  // Nothing goes above the far edge of the surface
  c.beginPath();
  c.ellipse(CENTER, level, HALF + 1, TILT, 0, Math.PI, 0);
  c.lineTo(92, level);
  c.lineTo(92, 126);
  c.lineTo(8, 126);
  c.lineTo(8, level);
  c.clip();
  const band = (i: number) => {
    c.beginPath();
    for (let x = 8; x <= 92; x += 2) c.lineTo(x, edge(x, i));
    c.lineTo(92, 126);
    c.lineTo(8, 126);
    c.closePath();
  };
  for (let i = layers.length - 1; i >= 0; i--) {
    band(i);
    c.fillStyle = LAYERS[layers[i].layer].color;
    c.fill();
    c.fillStyle = '#1d120830'; // the gaps between pieces are darker than the pieces
    c.fill();
  }

  c.save();
  band(layers.length - 1);
  c.clip();
  c.lineCap = 'round';
  for (const site of packing(seed, grain)) {
    if (site.y < edge(site.x, layers.length - 1)) continue;
    const i = layers.findIndex((_, k) => site.y >= edge(site.x, k));
    PIECES[layers[i].layer](c, site, grain);
  }
  c.restore();

  // The surface, lit from above
  const top = layers[layers.length - 1].layer;
  c.save();
  c.beginPath();
  c.ellipse(CENTER, level, HALF + 1, TILT, 0, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = LAYERS[top].color;
  c.fillRect(0, 0, 100, 126);
  for (const site of packing(seed, grain)) {
    // The far rows of the packing are seen flattened
    const y = level + ((site.y - (TOP + BOTTOM) / 2) / (BOTTOM - TOP)) * 2.4 * TILT;
    if (site.c * 97 % 1 < 0.42) PIECES[top](c, { ...site, y }, grain * 0.85);
  }
  c.fillStyle = '#ffffff30';
  c.fillRect(0, 0, 100, 126);
  c.restore();
  c.strokeStyle = '#ffffff55';
  c.lineWidth = 0.5;
  c.beginPath();
  c.ellipse(CENTER, level, HALF + 0.6, TILT, 0, 0, Math.PI);
  c.stroke();

  // Round: darker towards the sides and the bottom
  c.fillStyle = across([[0, '#1a0f0899'], [0.16, '#1a0f0838'], [0.36, '#1a0f0800'], [0.66, '#1a0f0808'], [0.88, '#1a0f0848'], [1, '#1a0f08a8']], c, 12, 88);
  c.fillRect(0, level - TILT, 100, 126);
  c.restore();
}

function drawLid(c: Context): void {
  c.fillStyle = across([[0, '#8fa0a0'], [0.14, '#f4f8f8'], [0.3, '#cfd9d9'], [0.62, '#e9efef'], [0.86, '#a9b8b8'], [1, '#7f9090']], c, 19, 81);
  c.beginPath();
  c.moveTo(19, 7);
  c.lineTo(19, 20);
  c.quadraticCurveTo(CENTER, 25, 81, 20);
  c.lineTo(81, 7);
  c.closePath();
  c.fill();
  c.strokeStyle = '#6f828255';
  c.lineWidth = 0.7;
  for (let i = 0; i < 25; i++) {
    const x = CENTER - 30 * Math.cos((Math.PI * (i + 0.5)) / 25);
    c.beginPath();
    c.moveTo(x, 11);
    c.lineTo(x, 20 + sag(x) * 0.5);
    c.stroke();
  }
  dot(c, CENTER, 7, 31, 4, '#a9b8b8');
  dot(c, CENTER, 6.5, 30, 3.5, '#eef3f3');
  dot(c, CENTER, 6.5, 22, 2.3, '#ee6c5b');
}

/**
 * Draws a jar on a canvas of ratio JAR_RATIO. The same jar and seed always give the same picture.
 * `grain` is the size of the pieces: raise it for small jars, or they turn into noise.
 */
export function drawJar(canvas: HTMLCanvasElement, jar: JarView, seed: number, grain: number): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / 100, canvas.width / 100);

  dot(c, CENTER, 121.5, 42, 3.6, '#16443a33');
  glass(c, 0);
  c.fillStyle = across([[0, '#dff1ee'], [0.12, '#f5fcfa'], [0.5, '#e6f4f0'], [0.88, '#f2fbf8'], [1, '#c5ded8']], c);
  c.fill();
  // Back of the mouth
  dot(c, CENTER, 16, 28, 4, '#c9dfd9');
  dot(c, CENTER, 16.8, 25.5, 3, '#e9f5f2');

  drawContents(c, jar, seed, grain);

  // Thick bottom, bending the light
  c.save();
  glass(c, 0);
  c.clip();
  c.strokeStyle = '#ffffffb0';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(13, 113);
  c.quadraticCurveTo(CENTER, 124, 87, 113);
  c.stroke();
  // Reflections: a window on the left, the edge of the wall on the right
  c.fillStyle = '#ffffff5c';
  c.beginPath();
  c.moveTo(17, 43);
  c.quadraticCurveTo(18, 36, 25, 34);
  c.lineTo(28, 34);
  c.quadraticCurveTo(24, 38, 24, 45);
  c.lineTo(24, 100);
  c.quadraticCurveTo(24, 105, 17, 102);
  c.closePath();
  c.fill();
  c.fillStyle = '#ffffff40';
  c.fillRect(26.5, 44, 1.8, 50);
  c.fillStyle = '#ffffff38';
  c.fillRect(82, 46, 2.4, 58);
  c.restore();

  glass(c, 0.6);
  c.strokeStyle = '#5f8f84';
  c.lineWidth = 1.3;
  c.stroke();
  glass(c, 2.4);
  c.strokeStyle = '#ffffff90';
  c.lineWidth = 1;
  c.stroke();

  if (jar.fill >= 1) drawLid(c);
  else {
    // Rolled rim, front half over the contents
    c.lineWidth = 2.6;
    c.strokeStyle = '#7fa89e';
    c.beginPath();
    c.ellipse(CENTER, 15.5, 28.5, 4.2, 0, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 1.5;
    c.strokeStyle = '#f7fffd';
    c.stroke();
  }
}
