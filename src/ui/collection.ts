import type { AlbumCard, CollectionView, JarView } from '../contracts';
import type { Rare, RareId } from '../types';
import { copyCanvas, h } from './dom';
import { drawJar, JAR_RATIO, layersOf, LAYERS } from './jar';
import { rareArt } from './rare-art';
import { formatCoins as formatNumber, joinNames } from './text';

/** Draws a special find, or returns null when it cannot. The canvas is copied, so the same one may be returned every time. */
export type PictureSource = (rare: Rare) => HTMLCanvasElement | null;

/** For the picture alone: the album keeps the size of the record as text. */
const TYPICAL_SIZE = 100;
const EMPTY_JAR: JarView = { fill: 0, capacity: 0, contents: [] };

/** Rounding never claims a full jar before time, nor an empty one with something in it. */
const percentOf = ({ fill }: JarView) => (fill >= 1 ? 100 : fill <= 0 ? 0 : Math.min(99, Math.max(1, Math.round(fill * 100))));

function mostly(jar: JarView): string {
  const names = layersOf(jar.contents).sort((a, b) => b.share - a.share).slice(0, 2).map(({ layer }) => LAYERS[layer].name.toLowerCase());
  return names.length ? `, sobre todo ${joinNames(names)}` : '';
}

function jarCanvas(width: number): HTMLCanvasElement {
  return h('canvas', { class: 'jar', width: width * 2, height: Math.round(width * JAR_RATIO) * 2, role: 'img' });
}

/** Redraws only when something inside changes. */
function createJar(width: number, grain: number): { canvas: HTMLCanvasElement; set: (jar: JarView, seed: number) => void } {
  const canvas = jarCanvas(width);
  let previous = '';
  return {
    canvas,
    set(jar, seed) {
      const signature = JSON.stringify([jar, seed]);
      if (signature === previous) return;
      previous = signature;
      drawJar(canvas, jar, seed, grain);
    },
  };
}

interface Sticker { element: HTMLElement; update: (card: AlbumCard) => void }

function createSticker(id: RareId, picture?: PictureSource): Sticker {
  const frame = h('div', { class: 'album-picture' });
  const body = h('div', { class: 'album-label' });
  const element = h('li', { class: 'album-card' }, frame, body);
  let previous = '';
  let drawn = false;
  return {
    element,
    update(card) {
      const signature = JSON.stringify(card);
      if (signature === previous && drawn) return;
      previous = signature;
      const golden = card.golden > 0;
      const source = card.found > 0 ? picture?.({ id, golden, size: TYPICAL_SIZE }) : null;
      drawn = !!source || !picture || !card.found;
      frame.replaceChildren(source ? copyCanvas(source) : rareArt(id, !card.found ? 'shadow' : golden ? 'golden' : 'natural'));
      element.dataset.state = !card.found ? 'missing' : golden ? 'golden' : 'found';
      if (!card.found) {
        body.replaceChildren(h('h4', {}, 'Sin descubrir'), h('p', { class: 'album-text' }, card.hint));
        return;
      }
      const fact = (label: string, value: string) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
      body.replaceChildren(
        h('h4', {}, card.name),
        h('p', { class: 'album-text' }, card.story),
        h('dl', { class: 'album-facts' },
          fact('Encontrados', formatNumber(card.found)),
          golden && fact('Dorados', formatNumber(card.golden)),
          card.record && fact('Récord', card.record)));
    },
  };
}

export interface CollectionPanel {
  update: (view: CollectionView) => void;
}

