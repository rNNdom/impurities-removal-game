import type { Character } from './character';
import type { Stars, UpgradeId } from './contracts';
import { generateItems } from './generate';
import { clamp, distance, distanceToSegment, lerp } from './geometry';
import { isUnderStrip, stripPosition } from './strip';
import { TECHNIQUES, type Technique, type Tool } from './tools';
import type { GoalKind, Item, Kind, Point, ToolId } from './types';

/** Skin can only be hydrated once nothing dirty remains this close to it. */
const HYDRATION_CLEARANCE = 30;
/** Plane units per second above which the razor skips hairs. */
const RAZOR_MAX_SPEED = 1500;
/** The eye area wants slower strokes still. */
const GAUZE_MAX_SPEED = 1100;
/** Blackheads this close to the one being squeezed come out with it. */
const SQUEEZE_REACH = 9.5;
/** How far the second nozzle of the vacuum gets. */
const DOUBLE_REACH = 36;
/** Hairs that fill the razor up. */
const RAZOR_CAPACITY = 60;
/** Share of a target that comes out when its preparation was skipped. */
const UNPREPARED_LIMIT = 0.3;

export interface Tally {
  done: number;
  total: number;
}

export interface Sore extends Point {
  level: number;
}

export interface Snapshot {
  hp: number[];
  prep: number[];
  open: number[];
  sores: Sore[];
  damage: number;
}

export type Problem = 'dry' | 'clogged' | 'grain' | 'fast' | 'rough' | 'dirty' | 'empty';

export interface PaintResult {
  touched: Item[];
  problem?: Problem;
}

export const isDeep = (i: Item) => i.kind === 'blackhead' && i.seed > 0.5;

export interface Diagnosis {
  title: string;
  advice: string;
  tool: ToolId;
}

/**
 * What this item is and what it needs right now. The single source for hints and tool suggestions.
 * Given the tools the player owns, it picks among the alternatives one they have.
 */
export function diagnose(i: Item, owned?: readonly ToolId[]): Diagnosis {
  const has = (tool: ToolId) => !owned || owned.includes(tool);
  switch (i.kind) {
    case 'dust':
      return { title: 'Polvo', advice: 'Bárrelo con la brocha', tool: 'brush' };
    case 'crust':
      return { title: 'Lagaña', advice: 'Límpiala con la gasa', tool: 'gauze' };
    case 'grime':
      return { title: 'Suciedad en el ojo', advice: 'Límpiala con la gasa', tool: 'gauze' };
    case 'beard':
    case 'mustache':
    case 'browcore':
      return i.prep < 1
        ? { title: 'Pelo seco', advice: 'Cúbrelo con espuma', tool: 'foam' }
        : { title: 'Pelo con espuma', advice: 'Afeita hacia abajo', tool: 'razor' };
    case 'brow':
      return { title: 'Pelo suelto', advice: 'Sácalo con las pinzas', tool: 'tweezers' };
    case 'nose':
    case 'ear':
      return has('trimmer')
        ? { title: 'Pelo rebelde', advice: 'Usa el recortador', tool: 'trimmer' }
        : { title: 'Pelo rebelde', advice: 'Sácalo con las pinzas', tool: 'tweezers' };
    case 'ingrown':
      return i.open
        ? { title: 'Pelo liberado', advice: 'Tira despacio con las pinzas', tool: 'tweezers' }
        : { title: 'Pelo encarnado', advice: 'Libéralo con la aguja', tool: 'needle' };
    case 'pimple':
      return i.open
        ? { title: 'Espinilla abierta', advice: 'Aprieta con los dedos', tool: 'fingers' }
        : { title: 'Espinilla cerrada', advice: 'Ábrela con la aguja', tool: 'needle' };
    case 'blackhead':
      return {
        title: isDeep(i) ? 'Punto negro profundo' : 'Punto negro superficial',
        advice: has('vacuum') ? 'Aspíralo o apriétalo' : has('extractor') ? 'Usa el extractor o los dedos' : 'Apriétalo con los dedos',
        tool: (isDeep(i) ? (['extractor', 'vacuum'] as const) : (['vacuum', 'extractor'] as const)).find(has) ?? 'fingers',
      };
    case 'hydration':
      return { title: 'Piel seca', advice: 'Extiende crema', tool: 'cream' };
  }
}

