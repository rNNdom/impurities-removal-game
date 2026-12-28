import type { ShopCard } from '../contracts';
import type { ToolId } from '../types';
import { checkIcon, coinIcon, h, lockIcon } from './dom';
import { coinsLabel, formatCoins } from './text';

/** Draws a tool, or returns null when it cannot. The canvas is copied, so the same one may be returned every time. */
export type IconSource = (tool: ToolId) => HTMLCanvasElement | null;

function copyIcon(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = h('canvas', { width: source.width, height: source.height, 'aria-hidden': 'true' });
  copy.getContext('2d')?.drawImage(source, 0, 0);
  return copy;
}

const price = (coins: number) =>
  h('span', { class: 'hub-price' }, coinIcon(), h('span', { 'aria-hidden': 'true' }, formatCoins(coins)),
    h('span', { class: 'hub-sr' }, coinsLabel(coins)));

interface Product {
  element: HTMLElement;
  update: (card: ShopCard, coins: number) => void;
  celebrate: () => void;
}

function createProduct(id: string, onBuy: (id: string) => void, icon?: IconSource): Product {
  const picture = h('div', { class: 'hub-picture' });
  const name = h('h4', {});
  const description = h('p', { class: 'hub-description' });
  const foot = h('div', { class: 'hub-foot' });
  const element = h('li', { class: 'hub-product' }, picture, h('div', { class: 'hub-label' }, name, description, foot));
  let drawn = false;
  let previous = '';

  function drawFoot(card: ShopCard, coins: number): void {
    if (card.state === 'owned') {
      foot.replaceChildren(h('p', { class: 'hub-owned', tabindex: -1 }, checkIcon(), 'Comprado'));
    } else if (card.state === 'available') {
      const buy = h('button', { type: 'button', class: 'hub-buy', 'aria-label': `Comprar ${card.name} por ${coinsLabel(card.price)}` },
        'Comprar', price(card.price));
      buy.addEventListener('click', () => onBuy(id));
      foot.replaceChildren(buy);
    } else {
      const reason = card.state === 'locked'
        ? h('span', { class: 'hub-reason' }, lockIcon(), card.lockedBy ?? 'Todavía no disponible')
        : h('span', { class: 'hub-reason' }, `Te faltan ${formatCoins(card.price - coins)}`);
      foot.replaceChildren(h('p', { class: 'hub-waiting' }, price(card.price), reason));
    }
  }

  return {
    element,
    update(card, coins) {
      if (!drawn) {
        const source = icon?.(card.icon);
        drawn = !!source;
        picture.replaceChildren(source ? copyIcon(source) : h('span', { class: 'hub-initial', 'aria-hidden': 'true' }, card.name.charAt(0)));
      }
      const signature = JSON.stringify([card, card.state === 'unaffordable' && coins]);
      if (signature === previous) return;
      previous = signature;
      const focused = foot.contains(document.activeElement);
      element.dataset.state = card.state;
      element.dataset.kind = card.kind;
      name.textContent = card.name;
      description.textContent = card.description;
      drawFoot(card, coins);
      // The pressed button is gone: stay on the same product instead of falling back to the top of the page
      if (focused) foot.querySelector<HTMLElement>('button, [tabindex]')?.focus({ preventScroll: true });
    },
    celebrate() {
      element.classList.remove('is-new');
      void element.offsetWidth; // restarts the animation
      element.classList.add('is-new');
    },
  };
}

export interface Shop {
  update: (items: ShopCard[], coins: number) => void;
  celebrate: (ids: string[]) => void;
}

export function createShop(root: HTMLElement, onBuy: (id: string) => void, icon?: IconSource): Shop {
  const products = new Map<string, Product>();
  const shelf = (kind: ShopCard['kind'], title: string) => {
    const items = h('ul', { class: 'hub-shelf', role: 'list' });
    const section = h('section', { class: `hub-aisle hub-aisle-${kind}`, 'aria-labelledby': `hub-${kind}` },
      h('h3', { id: `hub-${kind}` }, title), items);
    root.append(section);
    return { kind, items, section };
  };
  const shelves = [shelf('tool', 'Herramientas'), shelf('upgrade', 'Mejoras')];

  return {
    update(items, coins) {
      for (const { kind, items: listElement, section } of shelves) {
        const cards = items.filter((i) => i.kind === kind);
        section.hidden = !cards.length;
        const elements = cards.map((card) => {
          let product = products.get(card.id);
          if (!product) products.set(card.id, (product = createProduct(card.id, onBuy, icon)));
          product.update(card, coins);
          return product.element;
        });
        // Moving nodes loses the focus, so only when the stock really changes
        if (elements.length !== listElement.children.length || elements.some((e, i) => e !== listElement.children[i]))
          listElement.replaceChildren(...elements);
      }
    },
    celebrate(ids) {
      for (const id of ids) products.get(id)?.celebrate();
    },
  };
}
