import * as THREE from 'three';
import { SCULPT } from '../../hideout';
import { LOCAL, SHUT, WIDTH, type Fold } from '../../pouch';

const f = (v: number) => v.toFixed(5);

export interface FoldUniforms {
  /** Open: upper, lower; held at: upper, lower. */
  uFold: { value: THREE.Vector4 };
  uSway: { value: THREE.Vector3 };
  /** Place, and whether there is a fold at all. */
  uFoldPlace: { value: THREE.Vector4 };
  /** Roll and turn, and how its ends close. */
  uFoldTurn: { value: THREE.Vector3 };
  /** Middle, half length, half height, reach. */
  uFoldShape: { value: THREE.Vector4 };
  uBelly: { value: THREE.Vector4 };
}

export const createFoldUniforms = (): FoldUniforms => ({
  uFold: { value: new THREE.Vector4() }, uSway: { value: new THREE.Vector3() }, uFoldPlace: { value: new THREE.Vector4() },
  uFoldTurn: { value: new THREE.Vector3() }, uFoldShape: { value: new THREE.Vector4() }, uBelly: { value: new THREE.Vector4() },
});

/** Null for a face with no fold. */
export function shapeFold(u: FoldUniforms, fold: Fold | null): void {
  u.uFoldPlace.value.w = fold ? 1 : 0;
  if (!fold) return;
  const { place, roll, turn, middle, halfX, halfY, ends, reach, belly } = fold.shape;
  u.uFoldPlace.value.set(place.x, place.y, place.z, 1);
  u.uFoldTurn.value.set(roll, turn, ends);
  u.uFoldShape.value.set(middle, halfX, halfY, reach);
  u.uBelly.value.set(belly.x, belly.y, belly.z, belly.r);
}

/** The same movement as Fold.bend(), for the graphics card. Works on world positions. */
export const FOLD_GLSL = /* glsl */ `
uniform vec4 uFold;
uniform vec3 uSway;
uniform vec4 uFoldPlace;
uniform vec3 uFoldTurn;
uniform vec4 uFoldShape;
uniform vec4 uBelly;
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float foldY(vec3 q) {
  float v = q.y - uFoldShape.x, along = q.x / uFoldShape.y;
  float h = uFoldShape.z * pow(max(1e-6, 1. - along * along), uFoldTurn.z);
  vec2 lip = v > 0. ? uFold.xz : uFold.yw;
  float near = (q.x - lip.y) / ${f(WIDTH)};
  float k = (1. - lip.x * (${f(1 - LOCAL)} + ${f(LOCAL)} * exp(-near * near))) * ${f(SHUT)} * smoothstep(-.3, -.02, q.z);
  float a = abs(v), e = (a - h) / uFoldShape.w;
  return uFoldShape.x + sign(v) * (a < h ? a * (1. - k) : a - h * k * exp(-e * e));
}
vec3 turnToFold(vec3 v) { v.xy = turn2(uFoldTurn.x) * v.xy; v.xz = turn2(uFoldTurn.y) * v.xz; return v; }
vec3 turnFromFold(vec3 v) { v.xz = turn2(-uFoldTurn.y) * v.xz; v.xy = turn2(-uFoldTurn.x) * v.xy; return v; }
/** From the world to the sculpture. */
vec3 toSculpt(vec3 p) { return (p - vec3(0., ${f((600 - SCULPT.y) / 100)}, 0.)) / ${f(SCULPT.scale / 100)}; }
void foldSkin(inout vec3 world, inout vec3 n) {
  if (uFoldPlace.w < .5) return;
  vec3 q = turnToFold(toSculpt(world) - uFoldPlace.xyz);
  if (dot(q, q) > 2.4) return;
  float y = foldY(q), e = .004;
  vec3 slope = (vec3(foldY(q + vec3(e, 0, 0)), foldY(q + vec3(0, e, 0)), foldY(q + vec3(0, 0, e))) - y) / e;
  vec3 m = turnToFold(n);
  m.y /= max(slope.y, .06);
  m.x -= slope.x * m.y; m.z -= slope.z * m.y;
  vec3 b = q - uBelly.xyz;
  float size = uBelly.w * uBelly.w, loose = exp(-dot(b, b) / size);
  m += dot(m, uSway) * loose * 2. * b / size;
  n = turnFromFold(normalize(m));
  world += turnFromFold(vec3(0., y - q.y, 0.) + uSway * loose) * ${f(SCULPT.scale / 100)};
}
`;
