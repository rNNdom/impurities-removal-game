import { between, type Rng } from './rng';

/**
 * Pops and creamy sounds rendered sample by sample, from short tones whose pitch climbs as they
 * die out and dull, low-passed noise. Anything brighter reads as paper or static.
 */
const TAU = Math.PI * 2;

interface Bubble {
  /** Seconds. */
  at: number;
  frequency: number;
  /** How much the pitch climbs over the decay, e.g. 0.5 = half as high again. */
  climb: number;
  decay: number;
  volume: number;
}

/** Mixes a bubble in. Past the end it wraps around, which keeps loops seamless. */
function addBubble(out: Float32Array, rate: number, b: Bubble): void {
  const start = Math.floor(b.at * rate);
  const length = Math.floor(b.decay * 6 * rate);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    phase += (TAU * b.frequency * (1 + b.climb * Math.min(2, t / b.decay))) / rate;
    const envelope = (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / b.decay) * (1 - i / length);
    out[(start + i) % out.length] += Math.sin(phase) * envelope * b.volume;
  }
}

/** Noise without its sharp top end. Runs one extra lap first so the ends of a loop meet. */
function dullNoise(length: number, rate: number, cutoff: number, rng: Rng): Float32Array {
  const source = Float32Array.from({ length }, () => rng() * 2 - 1);
  const out = new Float32Array(length);
  const k = 1 - Math.exp((-TAU * cutoff) / rate);
  let a = 0;
  let b = 0;
  for (let i = 0; i < length * 2; i++) {
    a += (source[i % length] - a) * k;
    b += (a - b) * k;
    out[i % length] = b;
  }
  return normalise(out, 1);
}

function normalise(data: Float32Array, peak: number): Float32Array {
  let max = 1e-9;
  for (const v of data) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < data.length; i++) data[i] *= peak / max;
  return data;
}

/**
 * Loop: cream being smeared. Noise alone sounds like rubbing paper; what makes it slick is a narrow
 * resonance gliding up and down inside it, like a mouth shaping a slow "uo-uo".
 */
export function smearLoop(rate: number, rng: Rng): Float32Array {
  const seconds = 3;
  const out = new Float32Array(Math.floor(seconds * rate));
  const source = dullNoise(out.length, rate, 500, rng);
  let low = 0;
  let band = 0;
  // Two laps, keeping the second: the filter has settled and the ends of the loop meet
  for (let i = 0; i < out.length * 2; i++) {
    const t = (i % out.length) / out.length;
    const glide = 0.5 + 0.32 * Math.sin(TAU * 5 * t) + 0.18 * Math.sin(TAU * 8 * t + 1.3);
    const f = 2 * Math.sin((Math.PI * (170 + 330 * glide)) / rate);
    low += f * band;
    band += f * (source[i % out.length] - low - 0.16 * band);
    // Swells as each smear spreads, thins out as it ends
    out[i % out.length] = band * (0.45 + 0.55 * glide);
  }
  return normalise(out, 0.8);
}

/**
 * "Thock": the deep, muted knock of a good mechanical keyboard. A low body that sags slightly in
 * pitch, a couple of quickly damped woody overtones and a dull tap instead of a bright click.
 */
function thock(rate: number, rng: Rng, frequency: number, decay: number): Float32Array {
  const out = new Float32Array(Math.floor(decay * 9 * rate));
  const tap = dullNoise(out.length, rate, 900, rng);
  for (let i = 0; i < out.length; i++) out[i] = tap[i] * 0.4 * Math.exp(-i / rate / 0.0035);
  addBubble(out, rate, { at: 0, frequency, climb: -0.08, decay, volume: 1 });
  addBubble(out, rate, { at: 0, frequency: frequency * 2.32, climb: -0.04, decay: decay * 0.42, volume: 0.42 });
  addBubble(out, rate, { at: 0, frequency: frequency * 3.85, climb: 0, decay: decay * 0.2, volume: 0.2 });
  return normalise(out, 0.85);
}

