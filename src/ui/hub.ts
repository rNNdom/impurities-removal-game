import type { ClientId, Hub, HubHandlers, HubView } from '../contracts';
import { createCoinBadge } from './coins';
import { h, soundIcon } from './dom';
import { createRoom } from './room';
import { createShop, type IconSource } from './shop';
import { joinNames, purchaseChanges } from './text';

const NOTICE_MILLISECONDS = 5000;
/** The game listens to these on the window to move the camera, which would also stop them from scrolling here. */
const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];

/**
 * Full screen lobby, appended to `root` and hidden until `show`. It covers the game but cannot disable it:
 * whoever shows it must set `inert` on the game meanwhile. A purchase that goes through dispatches a
 * bubbling `hub:bought` event with the ids of the items, meant for its sound.
 */
export function createHub(root: HTMLElement, handlers: HubHandlers, icon?: IconSource): Hub {
  let view: HubView | null = null;
  let selected: ClientId | null = null;
  let noticeTimer = 0;

  const navButton = (label: string, open: () => void) => {
    const button = h('button', { type: 'button' }, label);
    button.addEventListener('click', open);
    return button;
  };
  const roomButton = navButton('Sala', () => open('room'));
  const shopButton = navButton('Tienda', () => open('shop'));
  const header = h('header', { class: 'hub-header' },
    h('h1', {}, 'Popina'),
    h('nav', { class: 'hub-nav', 'aria-label': 'Secciones' }, roomButton, shopButton));
  const soundButton = h('button', { type: 'button', class: 'hub-sound', 'aria-label': 'Sonido', title: 'Sonido' }, soundIcon());
  soundButton.addEventListener('click', handlers.onSound);
  header.append(soundButton);
  const badge = createCoinBadge(header);
  const warning = h('p', { class: 'hub-warning', role: 'status' });

  const roomTitle = h('h2', { tabindex: -1 }, '¿A quién atiendes hoy?');
  const roomView = h('section', { class: 'hub-view hub-room', 'aria-label': 'Sala de espera' }, roomTitle);
  const shopTitle = h('h2', { tabindex: -1 }, 'Tienda');
  const shopNote = h('p', { class: 'hub-note' });
  const shopView = h('section', { class: 'hub-view hub-shop', 'aria-label': 'Tienda', hidden: true },
    h('div', { class: 'hub-intro' }, shopTitle, shopNote));
  const notice = h('p', { class: 'hub-notice', role: 'status' });
  const element = h('div', { class: 'hub', hidden: true }, header, warning, roomView, shopView, notice);

  const room = createRoom(roomView, {
    select(id) {
      selected = id;
      render();
    },
    serve: handlers.onServe,
    shop() {
      open('shop');
      shopTitle.focus({ preventScroll: true });
    },
  });
  const shop = createShop(shopView, handlers.onBuy, icon);
  root.append(element);

  element.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.key)) e.stopPropagation();
  });

  function open(section: 'room' | 'shop'): void {
    const target = section === 'room' ? roomView : shopView;
    const changed = target.hidden;
    roomView.hidden = section !== 'room';
    shopView.hidden = section !== 'shop';
    roomButton.setAttribute('aria-current', String(section === 'room'));
    shopButton.setAttribute('aria-current', String(section === 'shop'));
    if (changed) target.scrollTop = 0;
  }

  function setNotice(message: string | null): void {
    window.clearTimeout(noticeTimer);
    notice.textContent = message ?? '';
    if (message) noticeTimer = window.setTimeout(() => setNotice(null), NOTICE_MILLISECONDS);
  }

  function render(): void {
    if (!view) return;
    const client = view.clients.find((c) => c.id === selected);
    badge.set(view.coins);
    soundButton.setAttribute('aria-pressed', String(view.sound));
    const text = view.unsaved ? 'Tu navegador no está guardando la partida: si cierras la página, perderás lo que ganes.' : '';
    if (warning.textContent !== text) warning.textContent = text;
    room.update(view.clients, selected);
    shop.update(view.shop, view.coins);
    shopNote.textContent = client?.missing.length
      ? `Para atender a ${client.name} necesitas: ${joinNames(client.missing)}.`
      : 'Con más equipo puedes atender casos más difíciles.';
  }

  /** Whoever is halfway through goes first; otherwise the last client looked at. */
  function choose(clients: HubView['clients']): ClientId | null {
    return (clients.find((c) => c.inProgress) ?? clients.find((c) => c.id === selected) ?? clients[0])?.id ?? null;
  }

  open('room');
  return {
    show(next) {
      view = next;
      selected = choose(next.clients);
      render();
      if (!element.hidden) return;
      setNotice(null);
      open('room');
      element.hidden = false;
      roomView.scrollTop = 0;
      roomTitle.focus({ preventScroll: true });
    },
    update(next) {
      const changes = view && !element.hidden ? purchaseChanges(view, next) : null;
      view = next;
      if (!next.clients.some((c) => c.id === selected)) selected = choose(next.clients);
      render();
      if (!changes?.message) return;
      setNotice(changes.message);
      shop.celebrate(changes.bought);
      element.dispatchEvent(new CustomEvent('hub:bought', { bubbles: true, detail: changes.bought }));
    },
    hide() {
      element.hidden = true;
      setNotice(null);
    },
  };
}
