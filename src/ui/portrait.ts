import { h, svg } from './dom';

/**
 * Where the picture of each client is: drawn ahead of time by the game itself and shipped as a small image, so the lobby
 * shows them at once instead of modelling every sculpted face first. To draw them again, see the README.
 */
export const portraitOf = (id: string): string => `${import.meta.env.BASE_URL}portraits/${id}.webp`;

const SKIN = ['#e0a375', '#c98a5e', '#f0c39c', '#9c6644', '#d99a6c'];
const TOWEL = ['#ee6c5b', '#f7fbf8', '#f3bd45', '#6fb3a0', '#b93d30'];

/** Someone in a towel with cucumber slices on: stands in for the face until there is a portrait. */
function placeholder(id: string): SVGSVGElement {
  let hash = 7;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const skin = SKIN[hash % SKIN.length];
  const towel = TOWEL[(hash >>> 4) % TOWEL.length];
  const slice = (x: number) =>
    `<g transform="translate(${x} 62)"><circle r="9" fill="#4f8a4a"/><circle r="7.4" fill="#d9ecb4"/>` +
    '<path d="M0-4.5v2.5M0 4.5V2M-4.5 0H-2M4.5 0H2" stroke="#8fb96a" stroke-width="1.6" stroke-linecap="round"/></g>';
  return svg('0 0 100 120', 'hub-face',
    '<rect width="100" height="120" fill="#a4c9bc"/>' +
    '<path d="M4 120q4-24 34-27h24q30 3 34 27z" fill="#f7fbf8"/>' +
    `<path d="M38 82h24v14q-12 12-24 0z" fill="${skin}"/><path d="M38 90q12 9 24 0v6q-12 12-24 0z" fill="#16443a" opacity=".18"/>` +
    '<path d="M36 93l14 18 14-18" fill="none" stroke="#bcd8cd" stroke-width="3" stroke-linejoin="round"/>' +
    `<ellipse cx="25" cy="65" rx="5" ry="8" fill="${skin}"/><ellipse cx="75" cy="65" rx="5" ry="8" fill="${skin}"/>` +
    `<ellipse cx="50" cy="64" rx="25" ry="30" fill="${skin}"/>` +
    `<path d="M22 53C16 22 38 9 56 11c20 2 28 20 22 42Q50 34 22 53z" fill="${towel}"/>` +
    '<path d="M24 47q8-24 38-32M33 43q12-14 41-15" fill="none" stroke="#16443a" stroke-opacity=".22" stroke-width="2.5" stroke-linecap="round"/>' +
    slice(39) + slice(61) +
    '<path d="M47 73q3 2.5 6 0M41 81q9 7 18 0" fill="none" stroke="#16443a" stroke-width="2.5" stroke-linecap="round"/>');
}

/** Somebody who has not come yet. */
const shadow = () => svg('0 0 100 120', 'hub-face',
  '<rect width="100" height="120" fill="#86aa9d"/><path d="M4 120q4-24 34-27h24q30 3 34 27zM50 24c18 0 27 14 27 36S66 98 50 98 23 82 23 60s9-36 27-36z" fill="#16443a"/>' +
  '<path d="M41 52q1-10 10-10 9 0 9 8 0 5-5 8-4.500 3-4.500 8M50.500 75v1" fill="none" stroke="#bcd8cd" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>');

/** Decorative: the name is always written next to it. */
export function createPortrait(id: string): { element: HTMLElement; set: (picture?: string, unknown?: boolean) => void } {
  const element = h('span', { class: 'hub-portrait' }, placeholder(id));
  let current: string | undefined | null;
  return {
    element,
    set(picture, unknown = false) {
      if (unknown) {
        if (current !== null) element.replaceChildren(shadow());
        current = null;
        return;
      }
      if (picture === current) return;
      current = picture;
      if (!picture) return void element.replaceChildren(placeholder(id));
      // The stand-in stays until the picture is there, and comes back if it never arrives
      const image = h('img', { class: 'hub-face', src: picture, alt: '', decoding: 'async', draggable: 'false' });
      image.addEventListener('load', () => current === picture && element.replaceChildren(image), { once: true });
      image.addEventListener('error', () => current === picture && element.replaceChildren(placeholder(id)), { once: true });
    },
  };
}
