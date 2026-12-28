import type { DecorCard, DecorId, DecorSlot } from '../contracts';
import { checkIcon, coinIcon, copyCanvas, h } from './dom';
import { coinsLabel, formatCoins } from './text';

/** Drawings of the place. Either may return null while it is not ready: whoever draws them asks for an update later. */
export interface PlaceSource {
  room: () => HTMLCanvasElement | null;
  piece: (id: DecorId) => HTMLCanvasElement | null;
}

const SLOTS: [DecorSlot, string][] = [['wall', 'Paredes'], ['sign', 'En la pared'], ['corner', 'Rincón'], ['light', 'Luz']];

interface Piece {
  element: HTMLElement;
  update: (card: DecorCard, coins: number) => void;
}

function createPiece(id: DecorId, onDecorate: (id: string) => void, source?: PlaceSource): Piece {
  const picture = h('div', { class: 'hub-picture' });
  const name = h('h4', {});
  const description = h('p', { class: 'hub-description' });
  const foot = h('div', { class: 'hub-foot' });
  const element = h('li', { class: 'hub-product' }, picture, h('div', { class: 'hub-label' }, name, description, foot));
  let drawn = false;
  let previous = '';

  const price = (coins: number) => h('span', { class: 'hub-price' }, coinIcon(), h('span', { 'aria-hidden': 'true' }, formatCoins(coins)));

  function drawFoot(card: DecorCard, coins: number): void {
    const button = (className: string, label: string, ...content: (Node | string)[]) => {
      const b = h('button', { type: 'button', class: className, 'aria-label': label }, ...content);
      b.addEventListener('click', () => onDecorate(id));
      return b;
    };
    if (card.state === 'placed') {
      const mark = h('p', { class: 'hub-owned', tabindex: -1 }, checkIcon(), 'Puesto');
      foot.replaceChildren(mark, ...(card.slot === 'wall' ? [] : [button('place-swap', `Quitar ${card.name}`, 'Quitar')]));
    } else if (card.state === 'stored') foot.replaceChildren(button('place-swap', `Poner ${card.name}`, 'Poner'));
    else if (card.state === 'available') foot.replaceChildren(button('hub-buy', `Comprar ${card.name} por ${coinsLabel(card.price)}`, 'Comprar', price(card.price)));
    else
      foot.replaceChildren(h('p', { class: 'hub-waiting' }, price(card.price), h('span', { class: 'hub-sr' }, coinsLabel(card.price)),
        h('span', { class: 'hub-reason' }, `Te faltan ${formatCoins(card.price - coins)}`)));
  }

  return {
    element,
    update(card, coins) {
      if (!drawn) {
        const image = source?.piece(id);
        drawn = !!image;
        picture.replaceChildren(image ? copyCanvas(image) : h('span', { class: 'hub-initial', 'aria-hidden': 'true' }, card.name.charAt(0)));
      }
      const signature = JSON.stringify([card, card.state === 'unaffordable' && coins]);
      if (signature === previous) return;
      previous = signature;
      const focused = foot.contains(document.activeElement);
      element.dataset.state = card.state === 'placed' ? 'owned' : card.state;
      name.textContent = card.name;
      description.textContent = card.description;
      drawFoot(card, coins);
      if (focused) foot.querySelector<HTMLElement>('button, [tabindex]')?.focus({ preventScroll: true });
    },
  };
}

export interface Place {
  update: (pieces: DecorCard[], coins: number) => void;
}

/** The place as it looks now and, below, everything that can be put in it. */
export function createPlace(root: HTMLElement, onDecorate: (id: string) => void, source?: PlaceSource): Place {
  const view = h('div', { class: 'place-view', role: 'img', 'aria-label': 'Tu local' });
  const shelves = h('div', { class: 'place-shelves' });
  root.append(h('div', { class: 'place-main' }, view, shelves));
  const pieces = new Map<DecorId, Piece>();
  const aisles = SLOTS.map(([slot, title]) => {
    const list = h('ul', { class: 'hub-shelf', role: 'list' });
    shelves.append(h('section', { class: 'hub-aisle hub-aisle-place', 'aria-labelledby': `place-${slot}` }, h('h3', { id: `place-${slot}` }, title), list));
    return { slot, list };
  });
  let shown: HTMLCanvasElement | null = null;

  return {
    update(cards, coins) {
      const room = source?.room() ?? null;
      if (room && room !== shown) {
        shown = room;
        view.replaceChildren(copyCanvas(room));
      }
      const up = cards.filter((c) => c.state === 'placed').map((c) => c.name);
      view.setAttribute('aria-label', `Tu local, con ${up.join(', ')}`);
      for (const { slot, list } of aisles)
        for (const card of cards.filter((c) => c.slot === slot)) {
          let piece = pieces.get(card.id);
          if (!piece) {
            pieces.set(card.id, (piece = createPiece(card.id, onDecorate, source)));
            list.append(piece.element);
          }
          piece.update(card, coins);
        }
    },
  };
}