/** A small plug leaving its pore. */
export function plip(rate: number, rng: Rng): Float32Array {
  return thock(rate, rng, between(rng, 225, 245), 0.021);
}

/** A pimple giving in: the same knock, bigger and deeper. */
export function splurt(rate: number, rng: Rng): Float32Array {
  return thock(rate, rng, between(rng, 135, 150), 0.034);
}

/**
 * A drop falling into water: the touch of it on the surface and, right after, the bubble it traps, whose note climbs as
 * it closes. A little of the wooden knock stays underneath, or it would have no weight. No two are alike: how round,
 * hollow, wet or woody each one is comes from the dice.
 */
function waterDrop(rate: number, rng: Rng, frequency: number, decay: number): Float32Array {
  const out = new Float32Array(Math.floor((0.012 + decay * 6.5) * rate));
  addBubble(out, rate, { at: 0, frequency: frequency * 1.9, climb: -0.1, decay: 0.0035, volume: 0.3 });
  addBubble(out, rate, { at: 0.009, frequency, climb: between(rng, 0.35, 0.65), decay: decay * between(rng, 0.75, 1), volume: 1 });
  addBubble(out, rate, { at: 0.012, frequency: frequency * between(rng, 1.5, 2.6), climb: 0.5, decay: decay * between(rng, 0.3, 0.6), volume: between(rng, 0.06, 0.34) });
  mix(out, rate, thock(rate, rng, frequency * between(rng, 0.5, 0.75), 0.016), 0, between(rng, 0.2, 0.6));
  return normalise(out, 0.85);
}

/** A small plug leaving its pore, as a drop of water. */
export function drop(rate: number, rng: Rng): Float32Array {
  return waterDrop(rate, rng, between(rng, 330, 370), 0.026);
}

/** The same for a pimple: a fat drop into deeper water. */
export function plop(rate: number, rng: Rng): Float32Array {
  return waterDrop(rate, rng, between(rng, 205, 230), 0.04);
}

/** A hair sliding out of its root: a breath of friction, then the knock of the release. */
export function pluck(rate: number, rng: Rng): Float32Array {
  const knock = thock(rate, rng, between(rng, 290, 320), 0.015);
  const lead = Math.floor(0.03 * rate);
  const out = new Float32Array(lead + knock.length);
  const friction = dullNoise(out.length, rate, 1200, rng);
  for (let i = 0; i < lead; i++) out[i] = friction[i] * 0.18 * (i / lead) ** 2;
  out.set(knock, lead);
  return normalise(out, 0.8);
}

/** One hard knock of stone on stone: instant attack, a few inharmonic rings that die at once, no pitch to speak of. */
function clack(rate: number, rng: Rng, frequency: number, size: number): Float32Array {
  const out = new Float32Array(Math.floor(0.05 * rate));
  const grit = dullNoise(out.length, rate, 1700, rng);
  for (let i = 0; i < out.length; i++) out[i] = grit[i] * 0.55 * Math.exp(-i / rate / (0.0016 * size));
  for (const [ratio, decay, volume] of [[1, 0.007, 1], [1.59, 0.005, 0.55], [2.43, 0.0035, 0.35], [3.17, 0.0025, 0.2]])
    addBubble(out, rate, { at: 0, frequency: frequency * ratio * between(rng, 0.97, 1.03), climb: 0, decay: decay * size, volume });
  return out;
}

/**
 * A tonsil stone pulled out and dropped in the tray: a dry clack, then it skips a few times, each one sooner and
 * softer, like a pebble on a counter. Nothing wet about it.
 */
export function pebble(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.34 * rate));
  const base = between(rng, 520, 640);
  let at = 0;
  let gap = between(rng, 0.085, 0.11);
  for (let hit = 0; hit < 5; hit++) {
    const knock = clack(rate, rng, base * between(rng, 0.92, 1.12), 1 - hit * 0.15);
    const start = Math.floor(at * rate);
    const volume = 0.72 ** hit;
    for (let k = 0; k < knock.length && start + k < out.length; k++) out[start + k] += knock[k] * volume;
    at += gap;
    gap *= between(rng, 0.58, 0.7);
  }
  return normalise(out, 0.85);
}

