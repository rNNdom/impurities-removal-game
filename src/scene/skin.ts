import * as THREE from 'three';
import type { Character, Tint } from '../character';
import { createFoldUniforms, FOLD_GLSL, type FoldUniforms } from './sculpt/fold';
import grain from './sculpt/tools.glsl?raw';
import { ORIGIN, UNIT } from '../head';
import { createNoiseTexture, LAYER_AREA, type SkinLayers } from './layers';

/** Soft bumps and dents that follow the tools. Those of lesions are baked in the aBump attribute. */
export const TOOL_DENTS = 4;

export interface SkinUniforms extends FoldUniforms {
  uDents: { value: THREE.Vector4[] };
  uDentHeight: { value: number[] };
  uSmile: { value: number };
  /** Where a smile lifts the skin: corner of the mouth (xy) and cheek (zw), in world units. */
  uSmileAt: { value: THREE.Vector4 };
  uNoise: { value: THREE.Texture };
  /** Colour of the light that goes through the skin. */
  uGlow: { value: THREE.Color };
  /** Only for sculpted faces, like the fold. */
  uClean: { value: number };
  /** Middle of the mouth, sideways. */
  uMouth: { value: number };
  /** Stains of sebum on a sculpted face: middle in the space of the sculpture and how far each spreads (0: none). */
  uStains: { value: THREE.Vector4[] };
}

/** Most stains of sebum one face can have at once. */
export const STAINS = 24;

const VERTEX_HEAD = /* glsl */ `
#include <common>
attribute vec2 aFace;
attribute float aFront;
attribute vec4 aBump; // slope, height
varying vec2 vFace;
varying float vFront;
varying float vTilt;
uniform vec4 uDents[${TOOL_DENTS}];
uniform float uDentHeight[${TOOL_DENTS}];
uniform float uSmile;
uniform vec4 uSmileAt;
uniform sampler2D uLayerA;
uniform sampler2D uLayerB;
vec2 layerUv(vec2 p) {
  return (p - vec2(${LAYER_AREA.x}., ${LAYER_AREA.y}.)) / vec2(${LAYER_AREA.w}., ${LAYER_AREA.h}.);
}
`;