/** The jar being filled, the album and the shelf with the full jars. `onPlay` is the way out for whoever has nothing yet. */
export function createCollection(root: HTMLElement, onPlay: () => void, picture?: PictureSource): CollectionPanel {
  const total = h('dd', {});
  const combo = h('dd', {});
  const now = createJar(230, 3);
  const jarTitle = h('h3', { id: 'jar-title' });
  const info = h('div', { class: 'jar-info' });
  const stickers = new Map<RareId, Sticker>();
  const albumCount = h('span', { class: 'coll-count' });
  const album = h('ul', { class: 'album', role: 'list' });
  const shelfNote = h('p', { class: 'jar-shelf-note' });
  const shelf = h('ul', { class: 'jar-shelf', role: 'list' });
  const full: { element: HTMLElement; update: (jar: JarView) => void }[] = [];
  const play = h('button', { type: 'button', class: 'hub-serve' }, 'Elegir cliente');
  play.addEventListener('click', onPlay);

  root.append(
    h('div', { class: 'coll-intro' },
      h('h2', {}, 'Colección'),
      h('dl', { class: 'coll-stats' },
        h('div', {}, h('dt', {}, 'Total sacado'), total),
        h('div', {}, h('dt', {}, 'Mejor racha'), combo))),
    h('div', { class: 'coll-main' },
      h('section', { class: 'jar-now', 'aria-labelledby': 'jar-title' }, h('div', { class: 'jar-stand' }, now.canvas), h('div', { class: 'jar-card' }, jarTitle, info)),
      h('section', { class: 'coll-album', 'aria-labelledby': 'album-title' }, h('h3', { id: 'album-title' }, 'Álbum de hallazgos ', albumCount), album)),
    h('section', { class: 'coll-shelf', 'aria-labelledby': 'shelf-title' }, h('h3', { id: 'shelf-title' }, 'Repisa'), shelf, shelfNote));

  function createFull(index: number) {
    const jar = createJar(88, 5.5);
    const caption = h('p', { class: 'jar-tag' });
    const element = h('li', {}, jar.canvas, caption);
    return {
      element,
      update(view: JarView) {
        jar.set(view, index + 1);
        jar.canvas.setAttribute('aria-label', `Frasco lleno${mostly(view)}`);
        caption.replaceChildren(h('strong', {}, `N.º ${index + 1}`), ` ${formatNumber(view.capacity)}`);
      },
    };
  }

  function drawInfo(jar: JarView, started: boolean): void {
    const percent = percentOf(jar);
    now.canvas.setAttribute('aria-label', percent ? `Frasco al ${percent} %${mostly(jar)}` : 'Frasco vacío');
    if (!started) {
      info.replaceChildren(h('p', { class: 'jar-invite' }, 'Está reluciente, y no debería. Todo lo que saques de una cara cae aquí.'), play);
      return;
    }
    info.replaceChildren(
      h('p', { class: 'jar-level' }, h('strong', {}, `${percent} %`), ` ${formatNumber(jar.fill * jar.capacity)} de ${formatNumber(jar.capacity)}`));
    const layers = layersOf(jar.contents).reverse(); // read from top to bottom, like the jar
    if (jar.fill <= 0) info.append(h('p', { class: 'jar-invite' }, 'Frasco nuevo. Lo próximo que saques lo estrena.'));
    else info.append(h('ul', { class: 'jar-legend', role: 'list' }, ...layers.map(({ layer, share }) =>
      h('li', {}, h('i', { style: `background:${LAYERS[layer].color}` }), LAYERS[layer].name, h('b', {}, share < 0.01 ? '<1 %' : `${Math.round(share * 100)} %`)))));
  }

  let previous = '';
  return {
    update(view) {
      const jars = view.jars.length ? view.jars : [EMPTY_JAR];
      const current = jars[jars.length - 1];
      total.textContent = formatNumber(view.total);
      combo.textContent = view.bestCombo ? `${formatNumber(view.bestCombo)} seguidas` : 'Todavía ninguna';

      now.set(current, jars.length);
      const signature = JSON.stringify([current, jars.length, view.total > 0]);
      if (signature !== previous) {
        const focused = info.contains(document.activeElement);
        previous = signature;
        jarTitle.textContent = `Frasco n.º ${jars.length}`;
        drawInfo(current, view.total > 0);
        if (focused) root.focus({ preventScroll: true });
      }

      jars.slice(0, -1).forEach((jar, i) => {
        if (!full[i]) shelf.append((full[i] = createFull(i)).element);
        full[i].update(jar);
      });
      for (const extra of full.splice(jars.length - 1)) extra.element.remove();
      shelf.hidden = !full.length;
      shelfNote.textContent = full.length ? '' : 'Los frascos llenos se quedan aquí, bien tapados. Aún no hay ninguno.';

      const cards = view.album.map((card) => {
        let sticker = stickers.get(card.id);
        if (!sticker) stickers.set(card.id, (sticker = createSticker(card.id, picture)));
        sticker.update(card);
        return sticker.element;
      });
      if (cards.length !== album.children.length || cards.some((e, i) => e !== album.children[i])) album.replaceChildren(...cards);
      albumCount.textContent = `${view.album.filter((c) => c.found > 0).length} de ${view.album.length}`;
    },
  };
}