/** A keycap bottoming out: every button in the interface. */
export function key(rate: number, rng: Rng): Float32Array {
  return thock(rate, rng, between(rng, 185, 205), 0.016);
}

/** A soap bubble bursting: small, high and gone at once. */
export function bubble(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.08 * rate));
  addBubble(out, rate, { at: 0, frequency: between(rng, 760, 840), climb: 0.55, decay: 0.009, volume: 1 });
  return normalise(out, 0.8);
}

/** A tiny dry knock: one hair cut, one grain wiped off. */
export function tick(rate: number, rng: Rng): Float32Array {
  return thock(rate, rng, between(rng, 330, 370), 0.008);
}

/** A wooden bar struck with a soft mallet, tuned to A3. For the little melodies. */
export function bar(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.6 * rate));
  const tap = dullNoise(out.length, rate, 700, rng);
  for (let i = 0; i < out.length; i++) out[i] = tap[i] * 0.2 * Math.exp(-i / rate / 0.005);
  addBubble(out, rate, { at: 0, frequency: 220, climb: 0, decay: 0.085, volume: 1 });
  addBubble(out, rate, { at: 0, frequency: 220 * 3.93, climb: 0, decay: 0.018, volume: 0.22 });
  return normalise(out, 0.8);
}

/** Mixes `sound` in from second `at` on. */
function mix(out: Float32Array, rate: number, sound: Float32Array, at: number, volume: number): void {
  const start = Math.floor(at * rate);
  for (let i = 0; i < sound.length && start + i < out.length; i++) out[start + i] += sound[i] * volume;
}

/** A wooden bar, lower and rounder than the one of the melodies: these are heard all the time. */
function mallet(rate: number, frequency: number, decay: number): Float32Array {
  const out = new Float32Array(Math.floor(decay * 6 * rate));
  addBubble(out, rate, { at: 0, frequency, climb: 0, decay, volume: 1 });
  addBubble(out, rate, { at: 0, frequency: frequency * 2.76, climb: 0, decay: decay * 0.22, volume: 0.16 });
  return out;
}

/** One more clean extraction, tuned to A3: felt more than heard. */
export function note(rate: number, rng: Rng): Float32Array {
  const out = mallet(rate, 220, 0.055);
  const tap = dullNoise(out.length, rate, 600, rng);
  for (let i = 0; i < out.length; i++) out[i] += tap[i] * 0.1 * Math.exp(-i / rate / 0.004);
  return normalise(out, 0.8);
}

/** A run reaching its next step: a firm knock and two bars, the second a fifth above. */
export function step(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.68 * rate));
  mix(out, rate, thock(rate, rng, 110, 0.034), 0, 0.7);
  mix(out, rate, mallet(rate, 165, 0.08), 0.01, 0.7);
  mix(out, rate, mallet(rate, 247.5, 0.085), 0.11, 0.8);
  return normalise(out, 0.8);
}

/** A run that ends: two felt-covered steps down. Tells, does not scold. */
export function hush(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.44 * rate));
  const felt = dullNoise(out.length, rate, 260, rng);
  for (let i = 0; i < out.length; i++) out[i] = felt[i] * 0.2 * Math.exp(-i / rate / 0.03);
  addBubble(out, rate, { at: 0, frequency: 147, climb: -0.06, decay: 0.04, volume: 0.9 });
  addBubble(out, rate, { at: 0.13, frequency: 110, climb: -0.08, decay: 0.048, volume: 0.8 });
  return normalise(out, 0.7);
}

/** Seconds, frequency and volume of each bar. */
type Score = [number, number, number][];

