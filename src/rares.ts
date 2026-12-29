import { distanceToBrow, isSkin, type Character } from './character';
import { distance, lerp } from './geometry';
import { SCULPT } from './hideout';
import { between, createRng, type Rng } from './rng';
import type { GoalKind, Item, Kind, Point, Rare, RareId, ToolId } from './types';

type Range = [number, number];

/** How a tool gets a find out. */
export interface RareTechnique {
  /** Seconds of correct work for the whole thing, pauses aside. */
  seconds: number;
  /** Force band of each phase, repeated if there are fewer bands than phases. Paint tools have none. */
  bands: Range[];
}

export interface RareInfo {
  id: RareId;
  name: string;
  /** Shown in the album once found. */
  story: string;
  /** Shown before: where it may turn up. */
  hint: string;
  /** Kinds it can be a relative of. */
  kinds: GoalKind[];
  /** Smallest and largest, in tenths of a millimetre. */
  sizes: Range;
  /** It comes out in this many equal parts. */
  phases: number;
  /** Seconds during which it does not budge between one phase and the next. */
  pause: number;
  /** Whether the player has to let go between one phase and the next. */
  letGo: boolean;
  techniques: Partial<Record<ToolId, RareTechnique>>;
}

export const RARES: RareInfo[] = [
  {
    id: 'giant', name: 'El Titán', kinds: ['blackhead'], sizes: [84, 236], phases: 4, pause: 0.5, letGo: false,
    story: 'Llevaba tanto tiempo ahí que ya recibía correspondencia. Salió por tramos, como los trenes largos.',
    hint: 'Un punto negro que mira a los demás por encima del hombro.',
    techniques: {
      fingers: { seconds: 4.8, bands: [[0.46, 0.72]] },
      extractor: { seconds: 6, bands: [[0.34, 0.7]] },
      // Suction only climbs, so nothing is ever too much: the price is the wait
      vacuum: { seconds: 7, bands: [[0.45, 1.15]] },
    },
  },
  {
    id: 'endless', name: 'La Interminable', kinds: ['ingrown'], sizes: [420, 1380], phases: 6, pause: 0, letGo: false,
    story: 'Tiras y sale. Sigues tirando y sigue saliendo. Se rumorea que el otro extremo está en otra ciudad.',
    hint: 'Un pelo encarnado con mucho que contar y ninguna prisa.',
    techniques: { tweezers: { seconds: 6.6, bands: [[0.32, 0.72]] } },
  },
  {
    id: 'volcano', name: 'El Volcán', kinds: ['pimple'], sizes: [62, 148], phases: 3, pause: 0, letGo: true,
    story: 'Tres erupciones y ningún herido. Los vecinos ya pueden volver a sus casas.',
    hint: 'Una espinilla que no se conforma con un solo apretón.',
    techniques: { fingers: { seconds: 4.8, bands: [[0.52, 0.76], [0.32, 0.56], [0.74, 0.98]] } },
  },
  {
    id: 'fossil', name: 'El Fósil', kinds: ['crust'], sizes: [38, 97], phases: 4, pause: 0, letGo: false,
    story: 'Los expertos la sitúan entre el Jurásico y el martes pasado. Un museo ya preguntó por ella.',
    hint: 'Una lagaña de otra era, dura como una piedra. Hará falta paciencia y gasa.',
    techniques: { gauze: { seconds: 5.6, bands: [] } },
  },
  {
    id: 'antenna', name: 'La Antena', kinds: ['brow', 'nose', 'ear'], sizes: [510, 1490], phases: 5, pause: 0, letGo: false,
    story: 'Un solo pelo, larguísimo. En días despejados captaba tres emisoras y el partido del domingo.',
    hint: 'Un pelo suelto con vocación de torre. Mira entre las cejas, la nariz y las orejas.',
    techniques: {
      tweezers: { seconds: 5.8, bands: [[0.32, 0.76]] },
      trimmer: { seconds: 7, bands: [] },
    },
  },
];

export const rareById = (id: RareId): RareInfo => RARES.find((r) => r.id === id)!;

