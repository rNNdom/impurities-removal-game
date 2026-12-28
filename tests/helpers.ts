import { anchor, Grip, suction, type Game, type GripEvent } from '../src/game';
import { TECHNIQUES, toolById } from '../src/tools';
import type { Item, ToolId } from '../src/types';

export const DT = 1 / 60;

/** FNV-1a: enough to notice any change without pulling in a crypto library. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}

/** A browser storage that can be inspected, and stops accepting anything when `blocked`. */
export function fakeStorage(data: Map<string, string>, blocked = false) {
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (blocked) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  };
}

/**
 * Somebody with a steady hand: sees where the band is a fifth of a second late, and moves towards it
 * at the speed of an unhurried drag. Returns how long it took and what happened on the way.
 */
export function pullLikeAPerson(game: Game, tool: ToolId, item: Item, limit = 40) {
  const grip = new Grip(game, toolById(tool), item);
  const events: GripEvent[] = [];
  const seen: number[] = [];
  let force = 0;
  let seconds = 0;
  for (; seconds < limit; seconds += DT) {
    const [low, high] = grip.band;
    seen.push(grip.waiting === 'release' ? 0.2 : (low + high) / 2);
    const target = seen[Math.max(0, seen.length - 13)];
    force += Math.max(-2 * DT, Math.min(2 * DT, target - force));
    const event = grip.step(tool === 'vacuum' ? suction(seconds) : force, DT);
    if (event !== 'none' && event !== 'moving') events.push(event);
    if (event === 'out' || event === 'opened') break;
  }
  return { seconds, events };
}

/** Rubs back and forth over an item. */
export function rub(game: Game, tool: ToolId, item: Item, speed: number, limit = 40) {
  const p = anchor(item);
  const REACH = 30;
  let seconds = 0;
  let along = 0;
  let last = { x: p.x, y: p.y };
  for (; seconds < limit && item.hp > 0; seconds += DT) {
    along += speed * DT;
    const wave = Math.abs(((along / REACH) % 4) - 2) - 1;
    const next = tool === 'trimmer' ? p : { x: p.x + wave * REACH, y: p.y };
    if (tool === 'gauze' && game.clog.gauze >= 1) game.rinse('gauze');
    game.paint(toolById(tool), last, next, DT);
    last = next;
  }
  return seconds;
}

export const opensFirst = (item: Item) => !!TECHNIQUES.needle![item.kind];
