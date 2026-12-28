import { clamp } from './geometry';
import * as synth from './synth';
import type { Item, ToolId } from './types';

const ONE_SHOTS = {
  plip: synth.plip, splurt: synth.splurt, pluck: synth.pluck, key: synth.key, tick: synth.tick, bubble: synth.bubble,
  bar: synth.bar, dollop: synth.dollop, peel: synth.peel, rinse: synth.rinse,
  coins: synth.coins, counter: synth.counter,
};
/** Several takes of each, so a long session does not sound like one sample on repeat. */
const TAKES = 5;

const LOOPS = { smear: synth.smearLoop, glide: synth.glideLoop, air: synth.airLoop, purr: synth.purrLoop };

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

/** Tools that only sound while moving, louder the faster they go. */
const MOVED: Partial<Record<ToolId, Voice>> = {
  cream: { loop: 'smear', volume: 0.32, pitch: 1 },
  gauze: { loop: 'glide', volume: 0.13, pitch: 0.95 },
  brush: { loop: 'glide', volume: 0.1, pitch: 1.35 },
  razor: { loop: 'glide', volume: 0.12, pitch: 1.15 },
  roller: { loop: 'glide', volume: 0.12, pitch: 0.6 },
  strip: { loop: 'glide', volume: 0.16, pitch: 0.8 },
};

const PENTATONIC = [0, 2, 4, 7, 9, 12];
const semitones = (n: number) => 2 ** (n / 12);
/** Follow-ups of an extraction, "po-pop" style: delay in seconds, pitch and volume relative to the first. */
const FOLLOW_UPS = [
  { delay: 0.034, pitch: 0.8, volume: 0.8 },
  { delay: 0.07, pitch: 0.66, volume: 0.7 },
];
/** Shortest gap between knocks, in seconds: many at once turn into a rattle instead of one loud hit. */
const KNOCK_GAP = 0.042;

/** Pitch of an extraction, from its build-up to the pop: small ones high, big ones low. */
function extractionPitch({ kind, r }: Item): number {
  if (kind === 'blackhead') return 1.6 - ((r - 1.8) / 2.2) * 0.85;
  if (kind === 'pimple') return 1.25 - ((r - 5) / 4) * 0.5;
  return 1;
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
  private readonly loops = new Map<ToolId, Texture>();
  private held: ToolId | null = null;
  private rise: { gain: GainNode; breath: BiquadFilterNode } | null = null;
  private nextKnock = 0;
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
      takes = Array.from({ length: TAKES }, () => this.buffer(ctx, ONE_SHOTS[name](ctx.sampleRate, Math.random)));
      this.takes.set(name, takes);
    }
    return takes;
  }

  private play(name: keyof typeof ONE_SHOTS, volume: number, pitch = 1, delay = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const takes = this.takesOf(ctx, name);
    const loose = name === 'bar' ? 0 : 0.06; // melodies must stay in tune
    const source = new AudioBufferSourceNode(ctx, {
      buffer: takes[Math.floor(Math.random() * TAKES)], playbackRate: pitch * (1 + (Math.random() - 0.5) * loose),
    });
    source.connect(new GainNode(ctx, { gain: volume })).connect(this.output!);
    source.start(ctx.currentTime + delay);
  }

  /** Like play(), but queued behind other knocks. Dropped if it would lag too far behind the action. */
  private knock(name: keyof typeof ONE_SHOTS, volume: number, pitch: number, patience: number, pops = 1): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.takesOf(ctx, name); // rendered before reading the clock, or the first series comes out uneven
    const at = Math.max(ctx.currentTime, this.nextKnock);
    if (at - ctx.currentTime > patience) return;
    this.nextKnock = at + KNOCK_GAP * (0.85 + Math.random() * 0.3);
    this.play(name, volume, pitch, at - ctx.currentTime);
    for (const next of FOLLOW_UPS.slice(0, pops - 1)) {
      this.play(name, volume * next.volume, pitch * next.pitch, at - ctx.currentTime + next.delay);
      this.nextKnock = at + next.delay + KNOCK_GAP;
    }
  }

  private texture(tool: ToolId, voice: Voice): Texture | null {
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
  glide(tool: ToolId, speed: number): void {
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
    const base = item.kind === 'pimple' ? 130 : 240;
    const frequency = base * extractionPitch(item) * 2 ** (progress * 1.3);
    breath.frequency.setTargetAtTime(frequency, now, 0.03);
    gain.gain.setTargetAtTime(0.025 + progress * 0.05, now, 0.04);
  }

  cleaned(item: Item, tool: ToolId): void {
    // Two pops, or three for the big ones. A strip already takes out many at once: one each.
    const pops = tool === 'strip' ? 1 : item.kind === 'pimple' || (item.kind === 'blackhead' && item.r > 2.8) ? 3 : 2;
    switch (item.kind) {
      case 'pimple': return this.knock('splurt', 0.95, extractionPitch(item), 0.6, pops);
      case 'blackhead': return this.knock('plip', 0.85, extractionPitch(item), 0.6, pops);
      case 'ingrown': return this.knock('pluck', 0.8, 0.8, 0.4, pops);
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

  opened(): void {
    this.play('tick', 0.7, 1.15);
    this.play('tick', 0.5, 0.8, 0.055);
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