const VERTEX_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
vec3 skinNormal = objectNormal;
float dentHeight = aBump.w;
vec3 dentSlope = aBump.xyz;
for (int i = 0; i < ${TOOL_DENTS}; i++) {
  if (uDentHeight[i] == 0.0) continue;
  vec3 d = position - uDents[i].xyz;
  float r2 = uDents[i].w * uDents[i].w;
  float h = uDentHeight[i] * exp(-dot(d, d) / r2);
  dentHeight += h;
  dentSlope -= 2.0 * h * d / r2;
}
objectNormal = normalize(skinNormal - (dentSlope - skinNormal * dot(skinNormal, dentSlope)));
`;

const VERTEX_POSITION = /* glsl */ `
#include <begin_vertex>
vFace = aFace;
vFront = aFront;
vTilt = skinNormal.z;
vec4 coatA = texture2D(uLayerA, layerUv(aFace)) * aFront;
transformed += skinNormal * (dentHeight + smoothstep(0.2, 0.7, coatA.b) * 0.09 + coatA.a * 0.025);
float corner = exp(-pow((abs(position.x) - uSmileAt.x) / 0.36, 2.0) - pow((position.y - uSmileAt.y) / 0.32, 2.0)) * aFront;
transformed.y += uSmile * corner * 0.32;
transformed.x += sign(position.x) * uSmile * corner * 0.12;
float cheek = exp(-pow((abs(position.x) - uSmileAt.z) / 0.6, 2.0) - pow((position.y - uSmileAt.w) / 0.5, 2.0)) * aFront;
transformed += skinNormal * uSmile * cheek * 0.09;
`;

const FRAGMENT_HEAD = /* glsl */ `
#include <common>
varying vec2 vFace;
varying float vFront;
varying float vTilt;
uniform sampler2D uLayerA;
uniform sampler2D uLayerB;
uniform sampler2D uNoise;
uniform vec3 uGlow;
vec2 layerUv(vec2 p) {
  return (p - vec2(${LAYER_AREA.x}., ${LAYER_AREA.y}.)) / vec2(${LAYER_AREA.w}., ${LAYER_AREA.h}.);
}
struct Coat { float foam; float cream; float dust; float flakes; float height; };
Coat coatAt(vec2 p) {
  vec4 a = texture2D(uLayerA, layerUv(p)) * vFront;
  vec4 b = texture2D(uLayerB, layerUv(p)) * vFront;
  vec4 coarse = texture2D(uNoise, p / 150.0);
  vec4 fine = texture2D(uNoise, p / 58.0);
  vec4 pores = texture2D(uNoise, p / 96.0);
  vec4 micro = texture2D(uNoise, p / 27.0); // only resolves when zoomed right in
  Coat c;
  c.foam = smoothstep(0.22, 0.42, a.b + (coarse.g - 0.5) * 0.35 * step(0.01, a.b));
  c.cream = smoothstep(0.08, 0.5, a.a + (coarse.g - 0.5) * 0.3 * step(0.01, a.a));
  c.dust = clamp(b.b * (0.35 + 1.1 * coarse.g), 0.0, 1.0);
  c.flakes = smoothstep(0.62, 0.69, coarse.g * 0.55 + fine.g * 0.45 + b.a * 0.1) * smoothstep(0.1, 0.5, b.a);
  // The texture is projected from the front: fade it out where it would stretch
  float skin = (pores.r * 0.2 + fine.g * 0.45 + micro.r * 0.05 + micro.g * 0.08) * smoothstep(0.25, 0.75, vTilt);
  float cover = max(c.foam, c.cream * 0.8);
  c.height = skin * (1.0 - cover)
    + c.foam * (5.0 + fine.a * 2.6 + coarse.a * 2.4)
    + c.cream * (1.4 + coarse.g * 2.6)
    + c.flakes * 0.9 * (1.0 - cover)
    + c.dust * fine.b * 0.5;
  return c;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
#include <map_fragment>
Coat coat = coatAt(vFace);
vec4 skinA = texture2D(uLayerA, layerUv(vFace)) * vFront;
vec4 grain = texture2D(uNoise, vFace / 96.0);
vec4 clump = texture2D(uNoise, vFace / 95.0);
diffuseColor.rgb *= 0.95 + 0.05 * grain.r + (clump.g - 0.5) * 0.12;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.42, 0.38), skinA.r * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.58, 0.43), coat.flakes * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.2, 0.15) * (0.7 + 0.6 * grain.b), coat.dust * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.94, 0.95), coat.cream * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.96), coat.foam);
float bare = 1.0 - max(coat.foam, coat.cream);
`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = 0.56 + 0.1 * clump.g;
roughnessFactor = mix(roughnessFactor, 0.34, skinA.g);
roughnessFactor = mix(roughnessFactor, 0.95, max(coat.dust, coat.flakes) * bare);
roughnessFactor = mix(roughnessFactor, 0.3, coat.cream);
roughnessFactor = mix(roughnessFactor, 0.7, coat.foam);
`;

const FRAGMENT_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  // Bump mapping from the height already computed for this pixel: evaluating it again per axis tripled the cost
  vec2 dH = clamp(vec2(dFdx(coat.height), dFdy(coat.height)), -3.0, 3.0);
  vec3 sx = dFdx(-vViewPosition) * 100.0;
  vec3 sy = dFdy(-vViewPosition) * 100.0;
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  if (abs(det) > 1e-9) normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
}
`;

const FRAGMENT_EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
  // Cheap subsurface scattering: light, red unless they are not human, bleeding through where the skin turns away.
  float facing = saturate(dot(normal, normalize(vViewPosition)));
  totalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.12 + 0.5 * pow(1.0 - facing, 2.0)) * bare;
}
`;

export interface Skin {
  material: THREE.MeshStandardMaterial;
  uniforms: SkinUniforms;
}

/**
 * For sculpted faces: colour and shade come with the mesh, one fold moves, and its inside is dirty until it is emptied.
 * Everything that settles on the skin works as on the rest.
 */