function motif(rate: number, rng: Rng, seconds: number, score: Score): Float32Array {
  const out = new Float32Array(Math.floor(seconds * rate));
  for (const [at, frequency, volume] of score) {
    mix(out, rate, mallet(rate, frequency, 0.095), at, volume);
    mix(out, rate, thock(rate, rng, frequency, 0.012), at, volume * 0.35);
  }
  return out;
}

/** A special find: two knocks on the lid of a box and a short phrase in wood. */
export function find(rate: number, rng: Rng): Float32Array {
  const out = motif(rate, rng, 1.05, [[0.17, 165, 0.7], [0.26, 220, 0.75], [0.35, 277.2, 0.8], [0.48, 329.6, 0.75], [0.48, 165, 0.7]]);
  mix(out, rate, thock(rate, rng, 98, 0.034), 0, 0.8);
  mix(out, rate, thock(rate, rng, 131, 0.03), 0.08, 0.7);
  return normalise(out, 0.82);
}

/** The golden one: the same phrase, longer, with its basses and a full chord to rest on. */
export function findGolden(rate: number, rng: Rng): Float32Array {
  const out = motif(rate, rng, 1.75, [
    [0.17, 165, 0.7], [0.26, 220, 0.75], [0.35, 277.2, 0.8], [0.48, 329.6, 0.7], [0.48, 110, 0.7],
    [0.66, 277.2, 0.6], [0.75, 329.6, 0.65], [0.84, 370, 0.65], [0.84, 146.8, 0.65],
    [1.04, 440, 0.45], [1.055, 329.6, 0.5], [1.07, 277.2, 0.55], [1.085, 220, 0.65], [1.1, 110, 0.9],
  ]);
  mix(out, rate, thock(rate, rng, 98, 0.034), 0, 0.8);
  mix(out, rate, thock(rate, rng, 131, 0.03), 0.08, 0.7);
  mix(out, rate, thock(rate, rng, 82, 0.045), 1.1, 0.7);
  return normalise(out, 0.82);
}

/** A jar filled to the brim: the contents settle, the lid turns twice and shuts. */
export function jarFull(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(1.05 * rate));
  for (let i = 0; i < 7; i++) mix(out, rate, thock(rate, rng, between(rng, 200, 270) - i * 12, 0.013), i * 0.036 + rng() * 0.012, 0.35 + i * 0.03);
  mix(out, rate, thock(rate, rng, 170, 0.018), 0.36, 0.5);
  mix(out, rate, thock(rate, rng, 150, 0.018), 0.47, 0.6);
  mix(out, rate, thock(rate, rng, 92, 0.045), 0.6, 1);
  mix(out, rate, mallet(rate, 185, 0.07), 0.61, 0.5);
  return normalise(out, 0.85);
}

/** Rinsing: a handful of round water drops. */
export function rinse(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.7 * rate));
  const water = dullNoise(out.length, rate, 600, rng);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] = water[i] * 0.18 * Math.sin(Math.PI * t) ** 2;
  }
  for (let i = 0; i < 11; i++)
    addBubble(out, rate, {
      at: 0.02 + i * 0.045 + rng() * 0.02, frequency: between(rng, 230, 520), climb: 0.7, decay: between(rng, 0.012, 0.022), volume: between(rng, 0.35, 0.9),
    });
  return normalise(out, 0.75);
}

/** Loop: something soft gliding over skin. */
export function glideLoop(rate: number, rng: Rng): Float32Array {
  const out = dullNoise(Math.floor(2.5 * rate), rate, 520, rng);
  for (let i = 0; i < out.length; i++) out[i] *= 0.8 + 0.2 * Math.sin((TAU * 6 * i) / out.length);
  return normalise(out, 0.8);
}

