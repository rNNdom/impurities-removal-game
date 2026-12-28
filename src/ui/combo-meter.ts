import type { ComboState } from '../contracts';
import { reducedMotion } from '../motion';
import { h } from './dom';

const TIERS = 5;
/** Shorter runs are not worth a sign. */
const SHOWN_FROM = 3;

export interface ComboMeter {
  element: HTMLElement;
  /** `quiet` shows the state as it is, without celebrating or fading, e.g. on sitting down with a visit. */
  update: (combo: ComboState, quiet?: boolean) => void;
}

/** Current run of clean extractions. Keeps its place while hidden, and never takes the pointer nor the focus. */
export function createComboMeter(root: HTMLElement): ComboMeter {
  const count = h('strong', {});
  const steps = Array.from({ length: TIERS }, () => h('i', {}));
  const pill = h('div', { class: 'combo-pill', 'aria-hidden': 'true' }, h('p', {}, count, ' seguidas'), h('div', { class: 'combo-steps' }, ...steps));
  // Only the steps are read out: announcing every extraction would never end
  const status = h('p', { class: 'hub-sr', role: 'status' });
  const element = h('div', { class: 'combo', 'data-state': 'off', 'data-tier': 0 }, pill, status);
  root.append(element);
  let previous: ComboState | null = null;

  return {
    element,
    update(combo, quiet = false) {
      const before = previous;
      previous = { ...combo };
      const shown = combo.count >= SHOWN_FROM;
      if (!shown) {
        // Cut: the last count stays while it goes out
        const cut = !quiet && element.dataset.state !== 'off' && !!before && combo.count < before.count;
        if (cut || (element.dataset.state === 'out' && !quiet)) element.dataset.state = 'out';
        else element.dataset.state = 'off';
        status.textContent = '';
        return;
      }
      element.dataset.state = 'on';
      element.dataset.tier = String(combo.tier);
      count.textContent = String(combo.count);
      steps.forEach((step, i) =>
        step.style.setProperty('--full', String(i < combo.tier ? 1 : i === combo.tier && combo.next ? combo.count / combo.next : 0)));
      if (quiet || !before || combo.tier <= before.tier) return;
      status.textContent = `Racha de ${combo.count}`;
      if (!reducedMotion())
        pill.animate([{ transform: 'none' }, { transform: `scale(${1.06 + combo.tier * 0.025})`, offset: 0.35 }, { transform: 'none' }],
          { duration: 340, easing: 'ease-out' });
    },
  };
}
