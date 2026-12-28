import * as THREE from 'three';

/** Shallow dome facing +Z. The visible outline is cut out of it by the material. */
export function createClogGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(1.4, 16);
  return geometry.translate(0, 0, 0.12);
}

/**
 * Clogged pore seen from above. Its outline and grain are computed per pixel from the same noise
 * as the skin, so it stays as sharp as the skin around it at any zoom.
 */
export function createClogMaterial(noise: THREE.Texture): THREE.Material {
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vClog;\nvarying vec2 vClogSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClog = position.xy;\nvClogSeed = instanceMatrix[3].xy * 3.7;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vClog;\nvarying vec2 vClogSeed;\nuniform sampler2D uNoise;')
      .replace('#include <color_fragment>', /* glsl */ `
#include <color_fragment>
float shape = texture2D(uNoise, vClog * 0.07 + vClogSeed).g;
vec4 grain = texture2D(uNoise, vClog * 0.21 + vClogSeed.yx);
float reach = length(vClog) + (shape - 0.5) * 0.8 + (grain.g - 0.5) * 0.35;
float soft = max(fwidth(reach), 0.02);
float plug = 1.0 - smoothstep(0.8 - soft, 0.8 + soft, reach);
float lip = 1.0 - smoothstep(0.86, 1.08, reach);
vec3 clogColor = mix(vec3(0.05, 0.024, 0.013), vec3(0.17, 0.083, 0.043), smoothstep(0.15, 0.8, reach));
clogColor *= 0.45 + 1.1 * grain.g;
// Oxidised crumbs catching some light
clogColor = mix(clogColor, vec3(0.34, 0.19, 0.1), (1.0 - grain.r) * 0.3);
// The pore wall: a thin, darker fold of skin around the plug
diffuseColor.rgb = mix(vec3(0.42, 0.17, 0.09), diffuseColor.rgb * clogColor, plug);
diffuseColor.a = max(plug * 0.96, lip * 0.42);
if (diffuseColor.a < 0.01) discard;
`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
#include <normal_fragment_maps>
{
  float height = (grain.g * 0.5 - grain.r * 0.12 - reach * 0.35) * plug;
  vec2 slope = vec2(dFdx(height), dFdy(height)) / max(length(fwidth(vClog)), 1e-5);
  normal = normalize(normal - vec3(slope.x, slope.y, 0.0) * 0.8);
}
`);
  };
  return material;
}
