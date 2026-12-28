import type { ClientCard, ClientId } from '../contracts';
import { h } from './dom';
import { createPortrait } from './portrait';
import { joinNames } from './text';

export interface Arrival {
  show: (client: ClientCard) => void;
  /** Keeps its face and what it needs up to date while it is on screen. */
  update: (clients: ClientCard[]) => void;
  hide: () => void;
}

/** Card that introduces whoever has just come in for the first time. It stays until it is answered. */
export function createArrival(root: HTMLElement, meet: (id: ClientId) => void): Arrival {
  const element = h('div', { class: 'arrival', role: 'status', hidden: true });
  root.append(element);
  let shown: { id: ClientId; set: (card: ClientCard) => void } | null = null;
  const hide = () => {
    shown = null;
    element.hidden = true;
    element.replaceChildren();
  };
  return {
    show(client) {
      const portrait = createPortrait(client.id);
      const needs = h('p', { class: 'arrival-needs' });
      const go = h('button', { type: 'button', class: 'hub-serve' }, 'Ver en la sala');
      const later = h('button', { type: 'button', class: 'place-swap' }, 'Seguir decorando');
      go.addEventListener('click', () => {
        hide();
        meet(client.id);
      });
      later.addEventListener('click', hide);
      element.replaceChildren(portrait.element, h('div', { class: 'arrival-text' },
        h('p', {}, '¡Llegó alguien nuevo!'), h('h3', {}, client.name), h('p', { class: 'hub-title' }, client.title), needs,
        h('div', { class: 'arrival-actions' }, go, later)));
      const set = (card: ClientCard) => {
        portrait.set(card.portrait);
        needs.textContent = card.missing.length ? `Para atenderlo te falta: ${joinNames(card.missing)}.` : '';
        needs.hidden = !card.missing.length;
      };
      set(client);
      shown = { id: client.id, set };
      element.hidden = false;
    },
    update(clients) {
      const card = shown && clients.find((c) => c.id === shown!.id);
      if (card) shown!.set(card);
    },
    hide,
  };
}
