import type { Character } from './character';
import { comboState, cut, extend } from './combo';
import type { ComboState, Stars, UpgradeId } from './contracts';
import { generateItems } from './generate';
import { clamp, distance, distanceToSegment, lerp } from './geometry';
import { isTucked, type Hideout } from './hideout';
import { Lid } from './lid';
import { MAW, Maw, Pouch, Pouches } from './pouch';
import { phaseEnd, phaseOf, rareById, type RarePhase, type RareTechnique } from './rares';
import { isUnderStrip, stripPosition } from './strip';
import { nozzlesOf, TECHNIQUES, type Technique, type Tool } from './tools';
import { isPimple, type GoalKind, type Item, type Kind, type Point, type RareId, type ToolId } from './types';

/** Skin can only be hydrated once nothing dirty remains this close to it. */
const HYDRATION_CLEARANCE = 30;
/** Plane units per second above which the razor skips hairs. */
const RAZOR_MAX_SPEED = 1500;
/** The eye area wants slower strokes still. */
const GAUZE_MAX_SPEED = 1100;
/** Strokes it takes to wear down the fossil, in plane units. */
const FOSSIL_TRAVEL = 500;
/** Blackheads this close to the one being squeezed come out with it. */
const SQUEEZE_REACH = 9.5;
/** How far the other nozzles of the vacuum get. */
const DOUBLE_REACH = 36;
/** How much farther everything of the vacuum reaches with the wide nozzle. */
const WIDE_NOZZLE = 1.6;
/** Seconds between two pores that burst. */
const POP_REST = 0.055;
/** Hairs that fill the razor up. */
const RAZOR_CAPACITY = 60;
/** Force below which the player has let go between two phases. */
export const LET_GO = 0.3;

export interface Tally {
  done: number;
  total: number;
}

export interface Sore extends Point {
  level: number;
}

/** Progress of a special find. */
export interface FindState {
  id: RareId;
  hp: number;
  open: boolean;
}

export interface Snapshot {
  /** One per ordinary item, exactly as before there were special finds. */
  hp: number[];
  prep: number[];
  open: number[];
  sores: Sore[];
  damage: number;
  /** Absent in visits from before there were special finds, which go on without them. */
  finds?: FindState[];
  combo?: { count: number; best: number };
}

