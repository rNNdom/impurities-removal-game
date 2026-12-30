import type { ComboState } from './contracts';
import { clamp } from './geometry';
import * as synth from './synth';
import { isPimple, type Item, type Rare, type ToolId } from './types';

const ONE_SHOTS = {
  drop: synth.drop, plop: synth.plop, plip: synth.plip, splurt: synth.splurt, pluck: synth.pluck, key: synth.key, tick: synth.tick, bubble: synth.bubble,
  bar: synth.bar, dollop: synth.dollop, glob: synth.glob, peel: synth.peel, rinse: synth.rinse,
  coins: synth.coins, counter: synth.counter,
  note: synth.note, step: synth.step, hush: synth.hush, find: synth.find, findGolden: synth.findGolden, jarFull: synth.jarFull,
};
/** Played in tune and rendered only once: they are melodies, not knocks. */
const TUNED = new Set<keyof typeof ONE_SHOTS>(['bar', 'note', 'step', 'find', 'findGolden']);
/** Several takes of each, so a long session does not sound like one sample on repeat. Drops are heard the most. */
const TAKES = 5;
const DROP_TAKES = 12;

const LOOPS = { smear: synth.smearLoop, glide: synth.glideLoop, air: synth.airLoop, purr: synth.purrLoop, honey: synth.honeyLoop, rub: synth.rubLoop };

interface Voice {
  loop: keyof typeof LOOPS;
  volume: number;
  pitch: number;
}

/** Tools that sound for as long as they are held. */
const HELD: Partial<Record<ToolId, Voice>> = {
  vacuum: { loop: 'air', volume: 0.05, pitch: 0.9 },
  trimmer: { loop: 'purr', volume: 0.07, pitch: 1 },
  foam: { loop: 'glide', volume: 0.09, pitch: 1.5 },
};

/** Tools that only sound while moving, louder the faster they go. `grease` is the gauze going through sebum. */
const MOVED: Partial<Record<ToolId | 'grease', Voice>> = {
  cream: { loop: 'smear', volume: 0.32, pitch: 1 },
  gauze: { loop: 'rub', volume: 0.42, pitch: 1 },
  brush: { loop: 'glide', volume: 0.1, pitch: 1.35 },
  razor: { loop: 'glide', volume: 0.12, pitch: 1.15 },
  roller: { loop: 'glide', volume: 0.12, pitch: 0.6 },
  strip: { loop: 'glide', volume: 0.16, pitch: 0.8 },
  grease: { loop: 'honey', volume: 0.5, pitch: 0.95 },
  // Opening a fold of skin: the same mass, deeper and further away
  fingers: { loop: 'honey', volume: 0.2, pitch: 0.72 },
  clamp: { loop: 'honey', volume: 0.2, pitch: 0.72 },
};

const PENTATONIC = [0, 2, 4, 7, 9, 12];
const semitones = (n: number) => 2 ** (n / 12);
/** An extraction is two drops: the second, smaller, is the splash of the first. Delay in seconds, the rest relative to it. */
const SECOND_DROP = { delay: 0.05, pitch: 1.28, volume: 0.62 };
/** Shortest gap between knocks, in seconds: many at once turn into a rattle instead of one loud hit. */
const KNOCK_GAP = 0.042;

/** Shortest gap between notes of a run, in seconds, and how far behind the pops they may lag. */
const NOTE_GAP = 0.06;
const NOTE_PATIENCE = 0.24;
/** Enough to be heard on the speaker of a phone, still well under the pops. */
const NOTE_VOLUME = 0.18;
const LADDER = PENTATONIC.slice(0, 5);

/**
 * Notes of the nth extraction of a run, as playback rates of an A3. The scale goes up for ever without ever getting high:
 * as each octave climbs it fades into the same notes an octave below, which are the ones that go on.
 */
export function comboVoices(count: number): { pitch: number; volume: number }[] {
  const degree = (Math.max(1, count) - 1) % LADDER.length;
  const faded = degree / LADDER.length;
  const voices = [{ pitch: semitones(LADDER[degree]), volume: 1 - faded }, { pitch: semitones(LADDER[degree] - 12), volume: faded }];
  return voices.filter((v) => v.volume > 0);
}

interface Hit {
  sound: 'drop' | 'plop' | 'plip' | 'pluck' | 'tick' | 'dollop' | 'key';
  volume: number;
  pitch: number;
  /** Seconds. */
  delay: number;
}

