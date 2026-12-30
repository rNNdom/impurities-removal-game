import { CLIENTS } from './clients';
import type { Client, ClientId, Payment, Profile, ShopCard, ShopItem, Stars } from './contracts';
import { tierOf } from './combo';
import { toolById } from './tools';
import type { GoalKind, Rare, ToolId } from './types';

export const STARTER_TOOLS: ToolId[] = ['brush', 'gauze', 'tweezers', 'fingers'];

export const SHOP: ShopItem[] = [
  { id: 'trimmer', name: 'Recortador', price: 70, tools: ['trimmer'], upgrades: [], requires: [],
    description: 'Despeja narices y orejas en un par de pasadas.' },
  { id: 'roller', name: 'Rodillo frío', price: 60, tools: ['roller'], upgrades: [], requires: [],
    description: 'Calma la piel irritada. No recupera estrellas, pero sí la dignidad.' },
  { id: 'cream', name: 'Crema', price: 90, tools: ['cream'], upgrades: [], requires: [],
    description: 'Hidrata las zonas secas, siempre sobre piel limpia.' },
  { id: 'extractor', name: 'Extractor', price: 100, tools: ['extractor'], upgrades: [], requires: [],
    description: 'Saca puntos negros y espinillas. Más lento que los dedos, pero mucho más amable con la piel.' },
  { id: 'shaving-kit', name: 'Kit de afeitado', price: 130, tools: ['foam', 'razor'], upgrades: [], requires: [],
    description: 'Espuma y navaja para barbas y bigotes.' },
  { id: 'fold-kit', name: 'Kit de pliegues', price: 120, tools: ['clamp'], upgrades: [], requires: [],
    description: 'Dos tenazas para dejar un pliegue abierto mientras la gasa lo limpia por dentro.' },
  { id: 'strip', name: 'Tira de poros', price: 160, tools: ['strip'], upgrades: [], requires: [],
    description: 'Se pega, se seca y se lleva los puntos negros superficiales.' },
  { id: 'vacuum', name: 'Aspirador', price: 180, tools: ['vacuum'], upgrades: [], requires: [],
    description: 'Saca puntos negros de poro en poro, sin apretar.' },
  { id: 'tweezers-firm', name: 'Pinzas firmes', price: 180, tools: [], upgrades: ['tweezers-firm'], requires: ['tweezers'],
    description: 'El pelo ya no se corta aunque tires demasiado fuerte.' },
  { id: 'razor-wide', name: 'Navaja ancha', price: 220, tools: [], upgrades: ['razor-wide'], requires: ['razor'],
    description: 'Una hoja 50% más ancha que se llena a la mitad de velocidad.' },
  { id: 'strip-deep', name: 'Tira profunda', price: 300, tools: [], upgrades: ['strip-deep'], requires: ['strip'],
    description: 'La tira también saca los puntos negros profundos.' },
  { id: 'vacuum-double', name: 'Doble boquilla', price: 320, tools: [], upgrades: ['vacuum-double'], requires: ['vacuum'],
    description: 'Si hay otro punto negro cerca, el aspirador saca los dos a la vez.' },
  { id: 'vacuum-wide', name: 'Boquilla ancha', price: 360, tools: [], upgrades: ['vacuum-wide'], requires: ['vacuum'], after: 'vacuum-double',
    description: 'El aspirador alcanza los poros desde más lejos, y su segunda boquilla también.' },
  { id: 'vacuum-triple', name: 'Triple boquilla', price: 420, tools: [], upgrades: ['vacuum-triple'], requires: ['vacuum'], after: 'vacuum-double',
    description: 'Una boquilla más: saca hasta tres puntos negros a la vez.' },
  { id: 'vacuum-auto', name: 'Aspirador automático', price: 520, tools: [], upgrades: ['vacuum-auto'], requires: ['vacuum'], after: 'vacuum-double',
    description: 'Regula la succión solo: basta con pasarlo por encima, sin miedo a pasarse de fuerza.' },
];

const PAY_SHARE: Record<Stars, number> = { 1: 0.5, 2: 0.8, 3: 1 };
const TIP_SHARE = 0.2;
/** Coins for a special find. */
export const bountyOf = ({ golden }: Rare): number => (golden ? 40 : 10);
/** Share of the pay for each step reached by the longest run. */
const COMBO_SHARE = 0.05;

/**
 * `damage` is how many times the skin was hurt: the tip is only for a visit without a single one.
 * What the special finds and the longest run add does not depend on the stars.
 */