/** "14,2 mm" */
export const formatSize = (tenths: number): string => `${(tenths / 10).toFixed(1).replace('.', ',')} mm`;

// --- Phases ----------------------------------------------------------------
export interface RarePhase {
  /** The one going on, from 0. */
  index: number;
  count: number;
  /** How far into it, 0 to 1. */
  progress: number;
}

/** What is left, 1 to 0, once this phase is over. */
export const phaseEnd = (index: number, count: number): number => 1 - (index + 1) / count;

/** Where a find is, worked out from what is left of it: it survives saving. Null for ordinary impurities. */
export function phaseOf(item: Item): RarePhase | null {
  if (!item.rare) return null;
  const { phases: count } = rareById(item.rare.id);
  if (item.hp <= 0) return { index: count - 1, count, progress: 1 };
  // A hair of tolerance, so that what stopped right at the end of a phase starts the next one
  const done = (1 - item.hp) * count + 1e-6;
  const index = Math.min(count - 1, Math.floor(done));
  return { index, count, progress: Math.max(0, done - index - 1e-6) };
}

// --- Rolling and hiding them -------------------------------------------------
const SECOND_CHANCE = 0.35;
const GOLDEN_CHANCE = 1 / 12;
/** Clients who always bring the same number. */
const FIXED_AMOUNT: Record<string, number> = { 'don-popi': 3, triz: 3 };

/** Visual radius of the smallest and the largest. Any smaller and there would be no telling them apart from the rest. */
const RADIUS: Partial<Record<Kind, Range>> = { blackhead: [6.5, 9.5], ingrown: [9, 11], pimple: [12, 16], crust: [7, 9.5] };
/** How far the swollen skin around a find reaches as drawn, in times its radius. */
const SWELLING: Record<RareId, number> = { giant: 1.4, endless: 1.35, volcano: 1.5, fossil: 1.15, antenna: 0 };
/** Length of an ordinary eyebrow hair at its longest. */
const BROW_LENGTH = 20;
/** Shortest antenna: enough to stand out, and for the tweezers to have something to pull. */
const ANTENNA_LENGTH = 62;
/** The same for the hairs, in times the longest ordinary one that client has. */
const HAIR_STRETCH: Range = [1.9, 2.7];
const longestHair = (c: Character, kind: GoalKind) => (kind === 'nose' || kind === 'ear' ? c.hairLength[kind][1] : BROW_LENGTH);

/** What takes up room on the skin. Of a hair, only the root does. */
const ROOT = 1.5;
export const footprint = ({ kind, r, rare }: Pick<Item, 'kind' | 'r' | 'rare'>): number =>
  kind in RADIUS || kind === 'dust' || kind === 'grime' ? r * (rare ? SWELLING[rare.id] : 1) : ROOT;

/** Spots tried before settling for the one with the most room. */
const TRIES = 30_000;

/**
 * The special finds of a face, to go after its ordinary items. They have dice of their own, so
 * neither how many there are nor where they hide changes anything else.
 */
export function generateRares(c: Character, seed: number, others: readonly Item[]): Item[] {
  const rng = createRng((seed ^ 0x9e3779b9) >>> 0);
  const possible = RARES.filter((r) => r.kinds.some((kind) => c.amounts[kind][1] > 0));
  if (!possible.length) return [];
  const second = rng() < SECOND_CHANCE;
  const amount = FIXED_AMOUNT[c.id] ?? (second ? 2 : 1);

  const found: Item[] = [];
  let bag: RareInfo[] = [];
  while (found.length < amount) {
    if (!bag.length) bag = [...possible];
    const [info] = bag.splice(Math.floor(rng() * bag.length), 1);
    const kinds = info.kinds.filter((kind) => c.amounts[kind][1] > 0);
    const kind = kinds[Math.floor(rng() * kinds.length)];
    // Records are there to be broken: really big ones are uncommon
    const bigness = rng() ** 1.7;
    const rare: Rare = { id: info.id, golden: rng() < GOLDEN_CHANCE, size: Math.round(lerp(...info.sizes, bigness)) };
    const r = RADIUS[kind] ? lerp(...RADIUS[kind], bigness) : Math.max(ANTENNA_LENGTH, lerp(...HAIR_STRETCH, bigness) * longestHair(c, kind));
    const { x, y } = hide(c, rng, kind, footprint({ kind, r, rare }), [...others, ...found]);
    found.push({
      id: others.length + found.length, kind, x, y, r, rare,
      angle: angleOf(c, rng, kind, { x, y }),
      // The upper half is what makes a blackhead a deep one
      seed: 0.5 + rng() / 2,
      hp: 1, prep: 0, open: false,
    });
  }
  return found;
}

