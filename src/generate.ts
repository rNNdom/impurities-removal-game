import { distanceToBrow, isSkin, type Character } from './character';
import { distance, inPolygon, lerp } from './geometry';
import { eyeOpening } from './head';
import { between, createRng, intBetween } from './rng';
import type { Item, Kind, Point } from './types';

/** Bump whenever the output for a given seed changes, so stale saves are discarded. */
export const GENERATOR_VERSION = 3;

const FACE_BOX = { x0: 185, x1: 815, y0: 280, y1: 1005 };

export function generateItems(c: Character, seed: number): Item[] {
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
    (p) => farFrom(p, 34, blemishes) && isSkin(c, p, 11),
    (p) => add('pimple', p, between(rng, 5, 9)),
  );
  scatter(
    amount('ingrown'),
    anywhere,
    (p) => (inBeard(p) || rng() < 0.12) && farFrom(p, 28, blemishes) && isSkin(c, p, 10),
    (p) => add('ingrown', p, between(rng, 5, 7)),
  );
  // Blackheads favour the T-zone: most rolls land on the nose, the rest anywhere.
  scatter(
    amount('blackhead'),
    () => (rng() < 0.42 ? { x: between(rng, 400, 600), y: between(rng, 560, 740) } : anywhere()),
    (p) => farFrom(p, 8, ['blackhead']) && farFrom(p, 15, ['pimple', 'ingrown']) && isSkin(c, p, 4),
    // Mostly tiny, with the odd big one to look forward to
    (p) => add('blackhead', p, 1.8 + 2.2 * rng() ** 2),
  );

  // --- Hair ----------------------------------------------------------------
  scatter(
    amount('beard'),
    anywhere,
    (p) => inBeard(p) && farFrom(p, 12.5, ['beard']) && isSkin(c, p, 8),
    (p) => add('beard', p, between(rng, 22, 32), Math.PI / 2 - ((p.x - 500) / 300) * 0.5 + between(rng, -0.3, 0.3)),
  );
  scatter(
    amount('mustache'),
    () => ({ x: between(rng, 365, 635), y: between(rng, 744, 830) }),
    (p) => inPolygon(p, c.mustache) && isSkin(c, p) && farFrom(p, 7, ['mustache']),
    (p) => add('mustache', p, between(rng, 20, 30), Math.PI / 2 - ((p.x - 500) / 130) * 0.8 + between(rng, -0.2, 0.2)),
  );
  // Stray eyebrow hairs: a monobrow plus fuzz hugging each eyebrow.
  scatter(
    amount('brow'),
    () =>
      rng() < 0.45
        ? { x: between(rng, 462, 538), y: between(rng, 405, 445) }
        : { x: between(rng, 250, 750), y: between(rng, 355, 460) },
    (p) => isSkin(c, p) && distanceToBrow(c, p) < 60 && farFrom(p, 8, ['brow']),
    (p) => add('brow', p, between(rng, 13, 20), -Math.PI / 2 + ((p.x - 500) / 250) * 0.9 + between(rng, -0.4, 0.4)),
  );
  const noseHairs = amount('nose');
  for (let i = 0; i < noseHairs; i++) {
    const n = c.nostrils[i % c.nostrils.length];
    const p = { x: n.x + between(rng, -12, 12), y: n.y + between(rng, -2, 5) };
    add('nose', p, between(rng, 18, 30), Math.PI / 2 + between(rng, -0.45, 0.45));
  }
  const earHairs = amount('ear');
  for (let i = 0; i < earHairs; i++) {
    const side = i % c.ears.length;
    const ear = c.ears[side];
    const outwards = ear.x < 500 ? Math.PI : 0;
    const p = { x: ear.x + between(rng, -12, 12), y: ear.y + between(rng, -26, 34) };
    add('ear', p, between(rng, 24, 40), outwards + between(rng, -0.7, 0.7));
  }

  for (const brow of c.brows) {
    for (let i = 0; i < 46; i++) {
      const t = (i / 46) * (brow.length - 1);
      const a = brow[Math.floor(t)];
      const b = brow[Math.floor(t) + 1];
      const half = lerp(13, 4, i / 46);
      const p = {
        x: lerp(a.x, b.x, t % 1),
        y: lerp(a.y, b.y, t % 1) + between(rng, -half, half),
      };
      const outwards = brow[0].x < 500 ? Math.PI : 0;
      const tilt = lerp(0.95, -0.35, i / 46) * (outwards ? 1 : -1);
      add('browcore', p, between(rng, 20, 28), outwards + tilt + between(rng, -0.15, 0.15));
    }
  }

  // --- Dirt ----------------------------------------------------------------
  scatter(
    amount('dust'),
    anywhere,
    (p) => farFrom(p, 44, ['dust']) && isSkin(c, p, 14),
    (p) => add('dust', p, between(rng, 15, 25)),
  );
  // --- Eyes ----------------------------------------------------------------
  const crusts = amount('crust');
  for (let i = 0; i < crusts; i++) {
    const index = i % c.eyes.length;
    const eye = c.eyes[index];
    const inner = eye.x < 500 ? 1 : -1;
    // They gather at the inner corner; the rest cling along the lashes of both lids.
    const corner = rng() < 0.3;
    const x = eye.x + (corner ? inner * between(rng, 44, 54) : between(rng, -46, 46));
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
      const a = rng() * Math.PI * 2;
      const d = between(rng, 0.45, 1);
      return { x: eye.x + Math.cos(a) * d * 60, y: eye.y + Math.sin(a) * d * 50 };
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

  // --- Dry skin, on a hex grid so hydration covers the whole face -----------
  const step = 64;
  for (let row = 0, y = 312; y < 1000; row++, y += step * 0.87)
    for (let x = 180 + (row % 2) * (step / 2); x < 830; x += step)
      if (isSkin(c, { x, y }, 5)) add('hydration', { x, y }, 38);

  return items;
}
