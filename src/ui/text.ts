import type { ClientCard, HubView } from '../contracts';

/** Thin non-breaking spaces group thousands: dots and commas mean different things across Spanish-speaking countries. */
export function formatCoins(coins: number): string {
  return String(Math.round(coins)).replace(/\B(?=(\d{3})+$)/g, '\u202f');
}

export const coinsLabel = (coins: number) => `${formatCoins(coins)} ${coins === 1 ? 'moneda' : 'monedas'}`;

const all = new Intl.ListFormat('es', { type: 'conjunction' });
const any = new Intl.ListFormat('es', { type: 'disjunction' });
export const joinNames = (names: string[]) => all.format(names);
export const joinOptions = (names: string[]) => any.format(names);

export interface Changes {
  /** Ids of the items bought between two views. */
  bought: string[];
  /** What to announce, or null when nothing was bought. */
  message: string | null;
  /** Clients who have come because of it. */
  arrived?: ClientCard[];
}

/** What a new piece of decoration achieved. Moving around what is owned already is not announced. */
export function decorChanges(before: HubView, after: HubView): Changes {
  const owned = ({ decor }: HubView) => decor.filter((d) => d.state === 'placed' || d.state === 'stored');
  const had = new Set(owned(before).map((d) => d.id));
  const pieces = owned(after).filter((d) => !had.has(d.id));
  if (!pieces.length) return { bought: [], message: null };
  const away = new Set(before.clients.filter((c) => c.away).map((c) => c.id));
  const arrived = after.clients.filter((c) => away.has(c.id) && !c.away);
  return {
    bought: pieces.map((d) => d.id),
    message: `¡${joinNames(pieces.map((d) => d.name))} en tu local!`,
    arrived,
  };
}

/** Works out what a purchase achieved by comparing what the lobby showed before and after. */
export function purchaseChanges(before: HubView, after: HubView): Changes {
  const owned = new Set(before.shop.filter((i) => i.state === 'owned').map((i) => i.id));
  const items = after.shop.filter((i) => i.state === 'owned' && !owned.has(i.id));
  if (!items.length) return { bought: [], message: null };

  const blocked = new Set(before.clients.filter((c) => c.missing.length).map((c) => c.id));
  const unlocked = after.clients.filter((c) => blocked.has(c.id) && !c.missing.length && !c.waitingFor.length);
  return {
    bought: items.map((i) => i.id),
    message: `¡${joinNames(items.map((i) => i.name))} en tu bandeja!` +
      (unlocked.length ? ` Ya puedes atender a ${joinNames(unlocked.map((c) => c.name))}.` : ''),
  };
}