function sculpted(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec3 aExtra;\nvarying vec3 vExtra;\nvarying vec3 vRest;\nuniform float uMouth;\n${FOLD_GLSL}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 folded = position;
vExtra = aExtra;
vRest = toSculpt(position);
foldSkin(folded, objectNormal);`)
    .replace('vec3 d = position - uDents', 'vec3 d = folded - uDents')
    .replace('#include <begin_vertex>', 'vec3 transformed = folded;')
    .replaceAll('abs(position.x)', 'abs(position.x - uMouth)').replaceAll('sign(position.x)', 'sign(position.x - uMouth)');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vExtra;\nvarying vec3 vRest;\nuniform float uClean;\nuniform vec4 uStains[${STAINS}];\n${grain.replace(/#define PI.*/, '')}`)
    .replace('#include <map_fragment>', `diffuseColor.rgb = vColor.rgb;
float inside = smoothstep(.6, .9, vExtra.z);
// Sebum is a stain on the flesh, ragged at the edge and thicker towards the middle
float stain = 0.;
for (int i = 0; i < ${STAINS}; i++) {
  vec4 s = uStains[i];
  if (s.w <= 0.) continue;
  float ragged = 1. + .45 * (vn(vRest * 16. + float(i) * 7.3) - .5) + .2 * (vn(vRest * 41. + float(i)) - .5);
  stain = max(stain, smoothstep(1., .62, length(vRest - s.xyz) / (s.w * ragged)));
}
vec3 grease = mix(vec3(.8, .6, .17), vec3(.96, .8, .34), vn(vRest * 26.)) * (.85 + .3 * vn(vRest * 70.));
{
  float dirty = inside * (1. - uClean);
  vec3 c = diffuseColor.rgb;
  // Rinsed, the flesh keeps its own colour: a red of its own would look like a wound
  c *= mix(1., .9 + .2 * vn(vRest * 9.), inside * uClean);
  // A greasy film, too even to be taken for something to scrape off
  c = mix(c, vec3(.34, .17, .05), smoothstep(.35, .75, fbm(vRest * 6.)) * .45 * dirty);
  diffuseColor.rgb = max(vec3(0.), mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.28));
  diffuseColor.rgb = mix(diffuseColor.rgb, grease, stain * .92);
}`)
    .replace('#include <color_fragment>', '')
    .replace('roughnessFactor = 0.56 + 0.1 * clump.g;', 'roughnessFactor = mix(mix(.46 + .1 * clump.g, .24, inside), .1, stain);')
    // Smooth and wet inside, without the grain of the skin
    .replace('vec2(dFdx(coat.height), dFdy(coat.height))', 'vec2(dFdx(coat.height), dFdy(coat.height)) * (1. - .85 * inside)')
    // A stain catches the light even deep in a fold, or it would be lost in the dark
    .replace('#include <aomap_fragment>', `float shade = max(vExtra.x, mix(.22, .55, stain));
reflectedLight.indirectDiffuse *= pow(vec3(shade), vec3(.75, 1.15, 1.25));
reflectedLight.indirectSpecular *= shade;
reflectedLight.directDiffuse *= mix(.45, 1., shade);
reflectedLight.directSpecular *= smoothstep(.05, .5, shade);`);
}

/** For the parts of a sculpture that are not skin: cloth, hair, teeth and metal, each as rough as it was modelled. */
export function createSculptMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  material.customProgramCacheKey = () => 'sculpted-rest';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aExtra;\nvarying vec3 vExtra;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvExtra = aExtra;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vExtra;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(.08, vExtra.y);')
      .replace('#include <aomap_fragment>', `float shade = max(vExtra.x, .15);
reflectedLight.indirectDiffuse *= shade;
reflectedLight.indirectSpecular *= shade;
reflectedLight.directDiffuse *= mix(.5, 1., shade);`);
  };
  return material;
}

/** The shadow of a sculpted face has to fold too. */
export function createFoldingShadow(uniforms: SkinUniforms): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial();
  material.onBeforeCompile = (shader) => {
    const { uFold, uSway, uFoldPlace, uFoldTurn, uFoldShape, uBelly } = uniforms;
    Object.assign(shader.uniforms, { uFold, uSway, uFoldPlace, uFoldTurn, uFoldShape, uBelly });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${FOLD_GLSL}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 ignored = normal; foldSkin(transformed, ignored);');
  };
  return material;
}

/** One material for every character: dressSkin() gives it a face. Sculpted ones have another, that shares its uniforms. */
export function createSkinMaterial(layers: SkinLayers, shared?: SkinUniforms): Skin {
  const uniforms = shared ?? {
    uDents: { value: Array.from({ length: TOOL_DENTS }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uDentHeight: { value: new Array<number>(TOOL_DENTS).fill(0) },
    uSmile: { value: 0 },
    uSmileAt: { value: new THREE.Vector4() },
    uLayerA: { value: layers.textures[0] },
    uLayerB: { value: layers.textures[1] },
    uNoise: { value: createNoiseTexture() },
    uGlow: { value: new THREE.Color() },
    ...createFoldUniforms(),
    uClean: { value: 0 },
    uStains: { value: Array.from({ length: STAINS }, () => new THREE.Vector4()) },
    uMouth: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.55, vertexColors: !!shared });
  if (shared) material.customProgramCacheKey = () => 'sculpted';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_HEAD)
      .replace('#include <beginnormal_vertex>', VERTEX_NORMAL)
      .replace('#include <begin_vertex>', VERTEX_POSITION);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <map_fragment>', FRAGMENT_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGHNESS)
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE);
    if (shared) sculpted(shader);
  };
  return { material, uniforms };
}