/** Somewhere clear of everything else or, when there is no such place, wherever there is the most room. */
function hide(c: Character, rng: Rng, kind: GoalKind, size: number, items: Item[]): Point {
  // Dry skin covers whole faces, and eyebrows are not for cleaning
  const inTheWay = items.filter((i) => i.kind !== 'hydration' && i.kind !== 'browcore');
  let best: Point | null = null;
  let most = -Infinity;
  for (let tries = 0; tries < TRIES || (!best && tries < TRIES * 5); tries++) {
    const p = spot(c, rng, kind, size);
    if (!p) continue;
    let room = Infinity;
    for (const i of inTheWay) {
      room = Math.min(room, distance(i, p) - footprint(i) - size);
      if (room <= most) break; // no better than what there is
    }
    if (room > most) [best, most] = [p, room];
    if (room >= 1) break;
  }
  return best!;
}

/** A random place where this kind may be, or null when the dice picked a bad one. */
function spot(c: Character, rng: Rng, kind: GoalKind, size: number): Point | null {
  switch (kind) {
    case 'nose': {
      const n = c.nostrils[Math.floor(rng() * c.nostrils.length)];
      return { x: n.x + between(rng, -12, 12), y: n.y + between(rng, -2, 5) };
    }
    case 'ear': {
      const ear = c.ears[Math.floor(rng() * c.ears.length)];
      const scale = ear.ry / 92;
      return { x: ear.x + between(rng, -12, 12) * scale, y: ear.y + between(rng, -26, 34) * scale };
    }
    case 'crust': {
      // Right beside either corner of the eye, on the skin: anything this big would float over the eyeball
      const index = Math.floor(rng() * c.eyes.length);
      const eye = c.eyes[index];
      const ball = c.sculpture ? c.sculpture.eyes[index].r * SCULPT.scale : c.eyelids.ball;
      const a = between(rng, -0.25, 0.25);
      const d = ball + size + between(rng, 0, 2);
      const p = { x: eye.x + (rng() < 0.5 ? 1 : -1) * Math.cos(a) * d, y: eye.y + Math.sin(a) * d };
      // Some have another eye right there
      const blocked = c.sculpture?.eyes.some((e, i) => i !== index && distance(c.eyes[i], p) < e.r * SCULPT.scale + size);
      // Closer to the eye than anything else gets, which is what the distance is for
      return !blocked && isSkin({ ...c, eyes: [] }, p, size) ? p : null;
    }
    case 'brow': {
      const all = c.brows.flat();
      const xs = all.map((p) => p.x);
      const ys = all.map((p) => p.y);
      const p = { x: between(rng, Math.min(...xs), Math.max(...xs)), y: between(rng, Math.min(...ys) - 39, Math.max(...ys) + 28) };
      return isSkin(c, p, 3) && distanceToBrow(c, p) < 60 ? p : null;
    }
    default: {
      const p = { x: between(rng, 200, 800), y: between(rng, 290, 990) };
      if (kind === 'ingrown' && p.y <= c.beardLine(p.x)) return null;
      return isSkin(c, p, size) ? p : null;
    }
  }
}

function angleOf(c: Character, rng: Rng, kind: GoalKind, p: Point): number {
  switch (kind) {
    case 'brow': return -Math.PI / 2 + ((p.x - 500) / 250) * 0.9 + between(rng, -0.3, 0.3);
    case 'nose': return Math.PI / 2 + between(rng, -0.35, 0.35);
    case 'ear': return (p.x < c.mouth.x ? Math.PI : 0) + between(rng, -0.5, 0.5);
    default: return rng() * Math.PI * 2;
  }
}