/** Cleaning rules and state. Knows nothing about the DOM, 3D scene or input. */
export class Game {
  readonly items: Item[];
  sores: Sore[] = [];
  /** Times the skin was hurt. Drives the final rating. */
  damage = 0;
  /** How full of residue each washable tool is, 0-1. */
  readonly clog = { razor: 0, gauze: 0 };
  private creamLeft = 0;

  onClean: (item: Item, tool: ToolId) => void = () => {};
  onHurt: (at: Point) => void = () => {};

  constructor(
    readonly character: Character,
    readonly seed: number,
    snapshot?: Snapshot,
    /** Can be replaced mid-visit, e.g. after a purchase. */
    public upgrades: ReadonlySet<UpgradeId> = new Set(),
  ) {
    this.items = generateItems(character, seed);
    if (!snapshot || snapshot.hp.length !== this.items.length) return;
    this.items.forEach((item, i) => {
      item.hp = clamp(snapshot.hp[i], 0, 1);
      item.prep = clamp(snapshot.prep[i] ?? 0, 0, 1);
      item.open = snapshot.open[i] === 1;
    });
    this.sores = snapshot.sores.map((s) => ({ ...s }));
    this.damage = snapshot.damage;
  }

  snapshot(): Snapshot {
    const up = (v: number) => Math.ceil(v * 100) / 100; // never rounds a pending item to clean
    return {
      hp: this.items.map((i) => up(i.hp)),
      prep: this.items.map((i) => Math.floor(i.prep * 100) / 100),
      open: this.items.map((i) => (i.open ? 1 : 0)),
      sores: this.sores.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), level: up(s.level) })),
      damage: this.damage,
    };
  }

  tally(kind?: GoalKind): Tally {
    let done = 0;
    let total = 0;
    for (const item of this.items) {
      if (kind ? item.kind !== kind : item.kind === 'browcore') continue;
      total++;
      if (item.hp <= 0) done++;
    }
    return { done, total };
  }

  get finished(): boolean {
    return this.items.every((i) => i.hp <= 0 || i.kind === 'browcore');
  }

  get started(): boolean {
    return this.items.some((i) => i.hp < 1 || i.prep > 0 || i.open);
  }

  /** 1 to 3 stars, depending on how gently the skin was treated. */
  get stars(): Stars {
    return this.damage <= 6 ? 3 : this.damage <= 18 ? 2 : 1;
  }

  nearest(p: Point, radius: number, kinds: (kind: Kind, item: Item) => boolean): Item | null {
    let best: Item | null = null;
    let bestDistance = radius;
    for (const item of this.items) {
      if (item.hp <= 0 || !kinds(item.kind, item)) continue;
      const d = hitDistance(item, p, p);
      if (d <= bestDistance) {
        best = item;
        bestDistance = d;
      }
    }
    return best;
  }

  clean(item: Item, tool: ToolId): void {
    if (item.hp <= 0) return;
    item.hp = 0;
    this.onClean(item, tool);
  }

  hurt(at: Point, amount = 0.6): void {
    this.damage++;
    const near = this.sores.find((s) => distance(s, at) < 26);
    if (near) near.level = Math.min(1, near.level + amount);
    else this.sores.push({ x: at.x, y: at.y, level: Math.min(1, amount) });
    this.onHurt(at);
  }

  private within(kinds: Kind[], a: Point, b: Point, radius: number): Item[] {
    return this.items.filter(
      (i) => i.hp > 0 && kinds.includes(i.kind) && hitDistance(i, a, b) <= radius,
    );
  }

  /** A new press: takes a fresh dab of cream. */
  beginPaint(): void {
    this.creamLeft = 1;
  }

  rinse(tool: ToolId): void {
    if (tool === 'razor' || tool === 'gauze') this.clog[tool] = 0;
  }

  get cream(): number {
    return this.creamLeft;
  }

  /** Area of effect of a tool, upgrades included. */
  radiusOf(tool: Tool): number {
    return tool.id === 'razor' && this.upgrades.has('razor-wide') ? tool.radius * 1.5 : tool.radius;
  }

  /** Applies a paint tool from a to b during dt seconds. */
  paint(tool: Tool, a: Point, b: Point, dt: number, radius = this.radiusOf(tool)): PaintResult {
    const travel = Math.min(distance(a, b), radius * 2);
    switch (tool.id) {
      case 'foam': return this.cover(a, b, radius);
      case 'razor': return this.shave(a, b, dt, radius);
      case 'gauze': return this.wipe(a, b, travel, dt, radius);
      case 'cream': return this.moisturise(a, b, travel, radius);
      case 'roller': return this.cool(a, b, travel, radius);
      case 'brush': {
        const touched = this.within(['dust'], a, b, radius);
        for (const i of touched) this.wear(i, travel / 130, 'brush');
        return { touched };
      }
      case 'trimmer': {
        const touched = this.within(['nose', 'ear'], a, b, radius);
        for (const i of touched) this.wear(i, dt * 6, 'trimmer');
        return { touched };
      }
      default: return { touched: [] };
    }
  }

  private wear(item: Item, amount: number, tool: ToolId): void {
    if (item.hp - amount <= 0.001) this.clean(item, tool);
    else item.hp -= amount;
  }

  private cover(a: Point, b: Point, radius: number): PaintResult {
    const touched = this.within(['beard', 'mustache'], a, b, radius).filter((i) => i.prep < 1);
    for (const i of touched) i.prep = 1;
    return { touched };
  }

  private shave(a: Point, b: Point, dt: number, radius: number): PaintResult {
    const length = distance(a, b);
    if (length < 0.5) return { touched: [] };
    const hairs = this.within(['beard', 'mustache', 'browcore'], a, b, radius);
    if (!hairs.length) return { touched: [] };
    if (this.clog.razor >= 1) return { touched: [], problem: 'clogged' };
    // Eyebrows are thin enough to go without foam. That is the player's own problem.
    const ready = hairs.filter((i) => i.prep >= 1 || i.kind === 'browcore');
    if (!ready.length) return { touched: [], problem: 'dry' };
    if (length / Math.max(dt, 0.001) > RAZOR_MAX_SPEED) return { touched: [], problem: 'fast' };
    const against = (b.y - a.y) / length < -0.6;
    const capacity = RAZOR_CAPACITY * (this.upgrades.has('razor-wide') ? 2 : 1);
    for (const i of ready) {
      this.clog.razor = Math.min(1, this.clog.razor + 1 / capacity);
      this.clean(i, 'razor');
    }
    return { touched: ready, problem: against ? 'grain' : undefined };
  }

  private wipe(a: Point, b: Point, travel: number, dt: number, radius: number): PaintResult {
    const items = this.within(['crust', 'grime'], a, b, radius);
    if (!items.length) return { touched: [] };
    if (this.clog.gauze >= 1) return { touched: [], problem: 'clogged' };
    if (travel / Math.max(dt, 0.001) > GAUZE_MAX_SPEED) return { touched: [], problem: 'rough' };
    for (const i of items) {
      const amount = travel / (i.kind === 'crust' ? 130 : 90);
      this.clog.gauze = Math.min(1, this.clog.gauze + Math.min(amount, i.hp) / 18);
      this.wear(i, amount, 'gauze');
    }
    return { touched: items };
  }

  private moisturise(a: Point, b: Point, travel: number, radius: number): PaintResult {
    const spots = this.within(['hydration'], a, b, radius);
    this.soothe(a, b, radius, travel / 500);
    if (this.creamLeft <= 0) return { touched: [], problem: spots.length ? 'empty' : undefined };
    this.creamLeft = Math.max(0, this.creamLeft - travel / 620);
    const touched = spots.filter((i) => this.isClear(i));
    for (const i of touched) this.wear(i, travel / 75, 'cream');
    return { touched, problem: spots.length && !touched.length ? 'dirty' : undefined };
  }

  private cool(a: Point, b: Point, travel: number, radius: number): PaintResult {
    this.soothe(a, b, radius, travel / 220);
    return { touched: [] };
  }

  private soothe(a: Point, b: Point, radius: number, amount: number): void {
    for (const s of this.sores) if (distanceToSegment(s, a, b) <= radius) s.level -= amount;
    this.sores = this.sores.filter((s) => s.level > 0.02);
  }

  private isClear(spot: Item): boolean {
    return !this.items.some(
      (i) =>
        i.hp > 0 &&
        i.kind !== 'hydration' &&
        i.kind !== 'browcore' &&
        distance(i, spot) < HYDRATION_CLEARANCE + (i.kind === 'dust' ? i.r * 0.5 : 0),
    );
  }

  /**
   * What the strip pulls out once peeled this far. Whatever would finish the visit waits until the strip
   * is completely off: only then is it known whether it was torn too fast.
   */
  stripReleases(at: Point, direction: number, peel: number): Item[] {
    const out = this.stripCatch(at).filter((i) => stripPosition(i, at, direction) <= peel);
    const { done, total } = this.tally();
    return peel < 1 && done + out.length === total ? out.slice(1) : out;
  }

  /** Blackheads a pore strip placed here would take: only shallow ones, unless it is the deep strip. */
  stripCatch(at: Point): Item[] {
    const deep = this.upgrades.has('strip-deep');
    return this.items.filter((i) => i.hp > 0 && i.kind === 'blackhead' && isUnderStrip(i, at) && (deep || !isDeep(i)));
  }
}

