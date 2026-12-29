import type { ClientCard, ClientId } from '../contracts';
import { coinIcon, h, starRow } from './dom';
import { createPortrait } from './portrait';
import { coinsLabel, formatCoins, joinNames } from './text';

interface Seat {
  tab: HTMLButtonElement;
  update: (card: ClientCard, selected: boolean) => void;
}

function createSeat(id: ClientId, onSelect: (id: ClientId) => void): Seat {
  const portrait = createPortrait(id);
  const name = h('span', { class: 'hub-seat-name' });
  const status = h('span', { class: 'hub-seat-status' });
  const tab = h('button', { type: 'button', role: 'tab', id: `hub-seat-${id}`, class: 'hub-seat', 'aria-controls': 'hub-file' },
    portrait.element, h('span', { class: 'hub-seat-text' }, name, ' ', status));
  tab.addEventListener('click', () => onSelect(id));
  return {
    tab,
    update(card, selected) {
      portrait.set(card.portrait, card.away);
      name.textContent = card.name;
      const state = card.inProgress ? 'busy' : card.away ? 'away' : card.waitingFor.length ? 'waiting' : card.missing.length ? 'blocked' : card.bestStars ? 'done' : 'new';
      tab.dataset.state = state;
      status.replaceChildren(
        state === 'busy' ? 'En curso' : state === 'away' ? 'Aún no llega' : state === 'waiting' ? 'Pasa al final' : state === 'blocked' ? 'Falta equipo' : state === 'done' ? starRow(card.bestStars!) : 'Espera su turno');
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    },
  };
}

export interface Room {
  update: (clients: ClientCard[], selected: ClientId | null) => void;
}

/** The waiting line and, below it, the file of the selected client. */
export function createRoom(
  root: HTMLElement,
  actions: { select: (id: ClientId) => void; serve: (id: ClientId) => void; shop: () => void; decorate: () => void; softHoles: () => void },
): Room {
  const seats = new Map<ClientId, Seat>();
  const line = h('div', { class: 'hub-line', role: 'tablist', 'aria-label': 'Clientes en espera' });
  const file = h('div', { class: 'hub-file', role: 'tabpanel', id: 'hub-file', tabindex: 0 });
  const groups = [false, true].map((stranger) => {
    const button = h('button', { type: 'button' }, stranger ? 'De muy lejos' : 'Del barrio');
    // Back to whoever was being looked at there
    button.addEventListener('click', () => {
      const next = last.get(stranger) ?? cards.find((c) => c.stranger === stranger)?.id;
      if (next) actions.select(next);
    });
    return { stranger, button };
  });
  const switcher = h('div', { class: 'hub-groups', role: 'group', 'aria-label': 'De dónde vienen' }, ...groups.map((g) => g.button));
  const last = new Map<boolean, ClientId>();
  let cards: ClientCard[] = [];
  root.append(switcher, line, h('div', { class: 'hub-floor' }, file));
  let previous = '';

  line.addEventListener('keydown', (e) => {
    const tabs = [...line.querySelectorAll<HTMLElement>('[role="tab"]')];
    const index = tabs.indexOf(e.target as HTMLElement);
    if (index < 0) return;
    const next = {
      ArrowLeft: index - 1, ArrowUp: index - 1, ArrowRight: index + 1, ArrowDown: index + 1, Home: 0, End: tabs.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    tab.focus();
    tab.click();
  });

  function drawFile(card: ClientCard, clients: ClientCard[]): void {
    const waiting = !card.inProgress && card.waitingFor.length > 0;
    const { away } = card;
    const blocked = !card.inProgress && card.missing.length > 0;
    const next = waiting && clients.find((c) => c.name === card.waitingFor[0]);
    const action = h('button', { type: 'button', class: 'hub-serve' },
      card.inProgress ? `Continuar con ${card.name}` : away ? 'Decorar el local' : next ? `Ver a ${next.name}` : blocked ? 'Ir a la tienda' : `Atender a ${card.name}`);
    action.addEventListener('click', () => {
      if (next) {
        actions.select(next.id);
        seats.get(next.id)?.tab.focus({ preventScroll: true });
      } else if (away) actions.decorate();
      else if (blocked) actions.shop();
      else actions.serve(card.id);
    });

    const holes = card.softHoles !== undefined && h('button', { type: 'button', class: 'hub-holes', role: 'switch', 'aria-checked': String(card.softHoles) },
      h('span', {}, 'Suavizar los agujeros'), h('small', {}, 'Trae piel con agujeritos. Actívalo si te incomodan.'));
    if (holes) holes.addEventListener('click', actions.softHoles);

    file.setAttribute('aria-labelledby', `hub-seat-${card.id}`);
    file.replaceChildren(
      h('div', { class: 'hub-story' },
        h('h3', {}, away ? '¿Quién será?' : card.name),
        h('p', { class: 'hub-title' }, card.title),
        ...(away ? [h('p', { class: 'hub-rumour' }, card.request)] : [h('blockquote', {}, card.request), h('p', {}, card.story), holes])),
      h('div', { class: 'hub-deal' },
        h('dl', {},
          h('div', {}, h('dt', {}, 'Paga'),
            h('dd', { class: 'hub-pay' }, coinIcon(), h('span', { 'aria-hidden': 'true' }, formatCoins(card.pay)),
              h('span', { class: 'hub-sr' }, coinsLabel(card.pay)))),
          h('div', {}, h('dt', {}, 'Récord'),
            h('dd', {}, card.bestStars ? starRow(card.bestStars) : 'Primera visita')),
          card.visits > 0 && h('div', {}, h('dt', {}, 'Visitas'), h('dd', {}, formatCoins(card.visits)))),
        h('div', { class: 'hub-action' },
          waiting && h('p', { class: 'hub-missing' }, 'Antes atiende a: ', h('strong', {}, joinNames(card.waitingFor))),
          blocked && !away && h('p', { class: 'hub-missing' }, `Te ${card.missing.length > 1 ? 'faltan' : 'falta'}: `, h('strong', {}, joinNames(card.missing))),
          action)));
  }

  return {
    update(clients, selected) {
      cards = clients;
      const stranger = clients.find((c) => c.id === selected)?.stranger ?? false;
      if (selected) last.set(stranger, selected);
      switcher.hidden = !clients.some((c) => c.stranger);
      for (const g of groups) g.button.setAttribute('aria-pressed', String(g.stranger === stranger));
      const tabs = clients.filter((c) => c.stranger === stranger).map((card) => {
        let seat = seats.get(card.id);
        if (!seat) seats.set(card.id, (seat = createSeat(card.id, actions.select)));
        seat.update(card, card.id === selected);
        return seat.tab;
      });
      if (tabs.length !== line.children.length || tabs.some((t, i) => t !== line.children[i])) line.replaceChildren(...tabs);

      const card = clients.find((c) => c.id === selected);
      file.hidden = !card;
      const signature = JSON.stringify({ ...card, portrait: null });
      if (!card || signature === previous) return;
      previous = signature;
      const { activeElement } = document;
      const focused = file.contains(activeElement) && file !== activeElement && (activeElement!.classList.contains('hub-holes') ? '.hub-holes' : '.hub-serve');
      drawFile(card, clients);
      if (focused) file.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
    },
  };
}
