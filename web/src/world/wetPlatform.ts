import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { Engine } from '../core/Engine';

const REFLECTION_LAYER = 6;

const wetShader = {
  name: 'MetroWetStone',
  uniforms: {
    textureMatrix: { value: null },
    tDiffuse: { value: null },
    color: { value: null },
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 vReflection;
    varying vec2 vPatch;
    varying vec3 vWorld;
    void main() {
      vReflection = textureMatrix * vec4(position, 1.0);
      vPatch = uv * 2.0 - 1.0;
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    varying vec4 vReflection;
    varying vec2 vPatch;
    varying vec3 vWorld;
    void main() {
      vec2 p = vPatch;
      float edge = length(p) + 0.12 * sin(p.x * 13.0 + p.y * 4.0) + 0.09 * cos(p.y * 10.0 - p.x * 8.0);
      float wet = 1.0 - smoothstep(0.68, 1.02, edge);
      if (wet < 0.005) discard;
      vec2 st = vReflection.xy / vReflection.w;
      st += 0.0014 * vec2(sin(p.y * 53.0 + p.x * 27.0), cos(p.x * 47.0 - p.y * 29.0));
      vec3 reflected = texture2D(tDiffuse, clamp(st, vec2(0.0), vec2(1.0))).rgb;
      reflected = 0.5 * reflected + 0.25 * (texture2D(tDiffuse, st + vec2(0.001,0.007)).rgb
        + texture2D(tDiffuse, st - vec2(0.001,0.007)).rgb);
      float fresnel = pow(1.0 - abs(normalize(cameraPosition - vWorld).y), 3.0);
      gl_FragColor = vec4(reflected * 0.71 + vec3(0.017, 0.022, 0.025), wet * (0.095 + 0.235 * fresnel));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** Render the local fixtures into a small planar target only when a nearby
 * player can see the damp patch. The selected layer excludes street meshes,
 * characters, most LED displays and the reflector plane itself. */
export function createWetPlatform(engine: Engine, scene: THREE.Scene, x: number, y: number, z: number, hall = false) {
  const layer = hall ? 7 : REFLECTION_LAYER;
  const mask = hall ? /M_Hall_(Gate|Pier|Wall|Light|Slats)/ : /M_(Column_|Glass_PSD|Steel_|Ceiling_Alu|Light_Linear|Wall_Enamel|PSD_Header)/;
  const bounds = new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse(node => {
    const light = node as THREE.Light;
    if (light.isLight) node.layers.enable(layer);
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (!materials.some(material => mask.test(material.name))) return;
    bounds.setFromObject(node);
    if (bounds.max.y < y + (hall ? 5 : 4) && bounds.max.x > x - 28 && bounds.min.x < x + 28) node.layers.enable(layer);
  });
  const reflector = new Reflector(new THREE.PlaneGeometry(hall ? 13 : 7.6, hall ? 6.2 : 2.2), {
    textureWidth: 320, textureHeight: 160, multisample: 0, clipBias: 0.003, shader: wetShader,
  });
  reflector.name = hall ? 'hall-wet-stone' : 'platform-wet-stone';
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(x, y + 0.009, z);
  const material = reflector.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  reflector.renderOrder = 2;
  const capture = reflector.onBeforeRender;
  let lastUpdate = -Infinity;
  reflector.onBeforeRender = function (renderer, world, camera, geometry, material, group) {
    const now = performance.now();
    if (now - lastUpdate < (engine.quality === 'high' ? 90 : 170)) return;
    const reflected = reflector.getReflectionCamera(camera);
    reflected.layers.set(layer);
    lastUpdate = now;
    capture.call(this, renderer, world, camera, geometry, material, group);
  };
  reflector.visible = false;
  scene.add(reflector);
  return reflector;
}
