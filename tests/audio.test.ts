import { describe, expect, it } from 'vitest';
import { comboVoices, dropPitch, extractionPitch, phaseHits } from '../src/audio';
import type { RareId } from '../src/types';

const A3 = 220;
/** Where the ear places a run: the mean pitch, weighted by how loud each voice is. */
const centre = (count: number) => {
  const voices = comboVoices(count);
  return voices.reduce((sum, v) => sum + Math.log2(v.pitch) * v.volume, 0) / voices.reduce((sum, v) => sum + v.volume, 0);
};

describe('notes of a run', () => {
  it('never get high nor louder, however long it is', () => {
    for (let count = 1; count <= 400; count++) {
      const voices = comboVoices(count);
      expect(Math.max(...voices.map((v) => v.pitch * A3))).toBeLessThan(400);
      expect(Math.min(...voices.map((v) => v.pitch * A3))).toBeGreaterThan(100);
      expect(voices.reduce((sum, v) => sum + v.volume, 0)).toBeCloseTo(1);
    }
  });

  it('climb at every step, and the way back is no leap', () => {
    for (let count = 1; count < 30; count++) {
      const steps = comboVoices(count).flatMap((a) => comboVoices(count + 1).map((b) => 12 * Math.log2(b.pitch / a.pitch)));
      expect(steps.some((s) => s >= 2 && s < 3.5)).toBe(true);
      expect(Math.abs(centre(count + 1) - centre(count))).toBeLessThan(0.5);
    }
  });
});

describe('special finds', () => {
  it('sound deep however large they are', () => {
    for (const r of [4, 8, 14, 30]) {
      expect(extractionPitch({ kind: 'blackhead', r })).toBeGreaterThanOrEqual(0.6);
      expect(extractionPitch({ kind: 'pimple', r: r * 2 })).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('leave the pitch of ordinary extractions as it was', () => {
    expect(extractionPitch({ kind: 'blackhead', r: 1.8 })).toBeCloseTo(1.6);
    expect(extractionPitch({ kind: 'blackhead', r: 4 })).toBeCloseTo(0.75);
    expect(extractionPitch({ kind: 'pimple', r: 5 })).toBeCloseTo(1.25);
    expect(extractionPitch({ kind: 'pimple', r: 9 })).toBeCloseTo(0.75);
  });

  it('and the biggest ones are always deeper than the rest, which can sound like anything', () => {
    for (const [kind, small, big] of [['blackhead', 3.2, 3.4], ['pimple', 7.5, 7.7]] as const) {
      expect(dropPitch({ kind, r: big }, 1)).toBeLessThan(dropPitch({ kind, r: small }, 0) * 0.9);
      expect(dropPitch({ kind, r: small }, 1) / dropPitch({ kind, r: small }, 0)).toBeGreaterThan(1.5);
    }
  });

  it.each<RareId>(['giant', 'endless', 'volcano', 'fossil', 'antenna'])('%s goes deeper and never higher with each phase', (id) => {
    const means = [1, 2, 3].map((step) => {
      const hits = phaseHits({ id, golden: false, size: 100 }, step, 3);
      expect(hits.every((h) => h.volume > 0 && h.volume <= 1 && h.pitch > 0.35 && h.pitch < 1.2)).toBe(true);
      return Math.min(...hits.map((h) => h.pitch));
    });
    expect(means[1]).toBeLessThan(means[0]);
    expect(means[2]).toBeLessThan(means[1]);
    expect(phaseHits({ id, golden: false, size: 100 }, 1, 1).length).toBeGreaterThan(0);
  });
});
