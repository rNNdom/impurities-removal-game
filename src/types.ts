export interface Point {
  x: number;
  y: number;
}

export interface Ellipse extends Point {
  rx: number;
  ry: number;
}

export type Kind =
  | 'blackhead'
  | 'pimple'
  | 'ingrown'
  | 'beard'
  | 'mustache'
  | 'brow'
  | 'nose'
  | 'ear'
  /** Dried discharge along the lashes, and grime on the eyelids. */
  | 'crust'
  | 'grime'
  | 'dust'
  | 'hydration'
  /** Hides inside a fold of skin that has to be opened. */
  | 'sebum'
  /** Sebum so old that it has set hard, like a tonsil stone: it cannot be scraped, only pulled out. */
  | 'stone'
  /** Things the client had lost on themselves. */
  | 'comb'
  | 'monocle'
  | 'bell'
  /** Fungi: pores full of spores, that pop, and mushrooms with their root. */
  | 'spore'
  | 'shroom'
  /** A pimple the size of an eye. Works like one. */
  | 'boil'
  /** What the mouth on the cheek had swallowed. */
  | 'duck'
  /** The eyebrows themselves: can be shaved off, but never count towards the goal. */
  | 'browcore';

/** Has to be opened with the needle and squeezed. */
export const isPimple = (kind: Kind): boolean => kind === 'pimple' || kind === 'boil';

export type GoalKind = Exclude<Kind, 'browcore'>;

export interface Item extends Point {
  id: number;
  kind: Kind;
  /** Visual radius, or length for hairs, in world units. */
  r: number;
  /** Direction for hairs, rotation for everything else. */
  angle: number;
  /** Per-item value in [0, 1) that drives its visual variation. */
  seed: number;
  /** 1 = untouched, 0 = cleaned. */
  hp: number;
  /** Preparation: 1 = hair covered in foam, ready to shave. */
  prep: number;
  /** Pimples and ingrown hairs must be opened with the needle first. */
  open: boolean;
  /** Set on the one or two special finds of a visit. */
  rare?: Rare;
}

/** Special finds. Each one is an oversized relative of an ordinary kind and is cleaned with the same tools. */
export type RareId = 'giant' | 'endless' | 'volcano' | 'fossil' | 'antenna';

export interface Rare {
  id: RareId;
  /** The golden version: same thing, much harder to come across. */
  golden: boolean;
  /** How big it turned out, in tenths of a millimetre, for the album record. */
  size: number;
}

export type ToolId =
  | 'brush'
  | 'gauze'
  | 'foam'
  | 'razor'
  | 'trimmer'
  | 'needle'
  | 'tweezers'
  | 'fingers'
  | 'extractor'
  | 'vacuum'
  | 'strip'
  | 'roller'
  | 'cream'
  | 'clamp'
  | 'scraper';
