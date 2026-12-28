import { expect, it } from 'vitest';
import { DON_POPI } from '../src/character';
import { generateItems } from '../src/generate';

/** FNV-1a: enough to notice any change without pulling in a crypto library. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}

/**
 * Saves store only the seed plus one hp per item, so the same seed must keep giving Don Popi the
 * very same face. Recorded with GENERATOR_VERSION 3, before the other characters existed.
 */
it.each([
  [1, '1071:bbc2a133'],
  [2, '1069:52b128e9'],
  [3, '1086:2dceaa18'],
  [7, '1069:8b45d04d'],
  [42, '1099:14b94f5d'],
  [1234, '1075:bb3e2636'],
  [987654321, '1097:6f2d384a'],
  [4294967295, '1093:c8c92d6c'],
])('rolls the same face as ever for seed %i', (seed, expected) => {
  const items = generateItems(DON_POPI, seed);
  expect(`${items.length}:${fingerprint(JSON.stringify(items))}`).toBe(expected);
});