/** Paints a character on the skin. Returns the texture it replaces, for the caller to dispose of. */
export function dressSkin({ material, uniforms }: Skin, c: Character): THREE.Texture | null {
  const before = material.map;
  if (!c.sculpture) material.map = paintSkin(c); // the others bring their colours
  uniforms.uGlow.value.setRGB(0.5, 0.13, 0.07);
  if (c.palette.blood) uniforms.uGlow.value.set(c.palette.blood).multiplyScalar(0.7);
  uniforms.uMouth.value = (c.mouth.x - ORIGIN.x) * UNIT;
  const { cheeks } = c.relief.bumps;
  uniforms.uSmileAt.value.set(
    (c.mouth.rx - 12) * UNIT, (ORIGIN.y - c.mouth.y) * UNIT, (cheeks.x - 15) * UNIT, (ORIGIN.y - cheeks.y - 15) * UNIT);
  return before;
}

/** Skin pigment: blush, lips, stubble shadow and freckles, in face plane coordinates. */
function paintSkin(c: Character): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d')!;
  const { palette } = c;
  ctx.fillStyle = palette.skin;
  ctx.fillRect(0, 0, 1000, 1200);
  const glow = (x: number, y: number, rx: number, ry: number, color: string, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${color},${alpha})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  };
  const { pigment, mouth } = c;
  const { cheeks, sockets, nostrils, noseTip } = c.relief.bumps;
  const tinted = (x: number, y: number, rx: number, ry: number, [color, alpha]: Tint, share = 1) =>
    glow(x, y, rx, ry, color, alpha * share);
  tinted(500, 370, 280, 110, pigment.forehead);
  tinted(500, noseTip.y + 6, 100, 70, pigment.nose);
  for (const side of [-1, 1]) {
    tinted(500 + side * (cheeks.x + 15), cheeks.y + 10, 125, 95, pigment.cheeks);
    tinted(500 + side * sockets.x, sockets.y + 5, 105, 66, pigment.sockets);
    glow(500 + side * nostrils.x, nostrils.y + 3, 17, 12, '40,12,8', 0.95);
    tinted(500 + side * 210, mouth.y - 20, 130, 130, pigment.stubble, 0.92);
  }
  tinted(500, mouth.y + 85, 200, 90, pigment.stubble);
  tinted(500, mouth.y - 65, 130, 38, pigment.stubble, 0.7);
  const { count, size, tint } = pigment.spots;
  for (let i = 0; i < count; i++) {
    const a = Math.sin(i * 127.1) * 43758.5;
    const b = Math.sin(i * 311.7) * 24634.6;
    const r = size + (i % 3);
    tinted(280 + (a - Math.floor(a)) * 440, 560 + (b - Math.floor(b)) * 160, r, r, tint);
  }
  // The bottom of a wrinkle is a little darker than the light alone would make it
  ctx.filter = 'blur(3px)';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { points, depth, width } of c.relief.creases)
    for (const side of [-1, 1]) {
      ctx.strokeStyle = `rgba(120,50,38,${depth * 0.022})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const p of points) ctx.lineTo(500 + side * p.x, p.y);
      ctx.stroke();
    }
  // Lips
  const { x, y, rx } = mouth;
  const [w, h] = [rx / 98, mouth.ry / 34];
  ctx.filter = 'blur(2px)'; // ignored where unsupported: only the lip edge gets crisper
  ctx.fillStyle = palette.lips;
  ctx.beginPath();
  ctx.moveTo(x - rx, y);
  ctx.bezierCurveTo(x - 58 * w, y - 22 * h, x - 26 * w, y - 32 * h, x, y - 22 * h);
  ctx.bezierCurveTo(x + 26 * w, y - 32 * h, x + 58 * w, y - 22 * h, x + rx, y);
  ctx.bezierCurveTo(x + 60 * w, y + 40 * h, x - 60 * w, y + 40 * h, x - rx, y);
  ctx.fill();
  ctx.strokeStyle = palette.mouthLine;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - rx + 2, y);
  ctx.quadraticCurveTo(x, y + 3, x + rx - 2, y);
  ctx.stroke();
  ctx.filter = 'none';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