/** Vacuum force after holding for some seconds: climbs quickly to a useful level, then creeps towards too much. */
export const suction = (seconds: number) =>
  seconds < 0.35 ? (seconds / 0.35) * 0.5 : Math.min(1.1, 0.5 + (seconds - 0.35) * 0.3);

export type GripEvent = 'none' | 'moving' | 'opened' | 'out' | 'hurt' | 'snapped';

/**
 * One tool locked on one target. The player only controls `force`; inside the right band the
 * target gives way, above it the skin gets hurt or the hair snaps. The band drops as the
 * target loosens, so holding a constant force stops working and the player has to ease off.
 */
export class Grip {
  readonly technique: Technique;
  /** Progress of `open` techniques; `clean` ones store it in the item's hp. */
  private opening = 0;
  private strain = 0;
  private clock = 0;
  /** Neighbours that come out along with the target. */
  readonly companions: Item[];

  constructor(
    private readonly game: Game,
    readonly tool: Tool,
    readonly item: Item,
  ) {
    this.technique = TECHNIQUES[tool.id]![item.kind]!;
    this.companions = this.findCompanions();
  }

  private findCompanions(): Item[] {
    const { game, tool, item } = this;
    if (item.kind !== 'blackhead') return [];
    const isOther = (kind: Kind, i: Item) => i !== item && kind === 'blackhead';
    if (tool.id === 'fingers')
      return game.items.filter((i) => isOther(i.kind, i) && i.hp > 0 && distance(i, item) <= SQUEEZE_REACH);
    if (tool.id !== 'vacuum' || !game.upgrades.has('vacuum-double')) return [];
    const second = game.nearest(item, DOUBLE_REACH, isOther);
    return second ? [second] : [];
  }

