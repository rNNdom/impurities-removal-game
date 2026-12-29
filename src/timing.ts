/**
 * What takes long on devices that cannot be tried here. Opening the game with `?medir` shows it on screen, to be copied.
 * It is not sent anywhere.
 */
const on = typeof location !== 'undefined' && new URLSearchParams(location.search).has('medir');
const lines: string[] = [];
let redraw = () => {};

export function note(text: string): void {
  if (!on) return;
  lines.push(`${(performance.now() / 1000).toFixed(1).padStart(6)} s  ${text}`);
  redraw();
}

/** Starts counting; call what it returns when done. */
export function timed(what: string): () => void {
  const start = on ? performance.now() : 0;
  return () => note(`${what}: ${Math.round(performance.now() - start)} ms`);
}

export function showTimings(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (!on) return;
  const text = Object.assign(document.createElement('pre'), { textContent: '' });
  const copy = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copiar medidas' });
  const box = document.createElement('div');
  box.append(copy, text);
  box.style.cssText = 'position:fixed;z-index:99;right:8px;bottom:8px;width:min(460px,90vw);max-height:45vh;overflow:auto;padding:8px;background:#0b2620ee;color:#fff;border-radius:8px;font-size:12px';
  text.style.cssText = 'margin:6px 0 0;white-space:pre-wrap;user-select:text';
  copy.style.color = '#16443a';
  document.body.append(box);
  redraw = () => {
    text.textContent = lines.join('\n');
    box.scrollTop = box.scrollHeight;
  };
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => (copy.textContent = 'Copiado'), () => getSelection()?.selectAllChildren(text));
  });
  const card = gl.getExtension('WEBGL_debug_renderer_info');
  note(`${card ? gl.getParameter(card.UNMASKED_RENDERER_WEBGL) : 'tarjeta desconocida'}`);
  note(`compila en segundo plano: ${gl.getExtension('KHR_parallel_shader_compile') ? 'sí' : 'no'} · ${navigator.hardwareConcurrency} núcleos`);
  // However long the page did not answer, whatever the reason
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (now - last > 250 && !document.hidden) note(`PÁGINA PARADA ${Math.round(now - last - 50)} ms`);
    last = now;
  }, 50);
}
