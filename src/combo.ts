import type { ComboState } from './contracts';

/**
 * Runs of clean extractions.
 *
 * Adds one: every blackhead, pimple, ingrown hair or loose hair taken out with fingers, extractor,
 * vacuum or tweezers, neighbours included, unless the skin was hurt during that same grip; and every
 * pore strip that comes off without tearing, however much it takes along.
 * Breaks it: anything that hurts the skin or snaps a hair, whatever the tool.
 * Everything else leaves it alone: time, changing tools, leaving, letting go halfway, and the tools
 * that sweep, wipe, shave, trim or spread.
 */
export const COMBO_STEPS = [5, 12, 25, 45, 70];

/** Steps reached by a run this long, 0 to 5. */
export const tierOf = (count: number): number => COMBO_STEPS.filter((step) => count >= step).length;

export function comboState(count = 0, best = count): ComboState {
  const tier = tierOf(count);
  return { count, best: Math.max(best, count), tier, next: COMBO_STEPS[tier] ?? null };
}

export const extend = ({ count, best }: ComboState): ComboState => comboState(count + 1, best);
export const cut = ({ best }: ComboState): ComboState => comboState(0, best);
