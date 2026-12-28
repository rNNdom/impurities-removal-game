import type { ToolId } from './types';

/**
 * Shapes shared by the client, shop and interface code of stage 1. Agreed before the work was split:
 * changing one means telling whoever uses it.
 */
export type ClientId = 'nico' | 'marta' | 'tomas' | 'anselmo' | 'don-popi';

/** Upgrades change how a tool plays, not just how fast it is. */
export type UpgradeId = 'vacuum-double' | 'tweezers-firm' | 'strip-deep' | 'razor-wide';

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
}

export interface Payment {
  base: number;
  tip: number;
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
}

/** Everything the lobby shows, already worked out: the interface holds no game rules. */
export interface HubView {
  coins: number;
  clients: ClientCard[];
  shop: ShopCard[];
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
  /** This client has an unfinished visit. */
  inProgress: boolean;
  /** Image URL of the face, if there is one. */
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

export interface HubHandlers {
  onServe: (client: ClientId) => void;
  onBuy: (item: string) => void;
  onSound: () => void;
}

export interface Hub {
  show: (view: HubView) => void;
  /** Redraws while visible, e.g. after a purchase. */
  update: (view: HubView) => void;
  hide: () => void;
}
