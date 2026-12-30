import { distanceToBrow, isSkin, type Character } from './character';
import { distance, inPolygon, lerp } from './geometry';
import { eyeOpening } from './head';
import { sculptToPlane } from './lid';
import { BOILS, SHROOMS, SPORES } from './growths';
import { isBelonging, SCULPT } from './hideout';
import { BROW, CHEEK, CHINS, MAW, type Fold } from './pouch';
import { generateRares } from './rares';
import { between, createRng, intBetween } from './rng';
import type { Item, Kind, Point } from './types';

/** Bump whenever the output for a given seed changes, so stale saves are discarded. */
export const GENERATOR_VERSION = 3;

/** What each hideout holds, in its space, with the radius in plane units: soft lumps, stones between them and lost things. */
type Contents = Partial<Record<Kind, number[][]>>;
const TUCKED: { fold: Fold | 'lid'; contents: Contents }[] = [
  { fold: CHEEK, contents: {
    sebum: [
      [-0.2, -0.07, 16], [-0.09, -0.12, 18], [0.03, -0.14, 19], [0.15, -0.12, 17], [0.24, -0.04, 14], [-0.12, 0, 15], [0.01, -0.03, 17],
      [0.13, 0.01, 16], [-0.22, 0.04, 13], [-0.05, 0.1, 15], [0.17, 0.11, 13],
    ],
    stone: [[-0.15, 0.1, 11], [0.07, 0.08, 12], [0.08, -0.07, 10.5], [0.21, 0.045, 11], [-0.04, 0.04, 10]],
  } },
  { fold: CHINS, contents: {
    sebum: [
      [-0.33, 0.01, 15], [-0.22, -0.09, 18], [-0.08, -0.13, 19], [0.09, -0.13, 18], [0.23, -0.09, 18], [0.34, 0, 15], [-0.2, 0.07, 16],
      [0.21, 0.07, 16], [-0.32, -0.06, 13], [0.33, -0.07, 13], [-0.09, 0.13, 14], [0.1, 0.13, 14],
    ],
    stone: [[-0.25, 0, 11], [0.26, 0, 12], [-0.14, -0.04, 11], [0.15, -0.03, 11], [0.01, 0.12, 10]],
    bell: [[0, 0, 34]],
  } },
  { fold: MAW, contents: {
    sebum: [[-0.17, 0.02, 10], [0.17, -0.02, 10], [-0.1, -0.1, 11], [0.09, -0.11, 11], [-0.09, 0.1, 10], [0.1, 0.1, 10], [0, -0.13, 9]],
    stone: [[0, 0.13, 8], [-0.16, -0.05, 8], [0.16, 0.06, 8]],
    duck: [[0, 0, 26]],
  } },
  { fold: BROW, contents: {
    sebum: [[-0.3, -0.02, 12], [-0.19, -0.05, 14], [-0.07, -0.06, 15], [0.06, -0.06, 15], [0.18, -0.05, 14], [0.3, -0.02, 12], [-0.12, 0.04, 12], [0.12, 0.04, 12]],
    stone: [[-0.25, 0.04, 9], [0, 0.02, 10], [0.24, 0.04, 9]],
  } },
  { fold: 'lid', contents: {
    sebum: [
      [0.2, 0.88, 15], [0.31, 0.84, 17], [0.43, 0.82, 18], [0.56, 0.82, 17], [0.68, 0.86, 15], [0.28, 0.93, 13], [0.77, 0.9, 13],
      [0.37, 0.91, 14], [0.62, 0.92, 15], [0.5, 0.9, 13],
    ],
    stone: [[0.22, 0.975, 10], [0.35, 0.965, 11], [0.48, 0.955, 10], [0.68, 0.93, 11]],
    comb: [[0.46, 1.06, 40]],
  } },
];
/** Where the monocle sits, on the plane, and the radius of its rim. */
const MONOCLE = { x: 411, y: 505, r: 64 };

const FACE_BOX = { x0: 185, x1: 815, y0: 280, y1: 1005 };

