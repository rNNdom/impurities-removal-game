import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/character';
import { generateItems } from '../src/generate';
import stage1 from './fixtures/stage-1.json';
import stage4 from './fixtures/stage-4.json';
import { fingerprint } from './helpers';

const FACES: Record<string, Record<string, string>> = { ...stage1.faces, ...stage4.faces };

/**
 * Saves store only the seed plus one hp per item, so the same seed must keep giving the very same
 * face. Recorded with GENERATOR_VERSION 3: the first five before there were special finds,
 * and those from far away when they first came.
 */
describe.each(CHARACTERS)('$id', (c) => {
  it.each(Object.entries(FACES[c.id]))('rolls the same face as ever for seed %s', (seed, expected) => {
    const print = (items: unknown[]) => `${items.length}:${fingerprint(JSON.stringify(items))}`;
    const before = generateItems(c, Number(seed), false);
    expect(print(before)).toBe(expected);
    const now = generateItems(c, Number(seed));
    expect(print(now.slice(0, before.length))).toBe(expected);
    const finds = now.slice(before.length);
    expect(finds.length).toBeGreaterThan(0);
    expect(finds.every((i) => i.rare)).toBe(true);
    expect(now.map((i) => i.id)).toEqual(now.map((_, i) => i));
  });
});