export function payFor(client: Client, stars: Stars, damage: number, extras?: { finds: Rare[]; bestCombo: number }): Payment {
  const base = Math.round(client.pay * PAY_SHARE[stars]);
  const tip = damage === 0 ? Math.round(client.pay * TIP_SHARE) : 0;
  if (!extras) return { base, tip, total: base + tip };
  const finds = extras.finds.reduce((sum, rare) => sum + bountyOf(rare), 0);
  const combo = Math.round(client.pay * COMBO_SHARE * tierOf(extras.bestCombo));
  return { base, tip, finds, combo, total: base + tip + finds + combo };
}

/** `all` tools are needed together; from `any`, one is enough. */
const NEEDS: Record<GoalKind, { all: ToolId[] } | { any: ToolId[] }> = {
  dust: { all: ['brush'] },
  crust: { all: ['gauze'] },
  grime: { all: ['gauze'] },
  beard: { all: ['foam', 'razor'] },
  mustache: { all: ['foam', 'razor'] },
  brow: { all: ['tweezers'] },
  nose: { any: ['trimmer', 'tweezers'] },
  ear: { any: ['trimmer', 'tweezers'] },
  ingrown: { all: ['tweezers'] },
  pimple: { any: ['fingers', 'extractor'] },
  blackhead: { any: ['fingers', 'extractor', 'vacuum'] },
  hydration: { all: ['cream'] },
  sebum: { all: ['clamp', 'gauze'] },
  stone: { all: ['clamp', 'tweezers'] },
  comb: { all: ['clamp', 'tweezers'] },
  monocle: { all: ['tweezers'] },
  spore: { all: ['fingers'] },
  shroom: { all: ['tweezers'] },
  boil: { all: ['fingers'] },
  duck: { all: ['clamp', 'tweezers'] },
  bell: { all: ['clamp', 'tweezers'] },
  food: { any: ['gauze', 'tweezers'] },
};

/** Infinity for tools the shop does not sell. */
const priceOf = (tool: ToolId) => Math.min(...SHOP.filter((i) => i.tools.includes(tool)).map((i) => i.price));

/** Tools still needed to clean all these kinds. When several would do, suggests only the cheapest. */
export function missingTools(kinds: GoalKind[], owned: ToolId[]): ToolId[] {
  const have = new Set(owned);
  const missing = new Set<ToolId>();
  const need = (tool: ToolId) => {
    if (!have.has(tool)) missing.add(tool);
  };
  const needs = kinds.map((kind) => NEEDS[kind]);
  for (const n of needs) if ('all' in n) n.all.forEach(need);
  // Alternatives go last: something already on the list may cover them.
  for (const n of needs)
    if ('any' in n && !n.any.some((t) => have.has(t) || missing.has(t)))
      need(n.any.reduce((best, t) => (priceOf(t) < priceOf(best) ? t : best)));
  return [...missing];
}

/** What to buy to get these tools, under the names the shop uses. */
export const articlesFor = (tools: ToolId[]): string[] =>
  [...new Set(tools.map((tool) => SHOP.find((i) => i.tools.includes(tool))?.name ?? toolById(tool).name))];

/** Clients to serve before this one comes in. */
export function clientsBefore(profile: Profile, client: Client): Client[] {
  if (!client.comesLast || profile.veteran) return [];
  return CLIENTS.filter((c) => !c.comesLast && !c.lure && !profile.visits[c.id]);
}

/** Whether they have heard of the place yet. */
export const hasArrived = (profile: Profile, client: Client): boolean => !client.lure || profile.decor.owned.includes(client.lure);

export function itemState(profile: Profile, item: ShopItem): ShopCard['state'] {
  const has = item.tools.every((t) => profile.tools.includes(t)) && item.upgrades.every((u) => profile.upgrades.includes(u));
  if (has) return 'owned';
  if (!item.requires.every((t) => profile.tools.includes(t)) || (item.after && !profile.upgrades.includes(item.after))) return 'locked';
  return profile.coins >= item.price ? 'available' : 'unaffordable';
}

/** The profile after the purchase, or null when it cannot be made. */
export function buy(profile: Profile, itemId: string): Profile | null {
  const item = SHOP.find((i) => i.id === itemId);
  if (!item || itemState(profile, item) !== 'available') return null;
  return {
    ...profile,
    coins: profile.coins - item.price,
    tools: [...new Set([...profile.tools, ...item.tools])],
    upgrades: [...new Set([...profile.upgrades, ...item.upgrades])],
  };
}

export function recordVisit(profile: Profile, clientId: ClientId, stars: Stars, payment: Payment): Profile {
  const before = profile.visits[clientId];
  const bestStars = before && before.bestStars > stars ? before.bestStars : stars;
  return {
    ...profile,
    coins: profile.coins + payment.total,
    visits: { ...profile.visits, [clientId]: { count: (before?.count ?? 0) + 1, bestStars } },
  };
}