  /** Small ones give in sooner. */
  private get seconds(): number {
    const { kind, r } = this.item;
    const size = kind === 'blackhead' ? lerp(0.45, 1.1, (r - 1.8) / 2.2) : kind === 'pimple' ? lerp(0.6, 1, (r - 5) / 4) : 1;
    return this.technique.seconds * size;
  }

  get progress(): number {
    return this.technique.effect === 'open' ? this.opening : 1 - this.item.hp;
  }

  /** Something still needs doing before this can finish. */
  get unprepared(): boolean {
    const { item, tool } = this;
    if (item.kind === 'pimple') return tool.id !== 'needle' && !item.open;
    return item.kind === 'ingrown' && tool.id === 'tweezers' && !item.open;
  }

  /** Nothing left for this tool to do here. */
  get redundant(): boolean {
    return this.technique.effect === 'open' && this.item.open;
  }

  get stuck(): boolean {
    return this.unprepared && this.progress >= UNPREPARED_LIMIT;
  }

  get band(): [number, number] {
    const { center, width, effect } = this.technique;
    const personal = (((this.item.seed * 7.3) % 1) - 0.5) * 0.14;
    const loosening = effect === 'clean' && this.technique.seconds > 1 ? this.progress * 0.2 : 0;
    const middle = center + personal - loosening;
    return [middle - width / 2, middle + width / 2];
  }

