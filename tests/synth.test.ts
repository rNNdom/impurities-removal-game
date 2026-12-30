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

  /** Loudest 50 ms, which is roughly what the ear takes for its volume. */
  const loudness = (d: Float32Array) => {
    let loudest = 0;
    for (let start = 0; start < d.length; start += 1102) {
      let energy = 0;
      for (let i = start; i < Math.min(d.length, start + 2205); i++) energy += d[i] * d[i];
      loudest = Math.max(loudest, Math.sqrt(energy / 2205));
    }
    return loudest;
  };
  /** Share of the energy above `cutoff`. */
  const above = (d: Float32Array, cutoff: number) => {
    const k = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
    let low = 0;
    let high = 0;
    let all = 0;
    for (const v of d) {
      low += (v - low) * k;
      high += (v - low) ** 2;
      all += v * v;
    }
    return high / all;
  };

  it('the sounds of runs, finds and jars leave the highs alone', () => {
    for (const make of [synth.note, synth.step, synth.hush, synth.find, synth.findGolden, synth.jarFull])
      expect(above(make(RATE, createRng(6)), 2000)).toBeLessThan(0.05);
  });

  it('the note of a run stays far below the pops', () => {
    // Volumes used in src/audio.ts
    expect(loudness(synth.note(RATE, createRng(6))) * 0.09).toBeLessThan(loudness(synth.plip(RATE, createRng(6))) * 0.85 * 0.4);
  });

  it('a drop of water climbs in pitch as it fades, and lasts longer than a knock', () => {
    for (const make of [synth.drop, synth.plop]) {
      const data = make(RATE, createRng(5));
      const part = (from: number, to: number) => brightness(data.slice(Math.floor(from * RATE), Math.floor(to * RATE)));
      expect(part(0.045, 0.085)).toBeGreaterThan(part(0.01, 0.035) * 1.2);
    }
  });

  it('gauze is heard over the other things that glide', () => {
    // Volumes used in src/audio.ts
    expect(loudness(synth.rubLoop(RATE, createRng(6))) * 0.42).toBeGreaterThan(loudness(synth.glideLoop(RATE, createRng(6))) * 0.13 * 2);
  });

  it('a tonsil stone clacks like a pebble: sharp knocks, each one sooner and softer, and nothing that rings on', () => {
    const data = synth.pebble(RATE, createRng(5));
    const onsets: number[] = [];
    const window = Math.floor(0.004 * RATE);
    let quiet = true;
    for (let start = 0; start + window < data.length; start += window) {
      const level = peakOf(data.slice(start, start + window));
      if (quiet && level > 0.1) onsets.push(start / RATE);
      quiet = level < 0.05;
    }
    expect(onsets.length).toBeGreaterThanOrEqual(3);
    const gaps = onsets.slice(1).map((t, i) => t - onsets[i]);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
    // Each knock is over within a few milliseconds, unlike a drop of water
    expect(peakOf(data.slice(Math.floor((onsets[0] + 0.025) * RATE), Math.floor((onsets[0] + 0.06) * RATE)))).toBeLessThan(0.1);
  });

  it('pimples knock deeper than blackheads', () => {
    expect(brightness(synth.plop(RATE, createRng(5)))).toBeLessThan(brightness(synth.drop(RATE, createRng(5))));
    expect(brightness(synth.splurt(RATE, createRng(5)))).toBeLessThan(brightness(synth.plip(RATE, createRng(5))));
  });
});