/** Loop: damp gauze rubbing. The weave catches and lets go, in short uneven tugs; without them it would be just air. */
export function rubLoop(rate: number, rng: Rng): Float32Array {
  const seconds = 2.4;
  const out = dullNoise(Math.floor(seconds * rate), rate, 850, rng);
  const tugs = new Float32Array(out.length);
  for (let at = 0; at < seconds; at += between(rng, 0.05, 0.11)) {
    const [start, length, strength] = [Math.floor(at * rate), Math.floor(between(rng, 0.05, 0.1) * rate), between(rng, 0.4, 1)];
    for (let i = 0; i < length; i++) tugs[(start + i) % out.length] += strength * Math.sin((Math.PI * i) / length) ** 2;
  }
  for (let i = 0; i < out.length; i++) out[i] *= 0.35 + 0.65 * Math.min(1, tugs[i]);
  return normalise(out, 0.8);
}

/**
 * Loop: a finger turning slowly in a jar of honey. There is no rubbing in it: a thick mass folds over itself, holds on
 * and lets go, with a fat gulp here and there as a pocket closes.
 */
export function honeyLoop(rate: number, rng: Rng): Float32Array {
  const seconds = 4;
  const out = new Float32Array(Math.floor(seconds * rate));
  // The mass: a deep resonance that sinks and swells with each fold, silent in between
  const source = dullNoise(out.length, rate, 420, rng);
  let low = 0;
  let band = 0;
  for (let i = 0; i < out.length * 2; i++) {
    const t = (i % out.length) / out.length;
    const turn = 0.5 + 0.5 * Math.sin(TAU * 7 * t + 1.1 * Math.sin(TAU * 2 * t));
    const f = 2 * Math.sin((Math.PI * (170 + 260 * turn ** 1.5)) / rate);
    low += f * band;
    band += f * (source[i % out.length] - low - 0.09 * band);
    out[i % out.length] = band * turn ** 2.2;
  }
  normalise(out, 0.8);
  // A few gulps, never evenly spaced and well inside the mass: any louder and it sounds like being under water
  const gulps = new Float32Array(out.length);
  for (let at = 0; at < seconds; at += between(rng, 0.12, 0.38)) {
    const big = rng() < 0.3;
    const frequency = big ? between(rng, 140, 195) : between(rng, 210, 390);
    const decay = big ? between(rng, 0.05, 0.075) : between(rng, 0.022, 0.042);
    addBubble(gulps, rate, { at, frequency, climb: between(rng, 0.08, 0.3), decay, volume: big ? 0.9 : between(rng, 0.25, 0.6) });
    // The film that stretches and snaps back over it: what makes it wet instead of hollow
    addBubble(gulps, rate, { at: at + 0.012, frequency: frequency * 2.3, climb: 0.3, decay: decay * 0.45, volume: big ? 0.3 : 0.16 });
    if (big) addBubble(gulps, rate, { at: at + 0.045, frequency: frequency * 1.6, climb: 0.2, decay: 0.026, volume: 0.35 });
  }
  // Rough edges on each gulp: a pure tone is what makes it artificial
  const grit = dullNoise(out.length, rate, 700, rng);
  normalise(gulps, 0.42);
  for (let i = 0; i < out.length; i++) out[i] += gulps[i] * (0.55 + 1.1 * Math.abs(grit[i]) + 0.35 * grit[i]);
  return normalise(out, 0.8);
}

/** A fat lump coming unstuck: it stretches, gives in with a gulp and settles. */
export function glob(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.5 * rate));
  addBubble(out, rate, { at: 0, frequency: between(rng, 120, 138), climb: 0.3, decay: 0.07, volume: 1 });
  addBubble(out, rate, { at: 0.075, frequency: between(rng, 225, 260), climb: 0.18, decay: 0.04, volume: 0.65 });
  addBubble(out, rate, { at: 0.13, frequency: between(rng, 170, 195), climb: 0.1, decay: 0.045, volume: 0.45 });
  addBubble(out, rate, { at: 0.21, frequency: between(rng, 300, 350), climb: 0.12, decay: 0.022, volume: 0.12 });
  normalise(out, 1);
  // The sticky part of it letting go
  const film = dullNoise(out.length, rate, 650, rng);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = out[i] * (0.7 + 0.5 * Math.abs(film[i])) + film[i] * 0.5 * (1 - Math.exp(-t / 0.012)) * Math.exp(-t / 0.06);
  }
  return normalise(out, 0.8);
}

