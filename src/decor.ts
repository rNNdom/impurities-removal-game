import type { DecorCard, DecorId, DecorItem, DecorSlot, Profile } from './contracts';

/** What the place can be decorated with, cheapest first within each spot. One piece at a time goes in each. */
export const DECOR: DecorItem[] = [
  { id: 'wall-mint', slot: 'wall', name: 'Azulejo menta', price: 0, description: 'El de siempre. Venía con el local.' },
  { id: 'wall-coral', slot: 'wall', name: 'Azulejo coral', price: 120, description: 'Da calorcito y disimula las salpicaduras.' },
  { id: 'wall-wood', slot: 'wall', name: 'Listones de madera', price: 240, description: 'Huele a sauna aunque no haya sauna.' },
  { id: 'wall-stars', slot: 'wall', name: 'Papel de estrellas', price: 380, description: 'Para atender siempre de noche.' },

  { id: 'poster', slot: 'sign', name: 'Póster de pepinos', price: 80, description: 'Dos rodajas y mucha calma.' },
  { id: 'neon', slot: 'sign', name: 'Letrero de neón', price: 250, description: 'Se ve desde muy lejos. Muy, muy lejos.' },
  { id: 'mirror', slot: 'sign', name: 'Espejo gigante', price: 600, description: 'Para caras que no caben en uno normal.' },

  { id: 'cactus', slot: 'corner', name: 'Cactus', price: 90, description: 'El único aquí al que no hay que quitarle las púas.' },
  { id: 'ferns', slot: 'corner', name: 'Helechos', price: 300, description: 'Sombra, humedad y olor a bosque.' },
  { id: 'aquarium', slot: 'corner', name: 'Acuario', price: 420, description: 'Tres peces que lo miran todo sin opinar.' },

  { id: 'lantern', slot: 'light', name: 'Farol de papel', price: 110, description: 'Luz suave para pieles sensibles.' },
  { id: 'chandelier', slot: 'light', name: 'Candelabro', price: 450, description: 'Velas de verdad. Ni un rayo de sol.' },
  { id: 'lava', slot: 'light', name: 'Lámpara de lava', price: 900, description: 'Burbujea y brilla de un verde poco recomendable.' },
];

export const DEFAULT_WALL: DecorId = 'wall-mint';
export const newDecor = (): Profile['decor'] => ({ owned: [DEFAULT_WALL], placed: { wall: DEFAULT_WALL } });

const decorById = (id: string) => DECOR.find((d) => d.id === id);

/** Drops whatever is unknown, or placed without being owned or where it does not go. */
export function readDecor(saved: Profile['decor'] | null | undefined): Profile['decor'] {
  const owned = DECOR.filter((d) => d.price === 0 || (Array.isArray(saved?.owned) && saved.owned.includes(d.id))).map((d) => d.id);
  const placed = newDecor().placed;
  for (const [slot, id] of Object.entries(saved?.placed ?? {}) as [DecorSlot, DecorId][])
    if (owned.includes(id) && decorById(id)!.slot === slot) placed[slot] = id;
  return { owned, placed };
}

/**
 * Buys a piece and puts it up; one that is owned already is put up, or taken down if it was there.
 * Walls can only be swapped. Null when nothing can be done.
 */
export function decorate(profile: Profile, id: string): Profile | null {
  const item = decorById(id);
  if (!item) return null;
  const { owned, placed } = profile.decor;
  if (!owned.includes(item.id)) {
    if (profile.coins < item.price) return null;
    return { ...profile, coins: profile.coins - item.price, decor: { owned: [...owned, item.id], placed: { ...placed, [item.slot]: item.id } } };
  }
  if (placed[item.slot] !== item.id) return { ...profile, decor: { owned, placed: { ...placed, [item.slot]: item.id } } };
  if (item.slot === 'wall') return null;
  const { [item.slot]: _, ...rest } = placed;
  return { ...profile, decor: { owned, placed: rest } };
}

export const decorCards = ({ coins, decor }: Profile): DecorCard[] =>
  DECOR.map((item) => ({
    ...item,
    state: decor.placed[item.slot] === item.id ? 'placed' : decor.owned.includes(item.id) ? 'stored' : coins >= item.price ? 'available' : 'unaffordable',
  }));
