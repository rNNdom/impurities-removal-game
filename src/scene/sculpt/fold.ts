import { SCULPT } from '../../hideout';
import { FOLD, POUCH } from '../../pouch';

const f = (v: number) => v.toFixed(5);

/** The same movement as bend() in pouch.ts, for the graphics card. Works on world positions. */
export const FOLD_GLSL = /* glsl */ `
uniform vec4 uFold; // open: upper, lower; held at: upper, lower
uniform vec3 uSway;
uniform float uFolds; // 0 for faces without a fold
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float foldY(vec3 q) {
  float v = q.y - ${f(FOLD.middle)};
  float h = ${f(FOLD.halfY)} * sqrt(max(0., 1. - q.x * q.x / ${f(FOLD.halfX ** 2)}));
  vec2 lip = v > 0. ? uFold.xz : uFold.yw;
  float near = (q.x - lip.y) / ${f(FOLD.width)};
  float k = (1. - lip.x * (${f(1 - FOLD.local)} + ${f(FOLD.local)} * exp(-near * near))) * ${f(FOLD.shut)} * smoothstep(-.3, -.02, q.z);
  float a = abs(v), e = (a - h) / ${f(FOLD.reach)};
  return ${f(FOLD.middle)} + sign(v) * (a < h ? a * (1. - k) : a - h * k * exp(-e * e));
}
vec3 turnToPouch(vec3 v) { v.xy = turn2(${f(POUCH.roll)}) * v.xy; v.xz = turn2(${f(POUCH.turn)}) * v.xz; return v; }
vec3 turnFromPouch(vec3 v) { v.xz = turn2(${f(-POUCH.turn)}) * v.xz; v.xy = turn2(${f(-POUCH.roll)}) * v.xy; return v; }
/** From the world to the sculpture. */
vec3 toSculpt(vec3 p) { return (p - vec3(0., ${f((600 - SCULPT.y) / 100)}, 0.)) / ${f(SCULPT.scale / 100)}; }
void foldSkin(inout vec3 world, inout vec3 n) {
  if (uFolds < .5) return;
  const vec3 centre = vec3(${f(POUCH.x)}, ${f(POUCH.y)}, ${f(POUCH.z)});
  vec3 q = turnToPouch(toSculpt(world) - centre);
  if (dot(q, q) > 1.7) return;
  float y = foldY(q), e = .004;
  vec3 slope = (vec3(foldY(q + vec3(e, 0, 0)), foldY(q + vec3(0, e, 0)), foldY(q + vec3(0, 0, e))) - y) / e;
  vec3 m = turnToPouch(n);
  m.y /= max(slope.y, .06);
  m.x -= slope.x * m.y; m.z -= slope.z * m.y;
  vec3 b = q - vec3(${f(FOLD.belly.x)}, ${f(FOLD.belly.y)}, ${f(FOLD.belly.z)});
  float loose = exp(-dot(b, b) / ${f(FOLD.belly.r ** 2)});
  m += dot(m, uSway) * loose * 2. * b / ${f(FOLD.belly.r ** 2)};
  n = turnFromPouch(normalize(m));
  world += turnFromPouch(vec3(0., y - q.y, 0.) + uSway * loose) * ${f(SCULPT.scale / 100)};
}
`;
