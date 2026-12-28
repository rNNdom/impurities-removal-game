type Child = Node | string | null | undefined | false;

/** Creates an element. Attributes that are false, null or undefined are left out. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, attributes: Record<string, string | number | boolean | null | undefined> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes))
    if (value !== false && value != null) element.setAttribute(name, value === true ? '' : String(value));
  element.append(...children.filter((c): c is Node | string => !!c));
  return element;
}

/** Decorative drawing, invisible to screen readers. Only for markup written in this code. */
export function svg(viewBox: string, className: string, markup: string): SVGSVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  element.setAttribute('viewBox', viewBox);
  element.setAttribute('class', className);
  element.setAttribute('aria-hidden', 'true');
  element.innerHTML = markup;
  return element;
}

/** Copies a drawing, so that whoever made it can keep reusing the same canvas. */
export function copyCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = h('canvas', { width: source.width, height: source.height, 'aria-hidden': 'true' });
  copy.getContext('2d')?.drawImage(source, 0, 0);
  return copy;
}

export const coinIcon = () => svg('0 0 24 24', 'pay-coin',
  '<circle cx="12" cy="12" r="11" fill="#b27a00"/><circle cx="12" cy="11" r="10" fill="#f3bd45"/>' +
  '<circle cx="12" cy="11" r="7.4" fill="none" stroke="#b27a00" stroke-width="1.3"/>' +
  '<path d="M12 6.2c2 2.5 3 4 3 5.6a3 3 0 0 1-6 0c0-1.6 1-3.1 3-5.6z" fill="#b27a00"/>');

export const lockIcon = () => svg('0 0 24 24', 'hub-glyph',
  '<path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/><rect x="5" y="10.5" width="14" height="10.5" rx="2.5" fill="currentColor"/>');

export const checkIcon = () => svg('0 0 24 24', 'hub-glyph',
  '<path d="M5 12.5l4.8 4.8L19.5 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>');

/** The waves only show while it is on: see hub.css. */
export const soundIcon = () => svg('0 0 24 24', 'hub-speaker',
  '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
  '<path class="on" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path class="off" d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>');

export function starRow(stars: number, className = ''): HTMLElement {
  return h('span', { class: `stars ${className}`.trim(), role: 'img', 'aria-label': `${stars} de 3 estrellas` },
    '★'.repeat(stars) + '☆'.repeat(3 - stars));
}
