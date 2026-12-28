import { CLIENTS } from './clients';
import { newCollection, readCollection } from './collection';
import { newDecor, readDecor } from './decor';
import type { Profile, Receipt } from './contracts';
import { SHOP, STARTER_TOOLS } from './economy';
import { TOOLS } from './tools';

const PROFILE_KEY = 'popina:profile';
const PROFILE_VERSION = 1;

const ALL_TOOLS = TOOLS.map((t) => t.id);
const ALL_UPGRADES = SHOP.flatMap((i) => i.upgrades);

export const newProfile = (): Profile => ({
  version: PROFILE_VERSION,
  coins: 0,
  tools: [...STARTER_TOOLS],
  upgrades: [],
  visits: {},
  veteran: false,
  receipts: [],
  collection: newCollection(),
  decor: newDecor(),
});

/** For whoever was already playing before the shop existed: they keep every tool they had, and nobody is off limits. */
export const veteranProfile = (): Profile => ({ ...newProfile(), tools: [...ALL_TOOLS], veteran: true });

const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function readReceipt(saved: Receipt | null | undefined): Receipt | null {
  if (typeof saved?.visit !== 'string' || ![1, 2, 3].includes(saved.stars) || !count(saved.damage)) return null;
  const { base, tip, finds, combo, total } = saved.payment ?? {};
  if (![base, tip, total].every(count)) return null;
  return { visit: saved.visit, stars: saved.stars, damage: saved.damage, payment: { base, tip, ...(count(finds) && { finds }), ...(count(combo) && { combo }), total } };
}

/** Whether something was stored, even if it can no longer be read. */
export function hasProfile(): boolean {
  try {
    return localStorage.getItem(PROFILE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Null when there is no profile or it makes no sense. Unknown ids and odd visits are only dropped:
 * not worth losing the coins over.
 */
export function loadProfile(): Profile | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null') as Profile | null;
    if (!saved || saved.version !== PROFILE_VERSION || !count(saved.coins)) return null;
    if (!Array.isArray(saved.tools) || !Array.isArray(saved.upgrades)) return null;
    const visits: Profile['visits'] = {};
    for (const { id } of CLIENTS) {
      const visit = saved.visits?.[id];
      if (visit && count(visit.count) && visit.count > 0 && [1, 2, 3].includes(visit.bestStars))
        visits[id] = { count: visit.count, bestStars: visit.bestStars };
    }
    return {
      version: PROFILE_VERSION,
      coins: saved.coins,
      // The starter set is always there, so nobody can get stuck.
      tools: ALL_TOOLS.filter((t) => STARTER_TOOLS.includes(t) || saved.tools.includes(t)),
      upgrades: ALL_UPGRADES.filter((u) => saved.upgrades.includes(u)),
      visits,
      veteran: saved.veteran === true,
      receipts: Array.isArray(saved.receipts) ? saved.receipts.map(readReceipt).filter((r) => r !== null) : [],
      // Profiles from before it existed start with an empty one
      collection: readCollection(saved.collection),
      decor: readDecor(saved.decor),
    };
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses to store (private mode, quota, blocked). */
export function saveProfile(profile: Profile): boolean {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