/** Loop: distant, muffled air. */
export function airLoop(rate: number, rng: Rng): Float32Array {
  return normalise(dullNoise(Math.floor(2.5 * rate), rate, 260, rng), 0.8);
}

/** Loop: a small motor purring inside a thick case. */
export function purrLoop(rate: number, rng: Rng): Float32Array {
  const seconds = 1;
  const out = dullNoise(seconds * rate, rate, 420, rng);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = out[i] * 0.5 * (0.5 + 0.5 * Math.sin(TAU * 54 * t)) + 0.4 * Math.sin(TAU * 108 * t) + 0.12 * Math.sin(TAU * 216 * t);
  }
  return normalise(out, 0.8);
}

/** Coins dropping one after another into a wooden drawer: muffled wood, never the ring of metal. */
export function coins(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.62 * rate));
  let at = 0;
  for (let i = 0; i < 6; i++) {
    const knock = thock(rate, rng, between(rng, 270, 350), 0.012);
    const start = Math.floor(at * rate);
    for (let k = 0; k < knock.length; k++) out[start + k] += knock[k] * (0.45 + 0.09 * i);
    at += between(rng, 0.045, 0.07);
  }
  const close = thock(rate, rng, 135, 0.03);
  const start = Math.floor((at + 0.02) * rate);
  for (let k = 0; k < close.length && start + k < out.length; k++) out[start + k] += close[k];
  return normalise(out, 0.85);
}

/** Something new set down on the counter: a solid double knock. */
export function counter(rate: number, rng: Rng): Float32Array {
  const second = thock(rate, rng, 185, 0.024);
  const first = thock(rate, rng, 118, 0.034);
  const lag = Math.floor(0.085 * rate);
  const out = new Float32Array(Math.max(first.length, lag + second.length));
  out.set(first);
  for (let k = 0; k < second.length; k++) out[lag + k] += second[k] * 0.8;
  return normalise(out, 0.85);
}

/** Impulse of a small wooden box, which gives every knock some depth. */
export function boxImpulse(rate: number, rng: Rng): Float32Array {
  const out = dullNoise(Math.floor(0.13 * rate), rate, 700, rng);
  for (let i = 0; i < out.length; i++) out[i] *= Math.exp(-i / rate / 0.022);
  return normalise(out, 0.8);
}

/** A dab of cream landing on the skin. */
export function dollop(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.floor(0.26 * rate));
  const soft = dullNoise(out.length, rate, 500, rng);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = soft[i] * 0.4 * (1 - Math.exp(-t / 0.01)) * Math.exp(-t / 0.04);
  }
  addBubble(out, rate, { at: 0.006, frequency: between(rng, 180, 220), climb: 0.35, decay: 0.03, volume: 0.6 });
  return normalise(out, 0.6);
}

/** Adhesive letting go: a run of dull crackles that ends in a knock. */
export function peel(rate: number, rng: Rng): Float32Array {
  const seconds = 0.3;
  const knock = thock(rate, rng, 150, 0.03);
  const run = Math.floor(seconds * rate);
  const out = new Float32Array(run + knock.length);
  const grit = dullNoise(out.length, rate, 1300, rng);
  let level = 0;
  for (let i = 0; i < run; i++) {
    const t = i / run;
    if (rng() < (90 + 200 * t) / rate) level = between(rng, 0.4, 1);
    level *= Math.exp(-1 / rate / 0.003);
    out[i] = grit[i] * level * 0.6 * Math.sin(Math.PI * t ** 0.7);
  }
  for (let i = 0; i < knock.length; i++) out[run + i] += knock[i];
  return normalise(out, 0.85);
}
