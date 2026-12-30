import type { GoalKind, RareId, ToolId } from './types';

/**
 * Shapes shared by the client, shop and interface code of stage 1. Agreed before the work was split:
 * changing one means telling whoever uses it.
 */
export type ClientId =
  | 'nico' | 'marta' | 'tomas' | 'anselmo' | 'don-popi'
  /** From far away: they only come once there is something in the place that draws them. */
  | 'zib' | 'seta' | 'vlado' | 'brontes' | 'triz';

/** Spots of the place that can be decorated. */
export type DecorSlot = 'wall' | 'sign' | 'corner' | 'light';
export type DecorId =
  | 'wall-mint' | 'wall-coral' | 'wall-wood' | 'wall-stars'
  | 'poster' | 'neon' | 'mirror'
  | 'cactus' | 'ferns' | 'aquarium'
  | 'lantern' | 'chandelier' | 'lava';

export interface DecorItem {
  id: DecorId;
  slot: DecorSlot;
  name: string;
  description: string;
  price: number;
}

/** What is up in each spot. */
export type Placed = Partial<Record<DecorSlot, DecorId>>;

/** Upgrades change how a tool plays, not just how fast it is. */
export type UpgradeId = 'vacuum-double' | 'tweezers-firm' | 'strip-deep' | 'razor-wide' | 'vacuum-wide' | 'vacuum-triple' | 'vacuum-auto';

export type Stars = 1 | 2 | 3;

export interface Client {
  id: ClientId;
  /** Id of the Character preset that provides the face. */
  characterId: string;
  name: string;
  /** Short label, e.g. "Camionera". */
  title: string;
  story: string;
  request: string;
  /** Coins for a visit with 3 stars, before the tip. */
  pay: number;
  thanks: Record<Stars, string>;
  /** Only comes in once every other client has been served at least once. */
  comesLast?: boolean;
  /** Only comes in once this piece has been bought, whether or not it is up at the moment. */
  lure?: DecorId;
  /** What is said about them before they come. */
  rumour?: string;
}

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  price: number;
  tools: ToolId[];
  upgrades: UpgradeId[];
  /** Tools that must be owned before buying it. */
  requires: ToolId[];
  /** An upgrade that must be owned before buying it. */
  after?: UpgradeId;
}

export interface Payment {
  base: number;
  tip: number;
  /** For the special finds. Absent in receipts from before they existed. */
  finds?: number;
  /** For the longest run of clean extractions. Absent in older receipts. */
  combo?: number;
  total: number;
}

/** Proof that a visit was paid for. Stored together with the coins, so that one is never saved without the other. */
export interface Receipt {
  visit: string;
  stars: Stars;
  damage: number;
  payment: Payment;
}

export interface Profile {
  version: number;
  coins: number;
  tools: ToolId[];
  upgrades: UpgradeId[];
  visits: Partial<Record<ClientId, { count: number; bestStars: Stars }>>;
  /** Was already playing before clients had to be unlocked. */
  veteran: boolean;
  /** Of the latest visits paid for, newest first. */
  receipts: Receipt[];
  collection: Collection;
  decor: { owned: DecorId[]; placed: Placed };
}

/** Everything taken out so far. Only grows. */
export interface Collection {
  /** How many of each kind ended up in the jar. */
  jar: Partial<Record<GoalKind, number>>;
  /** Special finds, by id. */
  album: Partial<Record<RareId, AlbumEntry>>;
  /** Longest run of clean extractions ever. */
  bestCombo: number;
}

export interface AlbumEntry {
  count: number;
  golden: number;
  /** Largest one, in tenths of a millimetre. */
  record: number;
}

/** A run of extractions without hurting the skin or snapping a hair. Time never breaks it. */
export interface ComboState {
  count: number;
  /** Longest of this visit. */
  best: number;
  /** Steps reached with the current run, 0 to 5. */
  tier: number;
  /** Extractions that reach the next step, or null at the top. */
  next: number | null;
}

/** Shelf of jars and album, already worked out for the interface. */
export interface CollectionView {
  /** Jars filled so far, plus the one being filled. */
  jars: JarView[];
  /** Everything ever collected. */
  total: number;
  album: AlbumCard[];
  bestCombo: number;
}

export interface JarView {
  /** 0 to 1. */
  fill: number;
  capacity: number;
  /** What is inside, most common first. Shares add up to 1. */
  contents: { kind: GoalKind; share: number }[];
}

export interface AlbumCard {
  id: RareId;
  name: string;
  /** Shown once found. */
  story: string;
  /** Shown before finding it: where it may turn up. */
  hint: string;
  found: number;
  golden: number;
  /** Ready to show, e.g. "14,2 mm". Null until found. */
  record: string | null;
}

/** Everything the lobby shows, already worked out: the interface holds no game rules. */
export interface HubView {
  coins: number;
  clients: ClientCard[];
  shop: ShopCard[];
  decor: DecorCard[];
  collection: CollectionView;
  sound: boolean;
  /** The browser refuses to store: whatever is earned from here on goes away with the page. */
  unsaved: boolean;
}

export interface ClientCard {
  id: ClientId;
  name: string;
  title: string;
  story: string;
  request: string;
  pay: number;
  visits: number;
  bestStars: Stars | null;
  /** Names of the shop articles still missing. Empty when the client can be served. */
  missing: string[];
  /** Names of whoever has to be served first. Empty for everyone who can come in already. */
  waitingFor: string[];
  /** One of those from far away. */
  stranger: boolean;
  /** Has not come yet: until then there is only a rumour to show, and neither name nor face. */
  away: boolean;
  /** Brings skin with holes, and whether they are being softened. Absent for everyone else. */
  softHoles?: boolean;
  /** This client has an unfinished visit. */
  inProgress: boolean;
  /** Address of the picture of the face, if there is one. */
  portrait?: string;
}

export interface ShopCard {
  id: string;
  name: string;
  description: string;
  price: number;
  kind: 'tool' | 'upgrade';
  state: 'owned' | 'available' | 'unaffordable' | 'locked';
  /** Why it is locked, ready to show. */
  lockedBy?: string;
  /** Tool whose icon represents it. */
  icon: ToolId;
}

export interface DecorCard extends DecorItem {
  /** `stored` is owned but not up. */
  state: 'placed' | 'stored' | 'available' | 'unaffordable';
}

export interface HubHandlers {
  onServe: (client: ClientId) => void;
  onBuy: (item: string) => void;
  /** Buys a piece, puts it up or takes it down, whichever applies. */
  onDecorate: (piece: string) => void;
  onSound: () => void;
  onSoftHoles: () => void;
}

export interface Hub {
  show: (view: HubView) => void;
  /** Redraws while visible, e.g. after a purchase. */
  update: (view: HubView) => void;
  hide: () => void;
}
