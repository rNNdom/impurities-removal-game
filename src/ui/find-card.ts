import type { Rare } from '../types';
import type { PictureSource } from './collection';
import { coinIcon, copyCanvas, h } from './dom';
import { rareArt } from './rare-art';
import { coinsLabel, formatCoins } from './text';

export interface Find {
  rare: Rare;
  name: string;
  /** Ready to show, e.g. "14,2 mm". */
  size: string;
  /** First one of its id. */
  isNew: boolean;
  /** Larger than any before. */
  isRecord: boolean;
  coins: number;
}

const MILLISECONDS = 3400;
/** Shorter while others wait their turn. */
const HURRIED = 1500;

export interface FindCard {
  element: HTMLElement;
  /** One after another when several come together. */
  show: (find: Find) => void;
  /** Takes it away at once, along with whatever was waiting. */
  clear: () => void;
}

/** Brief sign for a special find. Never takes the pointer nor the focus. */
export function createFindCard(root: HTMLElement, picture?: PictureSource): FindCard {
  const element = h('div', { class: 'find-card', role: 'status' });
  root.append(element);
  const queue: Find[] = [];
  let timer = 0;
  let since = 0;

  function next(): void {
    window.clearTimeout(timer);
    timer = 0;
    const find = queue.shift();
    if (!find) return element.replaceChildren();
    const { rare, name, size, isNew, isRecord, coins } = find;
    const source = picture?.(rare);
    const tag = isNew ? '¡Nuevo!' : isRecord ? '¡Récord!' : null;
    element.replaceChildren(
      h('div', { class: 'find-sign', 'data-golden': rare.golden },
        h('span', { class: 'find-picture' }, source ? copyCanvas(source) : rareArt(rare.id, rare.golden ? 'golden' : 'natural')),
        h('div', { class: 'find-text' },
          h('p', { class: 'find-name' }, name),
          h('p', { class: 'find-line' }, size + (rare.golden ? ', de oro' : ''),
            h('span', { class: 'find-coins' }, coinIcon(), h('span', { 'aria-hidden': 'true' }, `+${formatCoins(coins)}`), h('span', { class: 'hub-sr' }, coinsLabel(coins)))),
          tag && h('p', { class: 'find-tag' }, tag))));
    since = performance.now();
    timer = window.setTimeout(next, queue.length ? HURRIED : MILLISECONDS);
  }

  return {
    element,
    show(find) {
      queue.push(find);
      if (!timer) return next();
      window.clearTimeout(timer);
      timer = window.setTimeout(next, Math.max(0, HURRIED - (performance.now() - since)));
    },
    clear() {
      queue.length = 0;
      next();
    },
  };
}
