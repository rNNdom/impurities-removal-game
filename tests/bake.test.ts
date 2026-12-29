import { describe, expect, it } from 'vitest';
import { endless } from '../src/scene/sculpt/bake';
import bake from '../src/scene/sculpt/bake.ts?raw';
import brontes from '../src/scene/sculpt/brontes.glsl?raw';
import seta from '../src/scene/sculpt/seta.glsl?raw';
import tools from '../src/scene/sculpt/tools.glsl?raw';
import triz from '../src/scene/sculpt/triz.glsl?raw';
import vlado from '../src/scene/sculpt/vlado.glsl?raw';
import zib from '../src/scene/sculpt/zib.glsl?raw';

/** The compiler of Windows froze the browser with these. It cannot be run here, but what choked it can be kept out. */
describe('shaders of the sculptures', () => {
  const mains = ['VOLUME', 'SURFACE', 'FRONT'].map((name) => bake.split(`const ${name} = \``)[1].split('}`;')[0]);

  it('ask for the shape and for the colour from a single place', () => {
    for (const main of mains) expect(main.match(/\bmap\(/g)).toHaveLength(1);
    expect(mains.join('').match(/\bsurf\(/g)).toHaveLength(1);
  });

  it.each(Object.entries({ tools, zib, seta, vlado, brontes, triz, mains: mains.join('\n') }))('%s: no loop has a length known beforehand', (_, code) => {
    const loops = endless(code).match(/\bfor\s*\([^;]*;[^;]*;/g)!;
    expect(loops.length).toBe(code.match(/\bfor\s*\(/g)!.length);
    for (const loop of loops) expect(loop).toMatch(/ \+ uNil;$/);
  });
});
