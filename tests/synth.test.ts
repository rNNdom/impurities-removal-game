import { describe, expect, it } from 'vitest';
import { createRng } from '../src/rng';
import * as synth from '../src/synth';

const RATE = 44100;
const sounds = Object.entries(synth);
const peakOf = (d: Float32Array) => d.reduce((max, v) => Math.max(max, Math.abs(v)), 0);

/** Zero crossings per second / 2: a rough idea of how bright a sound is. */
function brightness(d: Float32Array): number {
  let crossings = 0;
  let energy = 0;
  let weighted = 0;
  for (let block = 0; block + 512 <= d.length; block += 512) {
    crossings = 0;
    let e = 0;
    for (let i = block + 1; i < block + 512; i++) {
      if (d[i] > 0 !== d[i - 1] > 0) crossings++;
      e += d[i] * d[i];
    }
    energy += e;
    weighted += e * crossings;
  }
  return ((weighted / energy) * RATE) / 512 / 2;
}

describe('synth', () => {
  it.each(sounds)('%s is audible, never clips and has no broken samples', (_, make) => {
    for (let seed = 1; seed <= 5; seed++) {
      const data = make(RATE, createRng(seed));
      expect(data.every(Number.isFinite)).toBe(true);
      expect(peakOf(data)).toBeGreaterThan(0.5);
      expect(peakOf(data)).toBeLessThanOrEqual(1);
    }
  });

  it.each(sounds.filter(([name]) => name.endsWith('Loop')))('%s loops without a click', (_, make) => {
    const data = make(RATE, createRng(3));
    let largest = 0;
    for (let i = 1; i < data.length; i++) largest = Math.max(largest, Math.abs(data[i] - data[i - 1]));
    expect(Math.abs(data[0] - data[data.length - 1])).toBeLessThanOrEqual(largest);
  });

  it.each(sounds.filter(([name]) => !name.endsWith('Loop')))(
    '%s ends in silence', (_, make) => {
      const data = make(RATE, createRng(4));
      expect(peakOf(data.slice(-Math.floor(RATE * 0.002)))).toBeLessThan(0.05);
    });

  // The tray bubble is the one sound meant to be high
  it.each(sounds.filter(([name]) => name !== 'bubble'))('%s stays dull, without hiss or whistle', (_, make) => {
    expect(brightness(make(RATE, createRng(5)))).toBeLessThan(900);
  });

  it('pimples knock deeper than blackheads', () => {
    expect(brightness(synth.splurt(RATE, createRng(5)))).toBeLessThan(brightness(synth.plip(RATE, createRng(5))));
  });
});