/** Special finds go last and leave the rest untouched, so visits from before they existed can do without them. */
export function generateItems(c: Character, seed: number, finds = true): Item[] {
  const rng = createRng(seed);
  const items: Item[] = [];

  const add = (kind: Kind, p: Point, r: number, angle = rng() * Math.PI * 2) =>
    items.push({ id: items.length, kind, x: p.x, y: p.y, r, angle, seed: rng(), hp: 1, prep: 0, open: false });

  const anywhere = (): Point => ({
    x: between(rng, FACE_BOX.x0, FACE_BOX.x1),
    y: between(rng, FACE_BOX.y0, FACE_BOX.y1),
  });

  const farFrom = (p: Point, gap: number, kinds: Kind[]) =>
    items.every((o) => !kinds.includes(o.kind) || distance(o, p) >= gap);

  /** Rejection sampling: tries random spots until `count` of them pass `ok`. */
  const scatter = (count: number, pick: () => Point, ok: (p: Point) => boolean, place: (p: Point) => void) => {
    for (let placed = 0, tries = 0; placed < count && tries < count * 200; tries++) {
      const p = pick();
      if (!ok(p)) continue;
      place(p);
      placed++;
    }
  };

  const amount = (kind: keyof Character['amounts']) => intBetween(rng, ...c.amounts[kind]);

  // --- Blemishes -----------------------------------------------------------
  const blemishes: Kind[] = ['pimple', 'ingrown', 'blackhead'];
  const inBeard = (p: Point) => p.y > c.beardLine(p.x);

  scatter(
    amount('pimple'),
    anywhere,
    (p) => farFrom(p, c.gaps.pimple, blemishes) && isSkin(c, p, 11),
    (p) => add('pimple', p, between(rng, 5, 9)),
  );
  scatter(
    amount('ingrown'),
    anywhere,
    (p) => (inBeard(p) || rng() < 0.12) && farFrom(p, c.gaps.ingrown, blemishes) && isSkin(c, p, 10),
    (p) => add('ingrown', p, between(rng, 5, 7)),
  );
  // Blackheads favour the T-zone: most rolls land on the nose, the rest anywhere.
  const noseEnd = c.nostrils[0].y;
  const [smallest, biggest] = c.blackheads.radius;
  scatter(
    amount('blackhead'),
    () => (rng() < c.blackheads.noseShare ? { x: between(rng, 400, 600), y: between(rng, noseEnd - 156, noseEnd + 24) } : anywhere()),
    (p) => farFrom(p, c.gaps.blackhead, ['blackhead']) && farFrom(p, 15, ['pimple', 'ingrown']) && isSkin(c, p, 4),
    // Mostly tiny, with the odd big one to look forward to
    (p) => add('blackhead', p, smallest + (biggest - smallest) * rng() ** 2),
  );

  // --- Hair ----------------------------------------------------------------
  scatter(
    amount('beard'),
    anywhere,
    (p) => inBeard(p) && farFrom(p, c.gaps.beard, ['beard']) && isSkin(c, p, 8),
    (p) => add('beard', p, between(rng, ...c.hairLength.beard), Math.PI / 2 - ((p.x - 500) / 300) * 0.5 + between(rng, -0.3, 0.3)),
  );
  const mustache = bounds(c.mustache);
  scatter(
    amount('mustache'),
    () => ({ x: between(rng, mustache.x0 - 5, mustache.x1 + 5), y: between(rng, mustache.y0 - 4, mustache.y1 + 4) }),
    (p) => inPolygon(p, c.mustache) && isSkin(c, p) && farFrom(p, 7, ['mustache']),
    (p) => add('mustache', p, between(rng, ...c.hairLength.mustache), Math.PI / 2 - ((p.x - 500) / 130) * 0.8 + between(rng, -0.2, 0.2)),
  );
  // Stray eyebrow hairs: a monobrow plus fuzz hugging each eyebrow.
  const brows = bounds(c.brows.flat());
  const innerGap = Math.abs(c.brows[0][0].x - 500) - 24;
  const innerY = c.brows[0][0].y;
  scatter(
    amount('brow'),
    () =>
      rng() < 0.45
        ? { x: between(rng, 500 - innerGap, 500 + innerGap), y: between(rng, innerY - 23, innerY + 17) }
        : { x: between(rng, brows.x0 - 12, brows.x1 + 12), y: between(rng, brows.y0 - 39, brows.y1 + 28) },
    (p) => isSkin(c, p) && distanceToBrow(c, p) < 60 && farFrom(p, 8, ['brow']),
    (p) => add('brow', p, between(rng, 13, 20), -Math.PI / 2 + ((p.x - 500) / 250) * 0.9 + between(rng, -0.4, 0.4)),
  );
  const noseHairs = amount('nose');
  for (let i = 0; i < noseHairs; i++) {
    const n = c.nostrils[i % c.nostrils.length];
    const p = { x: n.x + between(rng, -12, 12), y: n.y + between(rng, -2, 5) };
    add('nose', p, between(rng, ...c.hairLength.nose), Math.PI / 2 + between(rng, -0.45, 0.45));
  }
  const earHairs = amount('ear');
  for (let i = 0; i < earHairs; i++) {
    const side = i % c.ears.length;
    const ear = c.ears[side];
    const outwards = ear.x < 500 ? Math.PI : 0;
    const size = ear.ry / 92;
    const p = { x: ear.x + between(rng, -12, 12) * size, y: ear.y + between(rng, -26, 34) * size };
    add('ear', p, between(rng, ...c.hairLength.ear), outwards + between(rng, -0.7, 0.7));
  }

  for (const brow of c.brows) {
    const { count, half: [inner, outer], length } = c.browHair;
    for (let i = 0; i < count; i++) {
      const t = (i / count) * (brow.length - 1);
      const a = brow[Math.floor(t)];
      const b = brow[Math.floor(t) + 1];
      const half = lerp(inner, outer, i / count);
      const p = {
        x: lerp(a.x, b.x, t % 1),
        y: lerp(a.y, b.y, t % 1) + between(rng, -half, half),
      };
      const outwards = brow[0].x < 500 ? Math.PI : 0;
      const tilt = lerp(0.95, -0.35, i / count) * (outwards ? 1 : -1);
      add('browcore', p, between(rng, ...length), outwards + tilt + between(rng, -0.15, 0.15));
    }
  }

  // --- Dirt ----------------------------------------------------------------
  scatter(
    amount('dust'),
    anywhere,
    (p) => farFrom(p, c.gaps.dust, ['dust']) && isSkin(c, p, 14),
    (p) => add('dust', p, between(rng, 15, 25)),
  );
  // --- Eyes ----------------------------------------------------------------
  // Eyes of very different sizes each have their own reach
  const reachOf = (index: number) => (c.sculpture && !c.eyeReach ? (c.sculpture.eyes[index].r * SCULPT.scale * 0.95) / 55 : (c.eyeReach ?? 1));
  const crusts = amount('crust');
  for (let i = 0; i < crusts; i++) {
    const index = i % c.eyes.length;
    const eye = c.eyes[index];
    const inner = eye.x < 500 ? 1 : -1;
    const reach = reachOf(index);
    // They gather at the inner corner; the rest cling along the lashes of both lids.
    const corner = rng() < 0.3;
    const x = eye.x + (corner ? inner * reach * between(rng, 44, 54) : reach * between(rng, -46, 46));
    const { top, bottom } = eyeOpening(c, index, x)!;
    const y = corner ? between(rng, top, bottom + 4) : rng() < 0.5 ? top + between(rng, -2, 1) : bottom + between(rng, -1, 2);
    add('crust', { x, y }, corner ? between(rng, 3.5, 5.5) : between(rng, 1.8, 3.6));
  }
  const grimes = amount('grime');
  let side = 0;
  scatter(
    grimes,
    () => {
      const eye = c.eyes[side % c.eyes.length];
      const reach = reachOf(side % c.eyes.length);
      const a = rng() * Math.PI * 2;
      const d = between(rng, 0.45, 1);
      return { x: eye.x + Math.cos(a) * d * 60 * reach, y: eye.y + Math.sin(a) * d * 50 * reach };
    },
    (p) => {
      const gap = eyeOpening(c, side % c.eyes.length, p.x);
      return (!gap || p.y < gap.top - 5 || p.y > gap.bottom + 5) && distanceToBrow(c, p) > 24 && farFrom(p, 12, ['grime']);
    },
    (p) => {
      add('grime', p, between(rng, 4, 7));
      side++;
    },
  );

  // --- Dry skin, on a hex grid so it can cover the whole face ---------------
  const step = 64;
  const patches: Point[] = [];
  for (let row = 0, y = 312; y < 1000; row++, y += step * 0.87)
    for (let x = 180 + (row % 2) * (step / 2); x < 830; x += step) if (isSkin(c, { x, y }, 5)) patches.push({ x, y });
  const [fewest] = c.amounts.hydration;
  // Only rolls when there is something to choose: a face that is dry all over takes every patch
  const dry = fewest >= patches.length ? patches.length : amount('hydration');
  while (patches.length > dry) patches.splice(Math.floor(rng() * patches.length), 1);
  for (const p of patches) add('hydration', p, 38);

  // --- Hidden in a fold, always in the same places give or take ------------
  const tuck = (hideout: Fold | 'lid') => {
    const toPlane = hideout === 'lid' ? sculptToPlane : hideout.toPlane;
    for (const [kind, places] of Object.entries(TUCKED.find((t) => t.fold === hideout)!.contents) as [Kind, number[][]][])
      for (const [x, y, r] of places)
        if (isBelonging({ kind })) add(kind, toPlane({ x, y }), r);
        else add(kind, toPlane({ x: x + between(rng, -0.012, 0.012), y: y + between(rng, -0.008, 0.008) }), r * between(rng, 0.92, 1.12));
  };
  // Of several folds, the first is filled here and the rest at the very end: they came later
  const folds = c.sculpture?.hideout ? [c.sculpture.hideout].flat() : [];
  if (folds.length) {
    tuck(folds[0]);
    if (c.amounts.monocle[1]) add('monocle', MONOCLE, MONOCLE.r);
  }

  for (const p of SPORES.slice(0, c.amounts.spore[1])) add('spore', { x: p.x + between(rng, -2, 2), y: p.y + between(rng, -2, 2) }, between(rng, 6.8, 9.2));
  for (const { x, y, r } of SHROOMS.slice(0, c.amounts.shroom[1])) add('shroom', { x, y }, r * between(rng, 0.92, 1.1));

  for (const { x, y, r } of BOILS.slice(0, c.amounts.boil[1])) add('boil', { x, y }, r * between(rng, 0.94, 1.08));
  // Rolled after everything else, so that nothing that was there before moves
  // --- Leftovers of food, on the lips and caught in the corners -------------
  const { mouth } = c;
  scatter(
    amount('food'),
    () => {
      const a = rng() * Math.PI * 2;
      // The corners collect the most
      const corner = rng() < 0.35;
      const angle = corner ? (rng() < 0.5 ? 0 : Math.PI) + between(rng, -0.35, 0.35) : a;
      const k = corner ? between(rng, 0.85, 1.1) : between(rng, 0.6, 1.15);
      return { x: mouth.x + Math.cos(angle) * mouth.rx * k, y: mouth.y + Math.sin(angle) * mouth.ry * k };
    },
    (p) => inPolygon(p, c.face) && !c.offLimits?.(p) && farFrom(p, 14, ['food']),
    (p) => add('food', p, between(rng, 4.5, 8.5)),
  );

  // --- Hairs grown back into the creases between rolls of flesh -------------
  if (c.creases) {
    const { hairs, lines } = c.creases;
    let line = 0;
    scatter(
      intBetween(rng, ...hairs),
      () => {
        line = Math.floor(rng() * lines.length);
        const x = between(rng, FACE_BOX.x0, FACE_BOX.x1);
        return { x, y: lines[line](x) + between(rng, -3, 3) };
      },
      (p) => isSkin(c, p, 6) && farFrom(p, 30, ['ingrown']) && farFrom(p, 12, ['pimple', 'blackhead']),
      // Lying along the crease, as if it had curled back into it
      (p) => {
        const slope = Math.atan2(lines[line](p.x + 5) - lines[line](p.x - 5), 10);
        add('ingrown', p, between(rng, 5, 7), slope + (rng() < 0.5 ? 0 : Math.PI) + between(rng, -0.3, 0.3));
      },
    );
  }
  for (const fold of folds.slice(1)) tuck(fold);

  // Away from the leftovers of food, which came later, so as not to move the finds of visits saved before
  const others = items.filter((i) => i.kind !== 'food');
  return finds ? [...items, ...generateRares(c, seed, others).map((rare, k) => ({ ...rare, id: items.length + k }))] : items;
}

function bounds(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
