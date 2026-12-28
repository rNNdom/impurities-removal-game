import { reducedMotion } from '../motion';
import { coinIcon, h } from './dom';
import { coinsLabel, formatCoins } from './text';

/** Animates a number inside `element`. Returns a function that jumps to the end. */
export function countTo(element: HTMLElement, from: number, to: number, milliseconds: number): () => void {
  let frame = 0;
  const finish = () => {
    cancelAnimationFrame(frame);
    element.textContent = formatCoins(to);
  };
  if (from === to || reducedMotion()) {
    finish();
    return finish;
  }
  element.textContent = formatCoins(from);
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / milliseconds));
    element.textContent = formatCoins(from + (to - from) * (1 - (1 - t) ** 3));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return finish;
}

export interface CoinBadge {
  /** The first value appears at once; later ones count up or down from the previous one. */
  set: (coins: number) => void;
}

/** Small pill with the balance. Appended to `root`. */
export function createCoinBadge(root: HTMLElement): CoinBadge {
  const number = h('span', { class: 'pay-number', 'aria-hidden': 'true' });
  const label = h('span', { class: 'hub-sr' });
  const badge = h('p', { class: 'pay-badge' }, coinIcon(), number, label);
  root.append(badge);

  let shown: number | null = null;
  let stop = () => {};
  return {
    set(coins) {
      if (coins === shown) return;
      stop();
      label.textContent = `Tienes ${coinsLabel(coins)}`;
      stop = countTo(number, shown ?? coins, coins, 600);
      badge.classList.remove('is-changed');
      if (shown !== null) {
        void badge.offsetWidth; // restarts the animation
        badge.classList.add('is-changed');
      }
      shown = coins;
    },
  };
}