const twoDrops = (sound: 'drop' | 'plop', volume: number, pitch: number, apart = 0): Hit[] => [
  { sound, volume, pitch, delay: 0 },
  { sound, volume: volume * SECOND_DROP.volume, pitch: pitch * SECOND_DROP.pitch, delay: SECOND_DROP.delay + apart },
];

/**
 * Knocks of a special find giving in little by little, one phase at a time: the everyday ones, scaled.
 * `step` counts from 1 to `steps`; the last one sounds the most.
 */
export function phaseHits({ id }: Rare, step: number, steps: number): Hit[] {
  const progress = steps > 1 ? clamp((step - 1) / (steps - 1), 0, 1) : 1;
  switch (id) {
    // Another stretch of plug: two drops, further apart and deeper as the thick end comes out
    case 'giant':
      return twoDrops('drop', 0.7 + 0.2 * progress, 0.82 - 0.2 * progress, 0.02 * progress);
    // Each eruption is bigger than the last, and leaves something creamy behind
    case 'volcano':
      return [
        ...twoDrops('plop', 0.75 + 0.2 * progress, 0.9 - 0.2 * progress),
        { sound: 'dollop', volume: 0.35 + 0.15 * progress, pitch: 0.8 - 0.12 * progress, delay: 0.17 },
      ];
    // A chip flies off, and the core sounds more hollow every time
    case 'fossil':
      return [
        { sound: 'tick', volume: 0.5, pitch: 0.95, delay: 0 },
        { sound: 'key', volume: 0.6 + 0.15 * progress, pitch: 1.05 - 0.3 * progress, delay: 0.03 },
        { sound: 'plip', volume: 0.35, pitch: 0.75 - 0.15 * progress, delay: 0.075 },
      ];
    // Hairs: one more turn slips out
    default:
      return [{ sound: 'pluck', volume: 0.4, pitch: 0.95 - 0.25 * progress, delay: 0 }];
  }
}

/** Pitch of an extraction, from its build-up to the pop: small ones high, big ones low. */
export function extractionPitch({ kind, r }: Pick<Item, 'kind' | 'r'>): number {
  // Special finds are far larger than anything these slopes were made for
  if (kind === 'blackhead') return Math.max(0.62, 1.6 - ((r - 1.8) / 2.2) * 0.85);
  if (isPimple(kind)) return Math.max(0.62, 1.25 - ((r - 5) / 4) * 0.5);
  return 1;
}

/** The biggest ones, which always sound deep. */
const isBig = ({ kind, r }: Pick<Item, 'kind' | 'r'>) => (kind === 'blackhead' ? r > 3.3 : isPimple(kind) && r > 7.6);

/** Pitch of the drops of an extraction: anything goes, except for the biggest ones. `roll` goes from 0 to 1. */
export function dropPitch(item: Pick<Item, 'kind' | 'r'>, roll: number): number {
  return isBig(item) ? Math.min(0.78, extractionPitch(item)) * (0.86 + 0.14 * roll) : 0.92 * 1.75 ** roll;
}

interface Texture {
  gain: GainNode;
  source: AudioBufferSourceNode;
}

/**
 * Synthesised sound kit, so the game ships without audio files. One idea runs through all of it:
 * deep, muted, woody knocks for everything that happens, and barely-there textures in between.
 */
export class Sound {
  enabled = true;
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private output: AudioNode | null = null;
  private readonly takes = new Map<keyof typeof ONE_SHOTS, AudioBuffer[]>();
  private readonly loops = new Map<ToolId | 'grease', Texture>();
  private held: ToolId | null = null;
  private rise: { gain: GainNode; breath: BiquadFilterNode } | null = null;
  private nextKnock = 0;
  private nextNote = 0;
  private run: ComboState | null = null;
  private streak = { count: 0, at: 0 };

