import type { JarView } from '../contracts';
import type { GoalKind } from '../types';
import { reducedMotion } from '../motion';
import { h } from './dom';
import { drawJar, JAR_RATIO, layersOf, LAYERS } from './jar';

const WIDTH = 52;
/** Pieces in the air at once: a strip takes out thirty in the same instant. */
const FALLING = 6;
/** Milliseconds between redraws, and between nudges. */
const PACE = 110;

export interface JarWidget {
  element: HTMLElement;
  /**
   * Shows the jar being filled. With `dropped`, that has just fallen in: a small reaction. When the drop completes a jar,
   * so that `jar` is already the next one, it dispatches a bubbling `jar:full` event, meant for its sound.
   * Without `dropped` it changes silently, e.g. on sitting down with a visit.
   */
  update: (jar: JarView, dropped?: GoalKind) => void;
}

/** Small jar for the visit. Never takes the pointer nor the focus. */
export function createJarWidget(root: HTMLElement): JarWidget {
  const canvas = h('canvas', { class: 'jar', width: WIDTH * 2, height: Math.round(WIDTH * JAR_RATIO) * 2 });
  const level = h('span', { class: 'jar-widget-level' });
  const element = h('div', { class: 'jar-widget', role: 'img' }, canvas, level);
  const pieces = Array.from({ length: FALLING }, () => h('i', { class: 'jar-piece' }));
  element.append(...pieces);
  root.append(element);

  let jar: JarView | null = null;
  let timer = 0;
  let drawnAt = -Infinity;
  let seed = 1;
  let next = 0;
  let nudgedAt = -Infinity;

  function draw(): void {
    window.clearTimeout(timer);
    timer = 0;
    drawnAt = performance.now();
    if (!jar) return;
    drawJar(canvas, jar, seed, 8);
    const percent = Math.min(jar.fill >= 1 ? 100 : 99, Math.floor(jar.fill * 100));
    level.textContent = `${percent} %`;
    element.setAttribute('aria-label', `Frasco al ${percent} %`);
  }

  function drop(kind: GoalKind): void {
    const layer = layersOf([{ kind, share: 1 }])[0]?.layer;
    if (!layer || reducedMotion()) return;
    const piece = pieces[next % FALLING];
    if (!piece.getAnimations().length) {
      const aside = ((next * 7) % 5) * 3 - 6;
      piece.style.background = LAYERS[layer].color;
      piece.animate([
        { opacity: 0, transform: `translate(${aside}px, -14px)` },
        { opacity: 1, offset: 0.25 },
        { opacity: 1, transform: `translate(${aside * 0.5}px, 26px)` },
      ], { duration: 260, delay: (next % FALLING) * 28, easing: 'cubic-bezier(0.5, 0, 1, 0.7)' });
      next++;
    }
    const now = performance.now();
    if (now - nudgedAt < PACE * 2) return;
    nudgedAt = now;
    canvas.animate([{ transform: 'none' }, { transform: 'scale(1.05, 0.95)' }, { transform: 'none' }], { duration: 180, delay: 200 });
  }

  return {
    element,
    update(view, dropped) {
      const finished = !!dropped && !!jar && (view.fill < jar.fill || view.capacity !== jar.capacity);
      jar = view;
      if (dropped) drop(dropped);
      if (finished) {
        seed++;
        if (!reducedMotion())
          canvas.animate([{ transform: 'none' }, { transform: 'translateY(-7px) rotate(-5deg)' }, { transform: 'translateY(-7px) rotate(5deg)' }, { transform: 'none' }],
            { duration: 520, easing: 'ease-in-out' });
        element.dispatchEvent(new CustomEvent('jar:full', { bubbles: true }));
      }
      if (!dropped) draw();
      else if (!timer) timer = window.setTimeout(draw, Math.max(0, PACE - (performance.now() - drawnAt)));
    },
  };
}