export type Problem = 'dry' | 'clogged' | 'grain' | 'fast' | 'rough' | 'dirty' | 'empty' | 'shut';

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
      return { title: 'Pelo encarnado', advice: 'Tira despacio con las pinzas', tool: 'tweezers' };
    case 'boil':
      return { title: 'Forúnculo', advice: 'Aprieta con los dedos, sin prisa: hay para rato', tool: 'fingers' };
    case 'pimple':
      return has('extractor')
        ? { title: 'Espinilla', advice: 'Apriétala con los dedos o sácala con el extractor', tool: has('fingers') ? 'fingers' : 'extractor' }
        : { title: 'Espinilla', advice: 'Apriétala con los dedos', tool: 'fingers' };
    case 'blackhead':
      return {
        title: isDeep(i) ? 'Punto negro profundo' : 'Punto negro superficial',
        advice: has('vacuum') ? 'Aspíralo o apriétalo' : has('extractor') ? 'Usa el extractor o los dedos' : 'Apriétalo con los dedos',
        tool: (isDeep(i) ? (['extractor', 'vacuum'] as const) : (['vacuum', 'extractor'] as const)).find(has) ?? 'fingers',
      };
    case 'hydration':
      return { title: 'Piel seca', advice: 'Extiende crema', tool: 'cream' };
    case 'sebum':
      return { title: 'Sebo escondido', advice: 'Ábrelo, sujétalo con una tenaza y límpialo con la gasa', tool: 'gauze' };
    case 'stone':
      return { title: 'Piedra de sebo', advice: 'Está dura como un tonsilolito: tira de ella con las pinzas', tool: 'tweezers' };
    case 'comb':
      return { title: 'Una peineta', advice: 'Levanta la peluca y tira de ella con las pinzas', tool: 'tweezers' };
    case 'spore':
      return { title: 'Poro con esporas', advice: 'Pasa el dedo por encima: revientan uno tras otro', tool: 'fingers' };
    case 'shroom':
      return { title: 'Hongo con raíz', advice: 'Arráncalo entero con las pinzas', tool: 'tweezers' };
    case 'duck':
      return { title: 'Algo que se tragó', advice: 'Sujeta la boca con una tenaza y tira con las pinzas', tool: 'tweezers' };
    case 'bell':
      return { title: 'Un cencerro', advice: 'Abre el pliegue y tira de él con las pinzas', tool: 'tweezers' };
    case 'monocle':
      return { title: 'Monóculo incrustado', advice: 'Desencájalo con las pinzas', tool: 'tweezers' };
    case 'food':
      return has('gauze')
        ? { title: 'Restos de comida', advice: 'Límpialos con la gasa o sácalos con las pinzas', tool: 'gauze' }
        : { title: 'Restos de comida', advice: 'Sácalos con las pinzas', tool: 'tweezers' };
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
  combo: ComboState = comboState();
  /** Only for those who have one. It is shut every time they sit down. */
  readonly hideout: Hideout | null;
  private creamLeft = 0;
  /** Seconds until the next pore may burst. */
  private popRest = 0;
  /** Taken by the strip that is coming off. */
  private onStrip = 0;

  onClean: (item: Item, tool: ToolId) => void = () => {};
  /** A special find gave in up to the end of a phase, counted from 0. The last one is announced by `onClean` instead. */
  onPhase: (item: Item, phase: number, tool: ToolId) => void = () => {};
  /** The run grew or was broken. Runs before the `onClean` or `onHurt` that caused it. */
  onCombo: (combo: ComboState) => void = () => {};
  onHurt: (at: Point) => void = () => {};

  constructor(
    readonly character: Character,
    readonly seed: number,
    snapshot?: Snapshot,
    /** Can be replaced mid-visit, e.g. after a purchase. */
    public upgrades: ReadonlySet<UpgradeId> = new Set(),
    /** Whether the face hides special finds. A restored visit keeps whatever it had. */
    finds = true,
  ) {
    const hideout = character.sculpture?.hideout;
    this.hideout = !hideout ? null : hideout === 'lid' ? new Lid() : Array.isArray(hideout) ? new Pouches(hideout)
      : hideout === MAW ? new Maw(MAW) : new Pouch(hideout);
    this.items = generateItems(character, seed, snapshot ? !!snapshot.finds : finds);
    // Nothing has to be opened before it is squeezed or pulled any more
    for (const item of this.items) if (isPimple(item.kind) || item.kind === 'ingrown') item.open = true;
    // What a face gained since the visit was saved comes after the rest, and is still all there
    const ordinary = this.items.filter((i) => !i.rare).slice(0, snapshot?.hp.length);
    if (!snapshot || snapshot.hp.length !== ordinary.length) return;
    ordinary.forEach((item, i) => {
      item.hp = clamp(snapshot.hp[i], 0, 1);
      item.prep = clamp(snapshot.prep[i] ?? 0, 0, 1);
      item.open ||= snapshot.open[i] === 1;
    });
    this.sores = snapshot.sores.map((s) => ({ ...s }));
    this.damage = snapshot.damage;
    this.finds.forEach((item, i) => {
      const saved = snapshot.finds?.[i];
      if (saved?.id !== item.rare!.id) return;
      item.hp = clamp(saved.hp, 0, 1);
      item.open ||= saved.open;
    });
    this.combo = comboState(snapshot.combo?.count, snapshot.combo?.best);
  }

  /** The special finds, taken out or not. */
  get finds(): Item[] {
    return this.items.filter((i) => i.rare);
  }

  /** The same face as it came in. */
  untouched(): Game {
    return new Game(this.character, this.seed, undefined, this.upgrades, this.finds.length > 0);
  }

  snapshot(): Snapshot {
    const up = (v: number) => Math.ceil(v * 100) / 100; // never rounds a pending item to clean
    const ordinary = this.items.filter((i) => !i.rare);
    const { finds } = this;
    // A half peeled strip does not survive, but what it took does
    const combo = this.onStrip ? extend(this.combo) : this.combo;
    return {
      hp: ordinary.map((i) => up(i.hp)),
      prep: ordinary.map((i) => Math.floor(i.prep * 100) / 100),
      open: ordinary.map((i) => (i.open ? 1 : 0)),
      sores: this.sores.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), level: up(s.level) })),
      damage: this.damage,
      // Exact, or a phase that is over would come back unfinished
      finds: finds.length ? finds.map((i) => ({ id: i.rare!.id, hp: i.hp, open: i.open })) : undefined,
      combo: { count: combo.count, best: combo.best },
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
    return this.items.some((i) => i.hp < 1 || i.prep > 0);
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
    if (tool === 'strip') this.onStrip++;
    this.onClean(item, tool);
  }

  /** Takes something out without a scratch: one more for the run. */
  extract(item: Item, tool: ToolId): void {
    if (item.hp <= 0) return;
    this.setCombo(extend(this.combo));
    this.clean(item, tool);
  }

  private setCombo(combo: ComboState): void {
    this.combo = combo;
    this.onCombo(combo);
  }

  /** Something went wrong, but the skin is fine: only the run is lost. */
  slip(): void {
    if (this.combo.count) this.setCombo(cut(this.combo));
  }

  hurt(at: Point, amount = 0.6): void {
    this.damage++;
    if (this.combo.count) this.setCombo(cut(this.combo));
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
    if (tool.id === 'razor' && this.upgrades.has('razor-wide')) return tool.radius * 1.5;
    if (tool.id === 'vacuum' && this.upgrades.has('vacuum-wide')) return tool.radius * WIDE_NOZZLE;
    return tool.radius;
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
      case 'fingers': return this.pop(a, b, dt, radius);
      case 'brush': {
        const touched = this.within(['dust'], a, b, radius);
        for (const i of touched) this.wear(i, travel / 130, 'brush');
        return { touched };
      }
      case 'trimmer': {
        const touched = this.within(['nose', 'ear'], a, b, radius);
        for (const i of touched) this.wear(i, i.rare ? dt / rareTechnique(i, 'trimmer')!.seconds : dt * 6, 'trimmer');
        return { touched };
      }
      default: return { touched: [] };
    }
  }

  private wear(item: Item, amount: number, tool: ToolId): void {
    if (item.rare) {
      if (this.advance(item, amount, tool) === 'out') this.clean(item, tool);
    } else if (item.hp - amount <= 0.001) this.clean(item, tool);
    else item.hp -= amount;
  }

  /** Wears a special find down, never past the end of the phase it is in. */
  advance(item: Item, amount: number, tool: ToolId): 'moving' | 'phase' | 'out' {
    const { index, count } = phaseOf(item)!;
    const end = phaseEnd(index, count);
    if (item.hp - amount > end + 0.001) {
      item.hp -= amount;
      return 'moving';
    }
    if (index === count - 1) return 'out';
    item.hp = end;
    this.onPhase(item, index, tool);
    return 'phase';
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
    const found = this.within(WIPED, a, b, radius);
    // Sebum is tucked in its fold: only what is uncovered can be wiped
    const items = found.filter((i) => this.canReach(i));
    if (!items.length) return { touched: [], problem: found.length ? 'shut' : undefined };
    if (this.clog.gauze >= 1) return { touched: [], problem: 'clogged' };
    if (travel / Math.max(dt, 0.001) > GAUZE_MAX_SPEED) return { touched: [], problem: 'rough' };
    for (const i of items) {
      const amount = i.rare
        // However fast the strokes, stone takes its time
        ? Math.min(travel / FOSSIL_TRAVEL, dt / rareTechnique(i, 'gauze')!.seconds)
        : travel / WIPE_TRAVEL[i.kind as Wiped](i);
      this.clog.gauze = Math.min(1, this.clog.gauze + (Math.min(amount, i.hp) * (i.kind === 'sebum' ? 2.4 : 1)) / 18);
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

  /** Pores of spores burst under the finger one by one, however fast it goes: the rhythm is the point. */
  private pop(a: Point, b: Point, dt: number, radius: number): PaintResult {
    this.popRest = Math.max(0, this.popRest - dt);
    if (this.popRest > 0) return { touched: [] };
    const [next] = this.within(['spore'], a, b, radius).sort((p, q) => distance(p, a) - distance(q, a));
    if (!next) return { touched: [] };
    this.popRest = POP_REST;
    this.clean(next, 'fingers');
    return { touched: [next] };
  }

  /** What is tucked away has to be uncovered first. */
  canReach(item: Item): boolean {
    return !isTucked(item) || !!this.hideout?.reaches(item);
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

  /** The strip is off. Torn too fast it hurts; otherwise it counts as a single clean extraction, whatever it took. */
  endStrip(at: Point, tooFast: boolean): void {
    if (tooFast) this.hurt(at);
    else if (this.onStrip) this.setCombo(extend(this.combo));
    this.onStrip = 0;
  }

  /** Blackheads a pore strip placed here would take: only shallow ones, unless it is the deep strip. Never the giant. */
  stripCatch(at: Point): Item[] {
    const deep = this.upgrades.has('strip-deep');
    return this.items.filter((i) => i.hp > 0 && i.kind === 'blackhead' && !i.rare && isUnderStrip(i, at) && (deep || !isDeep(i)));
  }
}

/** Vacuum force after holding for some seconds: climbs quickly to a useful level, then creeps towards too much. */
export const suction = (seconds: number) =>
  seconds < 0.35 ? (seconds / 0.35) * 0.5 : Math.min(1.1, 0.5 + (seconds - 0.35) * 0.3);

const rareTechnique = (item: Item, tool: ToolId): RareTechnique | undefined => item.rare && rareById(item.rare.id).techniques[tool];

/** Travel of the gauze, in plane units, that wipes one off. Sebum is sticky: the bigger the lump, the more strokes. */
type Wiped = 'crust' | 'grime' | 'sebum' | 'food';
const WIPED: Wiped[] = ['crust', 'grime', 'sebum', 'food'];
const WIPE_TRAVEL: Record<Wiped, (i: Item) => number> = {
  crust: () => 130,
  grime: () => 90,
  sebum: (i) => 110 + i.r * 7,
  food: (i) => 60 + i.r * 6,
};

/** `phase`: a special find gave in up to the end of a phase that is not the last one. */
export type GripEvent = 'none' | 'moving' | 'sinking' | 'phase' | 'out' | 'hurt' | 'snapped';

/**
 * One tool locked on one target. The player only controls `force`; inside the right band the
 * target gives way, above it the skin gets hurt or the hair snaps. The band drops as the
 * target loosens, so holding a constant force stops working and the player has to ease off.
 * Special finds go phase by phase instead, each with its own band.
 */
export class Grip {
  readonly technique: Technique;
  private strain = 0;
  private clock = 0;
  /** Seconds left of the pause between two phases. */
  private rest = 0;
  /** The next phase waits for the player to let go. */
  private holding = false;
  /** Did not hurt so far. */
  private gentle = true;
  /** How special finds are taken out with this tool. */
  private readonly rare?: RareTechnique;
  /** Neighbours that come out along with the target. */
  readonly companions: Item[];

  constructor(
    private readonly game: Game,
    readonly tool: Tool,
    readonly item: Item,
  ) {
    this.technique = TECHNIQUES[tool.id]![item.kind]!;
    this.rare = rareTechnique(item, tool.id);
    this.companions = this.findCompanions();
  }

  private findCompanions(): Item[] {
    const { game, tool, item } = this;
    if (item.kind !== 'blackhead' || item.rare) return [];
    const isOther = (i: Item) => i !== item && i.kind === 'blackhead' && !i.rare && i.hp > 0;
    if (tool.id === 'fingers') return game.items.filter((i) => isOther(i) && distance(i, item) <= SQUEEZE_REACH);
    if (tool.id !== 'vacuum') return [];
    const reach = DOUBLE_REACH * (game.upgrades.has('vacuum-wide') ? WIDE_NOZZLE : 1);
    return game.items
      .filter((i) => isOther(i) && hitDistance(i, item, item) <= reach)
      .sort((a, b) => distance(a, item) - distance(b, item))
      .slice(0, nozzlesOf(game.upgrades) - 1);
  }

  /** The vacuum that minds its own suction: whatever the hand does, it works at the right force. */
  get automatic(): boolean {
    return this.tool.id === 'vacuum' && this.game.upgrades.has('vacuum-auto');
  }

  /** Small ones give in sooner. */
  private get seconds(): number {
    if (this.rare) return this.rare.seconds;
    const { kind, r } = this.item;
    const size = kind === 'blackhead' ? lerp(0.45, 1.1, (r - 1.8) / 2.2) : kind === 'pimple' ? lerp(0.6, 1, (r - 5) / 4) : 1; // boils take their time whatever their size
    return this.technique.seconds * size;
  }

  get progress(): number {
    return 1 - this.item.hp;
  }

  /** Where a special find is. Null for anything ordinary, and while it is only being opened. */
  get phase(): RarePhase | null {
    return this.rare ? phaseOf(this.item) : null;
  }

  /** Between two phases: `rest` passes by itself, `release` waits for the player to let go. No force hurts meanwhile. */
  get waiting(): 'rest' | 'release' | null {
    return this.holding ? 'release' : this.rest > 0 ? 'rest' : null;
  }

  get band(): [number, number] {
    const { center, width, seconds, wander = 0 } = this.technique;
    const { phase } = this;
    if (phase) {
      const { bands } = this.rare!;
      const [low, high] = bands[phase.index % bands.length];
      return [low, high];
    }
    const personal = (((this.item.seed * 7.3) % 1) - 0.5) * 0.14;
    const loosening = seconds > 1 ? this.progress * 0.2 : 0;
    // Two slow waves that never quite repeat
    const fight = wander * (0.7 * Math.sin(this.clock * 1.9 + this.item.seed * 9) + 0.3 * Math.sin(this.clock * 4.3));
    const middle = center + personal - loosening + fight;
    return [middle - width / 2, middle + width / 2];
  }

  step(force: number, dt: number): GripEvent {
    const [low, high] = this.band;
    this.clock += dt;
    if (this.automatic) force = Math.min(force, (low + high) / 2);
    if (this.waiting) {
      if (force < LET_GO) this.holding = false;
      this.rest = Math.max(0, this.rest - dt);
      return 'none';
    }
    if (force > high) {
      if (this.tool.id === 'tweezers' && this.game.upgrades.has('tweezers-firm')) return 'none';
      this.strain += dt * (1.2 + (force - high) * 6);
      if (this.strain >= 1) {
        this.strain = -2; // time to react before it hurts again
        this.gentle = false;
        this.game.hurt(this.item, this.technique.excess === 'snap' ? 0.35 : 0.65);
        if (this.technique.excess === 'snap') {
          // Of a special one, only the stretch being pulled is lost
          const { phase } = this;
          this.item.hp = phase ? phaseEnd(phase.index - 1, phase.count) : 1;
          return 'snapped';
        }
        return 'hurt';
      }
      return 'none';
    }
    this.strain = Math.max(0, this.strain - dt * 2);
    if (force < low) {
      const { sink } = this.technique;
      if (sink && !this.rare && this.item.hp < 1) {
        this.item.hp = Math.min(1, this.item.hp + sink * dt);
        return 'sinking';
      }
      return 'none';
    }

    // Stick-slip: it gives way in little spurts instead of at a constant speed.
    const spurt = 1 + 0.75 * Math.sin(this.clock * 11 + this.item.seed * 20);
    const amount = (dt / this.seconds) * spurt;
    const hp = Math.max(0, this.item.hp - amount);
    if (this.rare) {
      const { pause, letGo } = rareById(this.item.rare!.id);
      const event = this.game.advance(this.item, amount, this.tool.id);
      if (event === 'out') this.finish();
      if (event === 'phase') {
        this.rest = pause;
        this.holding = letGo;
        this.strain = 0;
      }
      return event;
    }
    if (hp <= 0.001) {
      this.finish();
      return 'out';
    }
    this.item.hp = hp;
    for (const i of this.companions) i.hp = Math.min(i.hp, hp);
    return 'moving';
  }

  /** Only what comes out without having hurt counts for the run. */
  private finish(): void {
    for (const i of [this.item, ...this.companions])
      if (this.gentle) this.game.extract(i, this.tool.id);
      else this.game.clean(i, this.tool.id);
  }
}

const HAIRS: ReadonlySet<Kind> = new Set<Kind>(['beard', 'mustache', 'brow', 'browcore', 'nose', 'ear']);
export const isHair = (kind: Kind) => HAIRS.has(kind);

/**
 * Distance from an item to a stroke. Hairs can be caught by the strand or by the root: along the
 * jaw the strand hangs outside the face, where the pointer cannot go. Special finds are large enough
 * to be caught anywhere on them, not just near the middle.
 */
export function hitDistance(item: Item, a: Point, b: Point): number {
  const root = distanceToSegment(item, a, b);
  if (item.rare && !isHair(item.kind)) return Math.max(0, root - item.r);
  if (item.kind === 'boil') return Math.max(0, root - item.r * 0.8);
  if (item.kind === 'spore') return Math.max(0, root - item.r * 0.6);
  // By the stem or by the cap, that leans up from it
  if (item.kind === 'shroom') return Math.max(0, Math.min(root, distanceToSegment({ x: item.x, y: item.y - item.r }, a, b)) - item.r);
  // By its rim: through the middle there is an eye
  if (item.kind === 'monocle') return Math.max(0, Math.abs(root - item.r) - 12);
  if (isTucked(item)) return Math.max(0, root - item.r * 0.8);
  return isHair(item.kind) ? Math.min(root, distanceToSegment(anchor(item), a, b)) : root;
}

/** Visible middle of a hair, or the centre of anything else. */
export function anchor(item: Item): Point {
  if (!isHair(item.kind)) return item;
  return { x: item.x + Math.cos(item.angle) * item.r * 0.4, y: item.y + Math.sin(item.angle) * item.r * 0.4 };
}
