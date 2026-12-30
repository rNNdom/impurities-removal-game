import * as THREE from 'three';
import { SCULPT } from '../../hideout';
import { LOCAL, SHUT, WIDTH, type Fold } from '../../pouch';

const f = (v: number) => v.toFixed(5);

/** Folds that can move on one face at once. */
export const FOLDS = 3;

/** One slot of each per fold; a slot with no fold has its place's w at 0. */
export interface FoldUniforms {
  /** Open: upper, lower; held at: upper, lower. */
  uFold: { value: THREE.Vector4[] };
  uSway: { value: THREE.Vector3[] };
  /** Place, and whether there is a fold at all. */
  uFoldPlace: { value: THREE.Vector4[] };
  /** Roll and turn, and how its ends close. */
  uFoldTurn: { value: THREE.Vector3[] };
  /** Middle, half length, half height, reach. */
  uFoldShape: { value: THREE.Vector4[] };
  uBelly: { value: THREE.Vector4[] };
}

const slots = <T>(make: () => T) => ({ value: Array.from({ length: FOLDS }, make) });

export const createFoldUniforms = (): FoldUniforms => ({
  uFold: slots(() => new THREE.Vector4()), uSway: slots(() => new THREE.Vector3()), uFoldPlace: slots(() => new THREE.Vector4()),
  uFoldTurn: slots(() => new THREE.Vector3()), uFoldShape: slots(() => new THREE.Vector4()), uBelly: slots(() => new THREE.Vector4()),
});

/** Leaves every slot without a fold, until each fold there is says where it is. */
export function clearFolds(u: FoldUniforms): void {
  for (const place of u.uFoldPlace.value) place.w = 0;
}

/** Puts a fold in its slot. */
export function shapeFold(u: FoldUniforms, fold: Fold, slot = 0): void {
  const { place, roll, turn, middle, halfX, halfY, ends, reach, belly } = fold.shape;
  u.uFoldPlace.value[slot].set(place.x, place.y, place.z, 1);
  u.uFoldTurn.value[slot].set(roll, turn, ends);
  u.uFoldShape.value[slot].set(middle, halfX, halfY, reach);
  u.uBelly.value[slot].set(belly.x, belly.y, belly.z, belly.r);
}

/** The same movement as Fold.bend(), for the graphics card, once for each fold there is. Works on world positions. */
export const FOLD_GLSL = /* glsl */ `
uniform vec4 uFold[${FOLDS}];
uniform vec3 uSway[${FOLDS}];
uniform vec4 uFoldPlace[${FOLDS}];
uniform vec3 uFoldTurn[${FOLDS}];
uniform vec4 uFoldShape[${FOLDS}];
uniform vec4 uBelly[${FOLDS}];
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float foldY(vec3 q, vec4 open, vec3 turn, vec4 shape) {
  float v = q.y - shape.x, along = q.x / shape.y;
  float h = shape.z * pow(max(1e-6, 1. - along * along), turn.z);
  vec2 lip = v > 0. ? open.xz : open.yw;
  float near = (q.x - lip.y) / ${f(WIDTH)};
  float k = (1. - lip.x * (${f(1 - LOCAL)} + ${f(LOCAL)} * exp(-near * near))) * ${f(SHUT)} * smoothstep(-.3, -.02, q.z);
  float a = abs(v), e = (a - h) / shape.w;
  return shape.x + sign(v) * (a < h ? a * (1. - k) : a - h * k * exp(-e * e));
}
vec3 turnToFold(vec3 v, vec3 turn) { v.xy = turn2(turn.x) * v.xy; v.xz = turn2(turn.y) * v.xz; return v; }
vec3 turnFromFold(vec3 v, vec3 turn) { v.xz = turn2(-turn.y) * v.xz; v.xy = turn2(-turn.x) * v.xy; return v; }
/** From the world to the sculpture. */
vec3 toSculpt(vec3 p) { return (p - vec3(0., ${f((600 - SCULPT.y) / 100)}, 0.)) / ${f(SCULPT.scale / 100)}; }
void foldOne(vec4 open, vec3 sway, vec4 place, vec3 turn, vec4 shape, vec4 belly, inout vec3 world, inout vec3 n) {
  if (place.w < .5) return;
  vec3 q = turnToFold(toSculpt(world) - place.xyz, turn);
  if (dot(q, q) > 2.4) return;
  float y = foldY(q, open, turn, shape), e = .004;
  vec3 slope = (vec3(foldY(q + vec3(e, 0, 0), open, turn, shape), foldY(q + vec3(0, e, 0), open, turn, shape), foldY(q + vec3(0, 0, e), open, turn, shape)) - y) / e;
  vec3 m = turnToFold(n, turn);
  m.y /= max(slope.y, .06);
  m.x -= slope.x * m.y; m.z -= slope.z * m.y;
  vec3 b = q - belly.xyz;
  float size = belly.w * belly.w, loose = exp(-dot(b, b) / size);
  m += dot(m, sway) * loose * 2. * b / size;
  n = turnFromFold(normalize(m), turn);
  world += turnFromFold(vec3(0., y - q.y, 0.) + sway * loose, turn) * ${f(SCULPT.scale / 100)};
}
void foldSkin(inout vec3 world, inout vec3 n) {
  for (int i = 0; i < ${FOLDS}; i++) foldOne(uFold[i], uSway[i], uFoldPlace[i], uFoldTurn[i], uFoldShape[i], uBelly[i], world, n);
}
`;