  step(force: number, dt: number): GripEvent {
    const [low, high] = this.band;
    this.clock += dt;
    if (force > high) {
      if (this.tool.id === 'tweezers' && this.game.upgrades.has('tweezers-firm')) return 'none';
      this.strain += dt * (1.2 + (force - high) * 6);
      if (this.strain >= 1) {
        this.strain = -2; // time to react before it hurts again
        this.game.hurt(this.item, this.technique.excess === 'snap' ? 0.35 : 0.65);
        if (this.technique.excess === 'snap') {
          this.item.hp = 1;
          return 'snapped';
        }
        return 'hurt';
      }
      return 'none';
    }
    this.strain = Math.max(0, this.strain - dt * 2);
    if (force < low || this.stuck) return 'none';

    // Stick-slip: it gives way in little spurts instead of at a constant speed.
    const spurt = 1 + 0.75 * Math.sin(this.clock * 11 + this.item.seed * 20);
    const amount = (dt / this.seconds) * spurt;
    if (this.technique.effect === 'open') {
      this.opening = Math.min(1, this.opening + amount);
      if (this.stuck || this.opening < 1) return 'moving';
      this.item.open = true;
      return 'opened';
    }
    const floor = this.unprepared ? 1 - UNPREPARED_LIMIT : 0;
    const hp = Math.max(floor, this.item.hp - amount);
    if (hp <= 0.001) {
      this.game.clean(this.item, this.tool.id);
      for (const i of this.companions) this.game.clean(i, this.tool.id);
      return 'out';
    }
    this.item.hp = hp;
    for (const i of this.companions) i.hp = Math.min(i.hp, hp);
    return 'moving';
  }
}

const HAIRS: ReadonlySet<Kind> = new Set<Kind>(['beard', 'mustache', 'brow', 'browcore', 'nose', 'ear']);
export const isHair = (kind: Kind) => HAIRS.has(kind);

/**
 * Distance from an item to a stroke. Hairs can be caught by the strand or by the root: along the
 * jaw the strand hangs outside the face, where the pointer cannot go.
 */
function hitDistance(item: Item, a: Point, b: Point): number {
  const root = distanceToSegment(item, a, b);
  return isHair(item.kind) ? Math.min(root, distanceToSegment(anchor(item), a, b)) : root;
}

/** Visible middle of a hair, or the centre of anything else. */
export function anchor(item: Item): Point {
  if (!isHair(item.kind)) return item;
  return { x: item.x + Math.cos(item.angle) * item.r * 0.4, y: item.y + Math.sin(item.angle) * item.r * 0.4 };
}