  /** Browsers only allow audio after a user gesture, hence the lazy setup. */
  private ready(): AudioContext | null {
    if (!this.enabled || typeof AudioContext === 'undefined') return null;
    if (!this.context) {
      const ctx = new AudioContext();
      this.context = ctx;
      this.noise = this.buffer(ctx, Float32Array.from({ length: ctx.sampleRate }, () => Math.random() * 2 - 1));
      // Keeps many simultaneous knocks from distorting
      const limiter = new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 6, attack: 0.003, release: 0.12 });
      limiter.connect(ctx.destination);
      const input = new GainNode(ctx, { gain: 1 });
      input.connect(limiter);
      const box = new ConvolverNode(ctx, { buffer: this.buffer(ctx, synth.boxImpulse(ctx.sampleRate, Math.random)) });
      input.connect(box).connect(new GainNode(ctx, { gain: 0.35 })).connect(limiter);
      this.output = input;
      this.prepare(ctx, Object.keys(ONE_SHOTS) as (keyof typeof ONE_SHOTS)[]);
    }
    if (this.context.state === 'suspended') void this.context.resume();
    return this.context;
  }

  private buffer(ctx: AudioContext, samples: Float32Array): AudioBuffer {
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  private takesOf(ctx: AudioContext, name: keyof typeof ONE_SHOTS): AudioBuffer[] {
    let takes = this.takes.get(name);
    if (!takes) {
      takes = Array.from({ length: TUNED.has(name) ? 1 : name === 'drop' || name === 'plop' ? DROP_TAKES : TAKES }, () => this.buffer(ctx, ONE_SHOTS[name](ctx.sampleRate, Math.random)));
      this.takes.set(name, takes);
    }
    return takes;
  }

  /** Renders everything ahead of time, one sound per breather, so that none of them holds up a frame when it is first needed. */
  private prepare(ctx: AudioContext, [name, ...rest]: (keyof typeof ONE_SHOTS)[]): void {
    if (!name) return;
    setTimeout(() => {
      this.takesOf(ctx, name);
      this.prepare(ctx, rest);
    }, 40);
  }

  private play(name: keyof typeof ONE_SHOTS, volume: number, pitch = 1, delay = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const takes = this.takesOf(ctx, name);
    const loose = TUNED.has(name) ? 0 : 0.06; // melodies must stay in tune
    const source = new AudioBufferSourceNode(ctx, {
      buffer: takes[Math.floor(Math.random() * takes.length)], playbackRate: pitch * (1 + (Math.random() - 0.5) * loose),
    });
    source.connect(new GainNode(ctx, { gain: volume })).connect(this.output!);
    source.start(ctx.currentTime + delay);
  }

  /** Like play(), but queued behind other knocks. Dropped if it would lag too far behind the action. */
  private knock(name: keyof typeof ONE_SHOTS, volume: number, pitch: number, patience: number, twice = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.takesOf(ctx, name); // rendered before reading the clock, or the first series comes out uneven
    const at = Math.max(ctx.currentTime, this.nextKnock);
    if (at - ctx.currentTime > patience) return;
    this.nextKnock = at + KNOCK_GAP * (0.85 + Math.random() * 0.3);
    this.play(name, volume, pitch, at - ctx.currentTime);
    if (!twice) return;
    this.play(name, volume * SECOND_DROP.volume, pitch * SECOND_DROP.pitch, at - ctx.currentTime + SECOND_DROP.delay);
    this.nextKnock = at + SECOND_DROP.delay + KNOCK_GAP;
  }

  private texture(tool: ToolId | 'grease', voice: Voice): Texture | null {
    const ctx = this.ready();
    if (!ctx) return null;
    let texture = this.loops.get(tool);
    if (!texture) {
      const source = new AudioBufferSourceNode(ctx, {
        buffer: this.buffer(ctx, LOOPS[voice.loop](ctx.sampleRate, Math.random)), loop: true, playbackRate: voice.pitch,
      });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(this.output!);
      source.start();
      texture = { gain, source };
      this.loops.set(tool, texture);
    }
    return texture;
  }

  startTool(tool: ToolId): void {
    this.stopTool();
    const voice = HELD[tool];
    const texture = voice && this.texture(tool, voice);
    if (!texture) return;
    this.held = tool;
    texture.gain.gain.setTargetAtTime(voice.volume, texture.gain.context.currentTime, 0.06);
  }

  stopTool(): void {
    const texture = this.held && this.loops.get(this.held);
    if (texture) texture.gain.gain.setTargetAtTime(0, texture.gain.context.currentTime, 0.05);
    this.held = null;
  }

  /** A tool moving over the skin, in face units per second. Fades by itself when the hand stops. */
  glide(tool: ToolId | 'grease', speed: number): void {
    const voice = MOVED[tool];
    const texture = voice && this.texture(tool, voice);
    if (!texture) return;
    const { gain, source } = texture;
    const now = gain.context.currentTime;
    const amount = clamp(speed / 700, 0, 1);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(voice.volume * (0.3 + 0.7 * amount), now, 0.05);
    gain.gain.setTargetAtTime(0, now + 0.1, 0.07);
    source.playbackRate.setTargetAtTime(voice.pitch * (0.85 + amount * 0.3), now, 0.06);
  }

  /**
   * Build-up while something is coming out: a soft rub, with no note of its own, that climbs with the progress
   * and leads into the pop. Call every frame; null silences it.
   */
  strain(item: Item | null, progress = 0): void {
    if (!this.rise) {
      const ctx = item ? this.ready() : null;
      if (!ctx) return;
      const noise = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
      const breath = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 200, Q: 3 }); // any narrower and it hums a note
      const gain = new GainNode(ctx, { gain: 0 });
      noise.connect(breath).connect(new GainNode(ctx, { gain: 1 })).connect(gain);
      gain.connect(this.output!);
      noise.start();
      this.rise = { gain, breath };
    }
    const { gain, breath } = this.rise;
    const now = gain.context.currentTime;
    if (!item || !this.enabled) {
      gain.gain.setTargetAtTime(0, now, 0.015);
      return;
    }
    const base = isPimple(item.kind) ? 130 : 240;
    const frequency = base * extractionPitch(item) * 2 ** (progress * 1.3);
    breath.frequency.setTargetAtTime(frequency, now, 0.03);
    gain.gain.setTargetAtTime(0.025 + progress * 0.05, now, 0.04);
  }

  cleaned(item: Item, tool: ToolId): void {
    // Always two drops. A strip already takes out many at once: one each
    const twice = tool !== 'strip';
    switch (item.kind) {
      case 'boil':
        this.play('splurt', 0.7, 0.62);
        this.play('glob', 0.8, 0.7, 0.05);
        this.play('dollop', 0.6, 0.7, 0.2);
        return this.knock('plop', 1, 0.68, 0.6, true);
      case 'duck':
        // A squeak, as far as something full of spit can squeak
        this.play('glob', 0.7, 0.9);
        this.play('bubble', 0.4, 0.7, 0.16);
        this.play('bubble', 0.34, 0.95, 0.27);
        return this.knock('drop', 0.8, 0.85, 0.4, true);
      case 'pimple': return this.knock('plop', 0.95, dropPitch(item, Math.random()), 0.6, twice);
      case 'blackhead': return this.knock('drop', 0.85, dropPitch(item, Math.random()), 0.6, twice);
      case 'sebum': {
        this.play('glob', 0.75, 1.25 - clamp((item.r - 15) / 18, 0, 1) * 0.4);
        return this.knock('plop', 0.5, 0.8, 0.4, true);
      }
      case 'food':
        // Crumbs: dry if picked, a little wet if wiped
        if (tool === 'tweezers') this.play('pluck', 0.35, 1.3);
        return this.knock('plip', 0.45, 1.1 + Math.random() * 0.35, 0.2);
      case 'stone':
        // Dry and hard, but it leaves a soft hole behind
        this.play('key', 0.5, 1.15);
        this.play('glob', 0.35, 1.35, 0.06);
        return this.knock('drop', 0.8, 0.8, 0.4, true);
      case 'spore': {
        // A leaking tap that keeps a tune: each one a little higher, and round again
        const now = performance.now();
        this.streak.count = now - this.streak.at < 700 ? this.streak.count + 1 : 0;
        this.streak.at = now;
        return this.knock('drop', 0.8, 0.78 * semitones(PENTATONIC[this.streak.count % PENTATONIC.length]), 0.12, true);
      }
      case 'shroom':
        this.play('glob', 0.6, 1.05);
        this.play('peel', 0.22, 0.8);
        return this.knock('plop', 0.9, 1, 0.4, true);
      case 'bell':
        // Never the ring of metal: it is still full of grease
        this.play('glob', 0.7, 0.75);
        this.play('bar', 0.4, 0.75, 0.14);
        this.play('bar', 0.28, 0.75, 0.42);
        return this.knock('plop', 0.8, 0.8, 0.4, true);
      case 'comb':
      case 'monocle':
        // Metal that has been stuck in grease for centuries
        this.play('glob', 0.6, 0.85);
        this.play('coins', 0.35, 1.1, 0.12);
        return this.knock('drop', 0.8, 0.7, 0.4, true);
      case 'ingrown':
        // The tug of the hair, and it is out
        this.play('pluck', 0.5, 0.8);
        return this.knock('drop', 0.75, 0.85, 0.4, true);
      case 'crust':
      case 'grime':
      case 'dust':
      case 'hydration': {
        // Wiped one after another, they climb a scale
        const now = performance.now();
        this.streak.count = now - this.streak.at < 1300 ? this.streak.count + 1 : 0;
        this.streak.at = now;
        const step = PENTATONIC[Math.min(this.streak.count, PENTATONIC.length - 1)];
        return this.knock(item.kind === 'hydration' ? 'dollop' : 'plip', item.kind === 'hydration' ? 0.4 : 0.5, semitones(step), 0.2);
      }
      default:
        if (tool === 'tweezers') this.knock('pluck', 0.6, 1.1, 0.3);
        else this.knock('tick', 0.4, 0.85 + Math.random() * 0.4, 0.09); // shaving: a fine, uneven patter
    }
  }

  /**
   * Every change of the run of clean extractions: a very soft note that climbs, a small flourish on each step and a muffled
   * goodbye when a run that had reached one is cut. `quiet` only takes note, e.g. on sitting down with a visit.
   */
  combo(state: ComboState, quiet = false): void {
    const before = this.run;
    this.run = { ...state };
    if (quiet || !before) return;
    if (state.count < before.count) {
      if (before.tier > 0) this.play('hush', 0.26, 1, 0.24); // once the skin has complained
      return;
    }
    if (state.count === before.count) return;
    if (state.tier > before.tier) return this.play('step', 0.3, semitones(LADDER[Math.min(state.tier, LADDER.length) - 1]), 0.12);
    const ctx = this.ready();
    if (!ctx) return;
    // Behind the pops, never on top of them
    const at = Math.max(ctx.currentTime + 0.1, this.nextNote);
    if (at - ctx.currentTime > NOTE_PATIENCE) return;
    this.nextNote = at + NOTE_GAP;
    for (const { pitch, volume } of comboVoices(state.count)) this.play('note', NOTE_VOLUME * volume, pitch, at - ctx.currentTime);
  }

  /** Part of a special find comes out, but not the end of it: that one is for cleaned() and found(). */
  phase(rare: Rare, step: number, steps: number): void {
    for (const { sound, volume, pitch, delay } of phaseHits(rare, step, steps)) this.play(sound, volume, pitch, delay);
  }

  /** A special find is out. Call it together with cleaned(): it waits for the pops. */
  found(rare: Rare): void {
    if (rare.golden) this.play('findGolden', 0.6, 1, 0.2);
    else this.play('find', 0.52, 1, 0.2);
  }

  /** The jar is full to the brim. */
  jarFull(): void {
    this.play('jarFull', 0.45, 1, 0.3);
  }

  /** Interface button. */
  key(): void {
    this.play('key', 0.25);
  }

  /** Turning to another part of the lobby: barely a tap. */
  turn(): void {
    this.play('tick', 0.12, 0.75);
  }

  /** Something bought: it lands on the counter, and two warm notes welcome it. */
  bought(): void {
    this.play('counter', 0.6);
    [0, 7].forEach((n, i) => this.play('bar', 0.35, semitones(n), 0.2 + i * 0.11));
  }

  /** Getting paid. */
  paid(): void {
    this.play('coins', 0.6);
    this.play('coins', 0.4, 0.9, 0.5);
  }

  /** Picking a tool. `position` in [0, 1] along the tray gives each one its own note. */
  pick(position: number): void {
    this.play('bubble', 0.09, 0.9 + position * 0.35);
  }

  /** A fresh dab of cream touching the skin. */
  dab(): void {
    this.play('dollop', 0.45);
  }

  /** A fold of skin that had dried shut comes apart. */
  unsealed(): void {
    this.play('glob', 0.7, 0.8);
    this.play('glob', 0.4, 1.2, 0.11);
  }

  /** The jaws of a clamp on soft flesh. */
  bite(): void {
    this.play('key', 0.55, 0.9);
    this.play('glob', 0.3, 1.1, 0.03);
  }

  /** A grunt from deep down the throat: whoever sits in the chair did not like that. */
  complain(): void {
    this.play('glob', 0.7, 0.42);
    this.play('bubble', 0.3, 0.45, 0.1);
    this.play('glob', 0.45, 0.36, 0.2);
  }

  snap(): void {
    this.play('tick', 0.8, 1.5);
  }

  hurt(): void {
    this.play('splurt', 0.6, 0.7);
    this.play('splurt', 0.45, 0.6, 0.09);
  }

  rinse(): void {
    this.play('rinse', 0.5);
  }

  rip(): void {
    this.play('peel', 0.7);
  }

  /** Every impurity of one kind is gone. */
  goal(): void {
    [0, 4, 7].forEach((n, i) => this.play('bar', 0.5, semitones(n), 0.12 + i * 0.1));
  }

  fanfare(): void {
    [0, 4, 7, 12, 9, 12, 16].forEach((n, i) => this.play('bar', 0.6, semitones(n), 0.15 + i * 0.13));
    this.play('splurt', 0.9, 0.8, 0.15 + 7 * 0.13);
  }
}
