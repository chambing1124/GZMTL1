import * as THREE from 'three';
import type { Assets } from '../core/Assets';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

type Interior = 'train' | 'platform';
const reflections = new WeakMap<THREE.WebGLRenderer, Map<Interior, THREE.WebGLRenderTarget>>();
const textures = new Map<string, THREE.Texture>();

/** Pre-filter once per renderer. Explicit material probes travel with the train
 * and keep the underground hall from reflecting the outdoor sky. */
function interiorReflection(renderer: THREE.WebGLRenderer, interior: Interior): THREE.Texture {
  let cache = reflections.get(renderer);
  if (!cache) {
    cache = new Map();
    reflections.set(renderer, cache);
    const targets = cache;
    renderer.domElement.addEventListener('webglcontextlost', () => {
      for (const target of targets.values()) target.dispose();
      targets.clear();
    });
  }
  const cached = cache.get(interior);
  if (cached) return cached.texture;

  // The platform uses the official RoomEnvironment addon. The narrow car
  // needs its own long light strips and dark window bands in the reflection.
  const room = interior === 'platform' ? new RoomEnvironment() : cabinEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    const target = generator.fromScene(room, 0.04, 0.05, 80, { size: 128 });
    target.texture.name = interior + ' interior reflection';
    target.texture.userData.shared = true;
    cache.set(interior, target);
    return target.texture;
  } finally {
    generator.dispose();
    room.dispose();
  }
}

function cabinEnvironment() {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const materials: THREE.Material[] = [];
  const panel = (color: number, intensity: number, y: number, z: number, w: number, h: number, d: number, side: THREE.Side = THREE.FrontSide) => {
    const material = new THREE.MeshBasicMaterial({ side });
    material.color.setHex(color).multiplyScalar(intensity);
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(0, y, z);
    mesh.scale.set(w, h, d);
    scene.add(mesh);
  };
  panel(0xe2ded5, 0.28, 0, 0, 25, 2.2, 3.2, THREE.BackSide);
  panel(0x636873, 0.14, -1.06, 0, 24.9, 0.04, 3.15);
  for (const side of [-1, 1]) {
    panel(0xfff7e9, 12, 1.04, side * 0.59, 22, 0.05, 0.14);
    panel(0x293644, 0.42, 0.19, side * 1.58, 22, 0.71, 0.028);
  }
  return Object.assign(scene, { dispose() {
    geometry.dispose();
    for (const material of materials) material.dispose();
  } });
}

function makeTexture(name: string, width: number, height: number, fill: (u: number, v: number, pixel: number) => number) {
  const cached = textures.get(name);
  if (cached) return cached;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const value = fill((x + 0.5) / width, (y + 0.5) / height, i / 4);
    pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.round(value * 255);
    pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.name = name;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.userData.shared = true;
  texture.needsUpdate = true;
  textures.set(name, texture);
  return texture;
}

function floorOcclusion(interior: Interior) {
  const smooth = THREE.MathUtils.smoothstep;
  const texture = interior === 'train'
    ? makeTexture('L1 vinyl seat contact AO', 512, 64, (u, v) => {
        const x = (u - 0.5) * 22.8;
        const side = Math.abs(v - 0.5) * 3;
        const door = THREE.MathUtils.clamp(Math.round(x / 4.6), -2, 2) * 4.6;
        const belowBench = smooth(Math.abs(x - door), 0.76, 1.24) * smooth(side, 0.69, 1.16);
        return 1 - 0.56 * belowBench - 0.12 * smooth(side, 1.23, 1.5);
      })
    : makeTexture('L1 platform column contact AO', 128, 128, (u, v) => {
        const x = (u - 0.5) * 9;
        const side = Math.abs(v - 0.5) * 11.52;
        const column = 1 - smooth(Math.hypot(x, side - 2.7), 0.36, 1.28);
        return 1 - 0.58 * column - 0.35 * smooth(side, 5.15, 5.76);
      });
  texture.channel = 1;
  return texture;
}

function floorCoordinates(mesh: THREE.Mesh, width: number, depth: number, tile: number) {
  const geometry = mesh.geometry.clone();
  geometry.userData.shared = false;
  const pos = geometry.attributes.position;
  const ao = new Float32Array(pos.count * 2);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    ao[2 * i] = pos.getX(i) / width + 0.5;
    ao[2 * i + 1] = pos.getZ(i) / depth + 0.5;
    uv[2 * i] = pos.getX(i) / tile;
    uv[2 * i + 1] = pos.getZ(i) / tile;
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(ao, 2));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geometry;
}

type Surface = { color: THREE.Texture; roughness: THREE.Texture; normal: THREE.Texture };

async function loadSurface(assets: Assets, name: string): Promise<Surface> {
  const file = (suffix: string) => '/assets/textures/metro/' + name + '_' + suffix + '.webp';
  const [color, roughness, normal] = await Promise.all([
    assets.texture(file('color')), assets.texture(file('rough'), { srgb: false }), assets.texture(file('normal'), { srgb: false }),
  ]);
  for (const texture of [color, roughness, normal]) texture.userData.shared = true;
  return { color, roughness, normal };
}

function applySurface(material: THREE.MeshStandardMaterial, surface: Surface, relief: number) {
  material.color.set(0xffffff);
  material.map = surface.color;
  material.normalMap = surface.normal;
  material.normalScale.setScalar(relief);
  material.roughness = 1;
  material.roughnessMap = surface.roughness;
  material.metalness = 1;
  material.metalnessMap = surface.roughness;
}

// Project the reflected view ray onto the strip lights. A rough finish
// spreads their luminance into broad highlights without another scene pass.
function polishedFloor(mat: THREE.MeshStandardMaterial, kind: Interior | 'hall') {
  const train = kind === 'train', hall = kind === 'hall';
  const depth = train ? '3.0' : hall ? '28.0' : '11.52';
  const height = train ? '2.08' : hall ? '4.12' : '3.15';
  const offset = train ? '0.59' : hall ? '4.0' : '1.65';
  mat.customProgramCacheKey = () => 'polished-floor-' + kind;
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float across;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n across = (uv1.y - 0.5) * ' + depth + ';');
    shader.fragmentShader = 'varying float across;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      // Occlusion affects direct strip lighting too, including at grazing angles.
      float contact = texture2D(aoMap, vAoMapUv).r;
      float lateral = abs(across);
      float pool = ${train ? '1.0 - 0.38 * smoothstep(0.55, 1.28, lateral)' :
        hall ? '0.53 + 0.24 / (1.0 + 0.42 * pow(abs(mod(lateral - 1.0, 6.0) - 3.0), 2.0))' :
        '0.77 + 0.26 / (1.0 + 0.72 * pow(abs(lateral - 1.65), 2.0))'};
      outgoingLight *= mix(0.26, 1.0, contact) * pool;
      float hitZ = abs(across + ray.z * ${height} / max(0.08, ray.y));
      float aisle = abs(hitZ - ${offset});
      ${hall ? 'aisle = min(aisle, abs(hitZ - 10.0));' : ''}
      float blur = ${train ? '0.14' : '0.27'} + roughnessFactor * roughnessFactor * ${train ? '1.2' : '3.2'};
      float line = 1.0 / (1.0 + 2.5 * aisle * aisle / (blur * blur));
      float gloss = (1.0 - roughnessFactor) * smoothstep(0.035, 0.17, ray.y);
      outgoingLight += vec3(1.0, 0.94, 0.83) * gloss * contact * line * ${train ? '0.195' : '0.24'};
      #include <opaque_fragment>
    `);
  };
}

// Shade the ceiling recess, foot and head of enamel panels and
// reflected strip lights in local space, even on moving train instances.
function fixtureShading(mat: THREE.MeshStandardMaterial, name: string) {
  const effects: Record<string, string> = {
    M_Hall_Wall: 'outgoingLight *= 0.42 + 0.32 * smoothstep(0.0, 1.3, p.y) - 0.31 * smoothstep(2.85, 4.2, p.y);',
    M_Hall_Pier: 'outgoingLight *= 0.28 + 0.21 * smoothstep(0.12, 0.85, p.y) - 0.29 * smoothstep(3.35, 4.2, p.y);',
    M_Hall_Slats: 'outgoingLight *= 0.56 + 0.38 / (1.0 + 1.9 * pow(abs(mod(abs(p.z)-1.0, 6.0)-3.0), 2.0));',
    M_Hall_Gate: 'outgoingLight *= vec3(1.0,0.95,0.86) * (0.20 + 0.33 * smoothstep(0.0, 0.94, p.y));',
    M_Column_Enamel: 'outgoingLight *= vec3(1.0,0.96,0.88) * (0.92 - 0.48 * smoothstep(0.94,1.59,abs(p.y)));',
    M_PSD_HeaderPaint: `
      outgoingLight += vec3(0.62,0.59,0.54) * (0.82+0.18*abs(normal.z));
    `,
    M_Glass_PSD: `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float glow = 1.0-smoothstep(0.01,0.27,abs(r.y-0.23));
      float height = p.y < -3.0 ? p.y+8.6 : p.y;
      vec2 opposite = p.xy + r.xy * (10.6/max(.13,abs(r.z)));
      float pier = abs(mod(opposite.x+4.5,9.0)-4.5);
      float strip = 1.0-smoothstep(.025,.19,abs(height+4.15*r.y/max(.13,abs(r.z))-3.15));
      float reflection = .046*(1.-smoothstep(.29,.57,pier))+.12*strip;
      float farY = height + 10.6*r.y/max(.13,abs(r.z));
      reflection += .053*smoothstep(2.12,2.26,farY)*(1.-smoothstep(2.68,2.86,farY));
      outgoingLight = outgoingLight*.71 + vec3(1.,.96,.87)*(.009+.024*glow+reflection);
    `,
    M_TrainInt_Ceiling: `
      float edge = smoothstep(0.72,1.4,abs(p.z));
      outgoingLight = outgoingLight * 0.61 + vec3(0.107,0.105,0.099)*(1.0-0.38*edge);
    `,
    M_TrainInt_Divider: 'outgoingLight *= 0.58 + 0.35 * smoothstep(0.0,0.78,p.y);',
    M_TrainInt_Seat: 'outgoingLight *= 0.62 + 0.29 * smoothstep(0.0,0.19,abs(abs(p.z)-1.31)+abs(p.y-0.49));',
    M_Train_Glass: `
      vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      vec2 hit = p.xy + r.xy * (2.78 / max(0.16, abs(r.z)));
      float post = abs(mod(hit.x+2.3,4.6)-2.3);
      float rail = 1.0 - smoothstep(0.014,0.06,abs(post-0.82));
      float rim = 1.0 - smoothstep(0.0,0.045,abs(hit.y-1.88));
      float wall = smoothstep(1.65,1.83,hit.y) * (1.0-smoothstep(2.05,2.17,hit.y));
      float bay = smoothstep(.73,.87,post);
      float seatBack = smoothstep(.43,.5,hit.y)*(1.-smoothstep(.86,.94,hit.y));
      float seatLip = 1.-smoothstep(.018,.071,abs(hit.y-.47));
      float divider = (1.-smoothstep(.045,.16,abs(post-.82)))*(1.-smoothstep(.99,1.08,hit.y));
      float door = (1.-bay)*(.24+.76*smoothstep(.49,.67,post));
      float windowEdge = 1.-smoothstep(.02,.08,abs(hit.y-.91));
      float moulding = abs(fract((post-.85)*2.069)-.5);
      float scallop = .78 + .22*smoothstep(.02,.17,moulding);
      float seatBase = smoothstep(.05,.14,hit.y)*(1.-smoothstep(.32,.44,hit.y));
      float upright = 1.-smoothstep(.014,.05,abs(mod(hit.x+2.3,4.6)-2.3));
      float sling = abs(mod(hit.x+.31,.62)-.31);
      float hoop = length(vec2(sling,hit.y-1.65));
      float strap = (1.-smoothstep(.007,.02,abs(hoop-.044)))+
        (1.-smoothstep(.009,.021,sling))*smoothstep(1.69,1.73,hit.y)*(1.-smoothstep(1.85,1.89,hit.y));
      float mullion = 1.-smoothstep(.02,.067,abs(post-.996));
      float glass = smoothstep(.94,1.06,post)*smoothstep(.89,.98,hit.y)*(1.-smoothstep(1.63,1.71,hit.y));
      float bounce = bay*(scallop*(.097*seatBack+.084*seatLip)+.014*windowEdge+.016*seatBase)
        +.069*divider+.041*door+.037*upright+.023*mullion+.012*glass;
      bounce *= .56+.44*smoothstep(.15,.6,abs(r.z));
      outgoingLight *= .55;
      outgoingLight += vec3(.081,.054,.018)*strap*bay;
      float falloff = smoothstep(.1,.34,abs(r.z));
      outgoingLight += vec3(.99,.965,.91)*falloff*(bounce+.046*rail+.055*rim+.048*wall);
    `,
  };
  const effect = effects[name];
  if (!effect) return;
  mat.customProgramCacheKey = () => 'fixture-' + name;
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 fixturePosition;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n fixturePosition = position;' + (name === 'M_Column_Enamel' ? 'fixturePosition.y = uv.y * 1.5 - 1.675;' : ''));
    shader.fragmentShader = 'varying vec3 fixturePosition;\n' + shader.fragmentShader.replace('#include <opaque_fragment>',
      '{vec3 p=fixturePosition;\n' + effect + '}\n#include <opaque_fragment>');
  };
}

function hallOcclusion() {
  const ao = makeTexture('Hall gate and pier contact', 1024, 384, (u, v) => {
    const x = (u - 0.5) * 128, z = Math.abs(v - 0.5) * 28;
    const smooth = THREE.MathUtils.smoothstep;
    const pier = Math.max(Math.abs(x - 9 * Math.round(x / 9)), Math.abs(z - 7));
    const lane = Math.abs(z - 1.1 - 2.1 * Math.round((z - 1.1) / 2.1));
    const gate = Math.max(Math.abs(x - 24) - 0.55, lane);
    return 1 - 0.56 * (1 - smooth(pier, 0.4, 1.22)) * Number(Math.abs(x) > 2 && x < 56)
      - 0.58 * (1 - smooth(gate, 0.14, 0.68)) * Number(z < 10.1) - 0.42 * smooth(z, 12.6, 14);
  });
  ao.channel = 1;
  return ao;
}

function columnCoordinates(mesh: THREE.Mesh) {
  const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  geometry.userData.shared = false;
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const u = [0, 1, 2].map(j => Math.atan2(pos.getZ(i + j), pos.getX(i + j)) / (2 * Math.PI) + 0.5);
    if (Math.max(...u) - Math.min(...u) > 0.5) for (let j = 0; j < 3; j++) if (u[j] < 0.5) u[j] += 1;
    for (let j = 0; j < 3; j++) {
      uv[2 * (i + j)] = u[j] * 2;
      uv[2 * (i + j) + 1] = pos.getY(i + j) / 1.5;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geometry;
}

/** Clone cached glTF materials before tuning. The station and ride use the same
 * material rules, but the legacy kit and outdoor materials are left independent. */
export async function finishMetroInterior(root: THREE.Object3D, renderer: THREE.WebGLRenderer, assets: Assets, interior: Interior) {
  const train = interior === 'train';
  const [floorSurface, columnSurface, lightMap, brushed, painted, satin] = await Promise.all([
    loadSurface(assets, train ? 'vinyl' : 'granite'),
    train ? null : loadSurface(assets, 'enamel'),
    assets.texture('/assets/textures/metro/' + interior + '_light.png', { srgb: false, wrap: false }),
    loadSurface(assets, 'brushed_steel'),
    loadSurface(assets, 'painted_steel'),
    loadSurface(assets, 'satin'),
  ]);
  lightMap.userData.shared = true;
  lightMap.channel = 1;
  lightMap.name = interior + ' Cycles floor light';
  const env = interiorReflection(renderer, interior);
  const variants = new Map<string, THREE.MeshStandardMaterial>();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
    const source = o.material;
    const name = source.name;
    if (train ? !name.startsWith('M_Train') :
      !/^M_(Hall_|Steel_|Glass_PSD|Floor_|Ceiling_|Column_|Wall_|Concrete_Light|Light_Linear|Escalator_Step|PSD_|Door_Steel)/.test(name)) return;

    // The floor mesh in the imported 9m bay is instanced. The mezzanine
    // shares its granite material but has different UVs and no column grid.
    const floor = train ? name === 'M_TrainInt_Floor' : name === 'M_Floor_Granite600' && o instanceof THREE.InstancedMesh;
    const column = name === 'M_Column_Enamel';
    const hall = name === 'M_Hall_Floor';
    const key = source.uuid + (floor ? '/floor' : '');
    let mat = variants.get(key);
    if (!mat) {
      mat = source.clone();
      mat.userData.shared = false;
      mat.userData.metroInterior = true;
      mat.envMap = env;
      mat.envMapIntensity = train ? 0.62 : 0.40;
      if (hall) {
        applySurface(mat, floorSurface, 0.28);
        mat.aoMap = hallOcclusion();
        mat.envMapIntensity = 0.47;
        mat.roughness = 0.81;
        polishedFloor(mat, 'hall');
      }
      if (name === 'M_Hall_Gate') {
        applySurface(mat, brushed, 0.045);
        mat.map = null;
        mat.color.setHex(0x97958c);
        mat.metalnessMap = null;
        mat.metalness = 0.69;
        mat.roughness = 1.36;
        mat.envMapIntensity = 0.72;
      }
      if (name === 'M_Hall_Slats') {
        mat.color.setHex(0xd6cfc1);
        mat.envMapIntensity = 0.59;
      }
      if (floor) {
        mat.aoMap = floorOcclusion(interior);
        mat.aoMapIntensity = 1.24;
        mat.lightMap = lightMap;
        mat.lightMapIntensity = train ? 0.62 : 0.78;
        mat.envMapIntensity = train ? 0.54 : 0.26;
        applySurface(mat, floorSurface, train ? 0.15 : 0.28);
        mat.roughness = train ? 0.79 : 0.81;
        polishedFloor(mat, interior);
      }
      if ((column || /^M_Hall_(Wall|Pier)$/.test(name)) && columnSurface) {
        applySurface(mat, columnSurface, 0.25);
        mat.envMapIntensity = 0.38;
        mat.roughness = 0.83;
        mat.aoMap = columnSurface.roughness;
        if (name === 'M_Hall_Wall') {
          // Side walls already have panel joints modelled at full scale.
          mat.map = null;
          mat.aoMap = null;
          mat.normalScale.setScalar(.059);
          mat.color.setHex(0xbebbb4);
        }
      }
      if (name === 'M_Ceiling_AluStrip') {
        mat.color.setHex(0xe3ded3);
        mat.emissive.setHex(0x383632);
        mat.emissiveMap = mat.map;
        mat.roughness = 0.61;
        mat.envMapIntensity = 0.38;
      }
      if (name === 'M_PSD_Closure') {
        mat.color.setHex(0x24272b);
        mat.roughness = 0.54;
      }
      if (/Steel|Door/.test(name) && !/Sticker|Marking|Status/.test(name)) {
        const paintedAccess = name === 'M_Door_Steel' || name === 'M_Steel_Dark';
        if (!mat.map) applySurface(mat, paintedAccess ? painted : brushed, paintedAccess ? 0.48 : 0.18);
        if (name === 'M_TrainInt_Steel') {
          // A neutral base avoids stretched scratches on the thin divider
          // profiles. Roughness and metal still use the packed finish map.
          mat.map = null;
          mat.color.setHex(0xb4b6b3);
          mat.normalScale.setScalar(0.075);
        }
        mat.envMapIntensity = train ? 0.81 : 0.57;
      }
      if (name === 'M_TrainInt_ChromeRail') {
        mat.roughnessMap = brushed.roughness;
        mat.metalnessMap = brushed.roughness;
        mat.color.setHex(0x8a8e90);
        mat.roughness = 0.64;
        mat.metalness = 1;
        mat.envMapIntensity = 0.91;
      }
      if (name === 'M_TrainInt_Wall' || name === 'M_TrainInt_Ceiling') {
        mat.color.multiplyScalar(0.55);
        mat.color.b *= 1.12;
        mat.roughness = 0.44;
      }
      if (name === 'M_TrainInt_Seat') {
        mat.roughness = 0.36;
        mat.color.setHex(0xb8b9b8);
        mat.envMapIntensity = 0.55;
      }
      if (name === 'M_PSD_DoorSticker' && mat.map) {
        mat.emissiveMap = mat.map;
        mat.emissive.setHex(0xffda83);
        mat.emissiveIntensity = .33;
      }
      if (/^M_PSD_Header_[AB]$/.test(name) && mat.map) {
        mat.emissive.setHex(0xfff6df);
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 2.96;
      }
      if (name === 'M_TrainInt_Light' || name === 'M_Light_Linear') mat.emissiveIntensity = 2.2;
      if (name === 'M_Glass_PSD' || name === 'M_Train_Glass') {
        // A thin alpha pane with the local reflection keeps the doorway
        // readable and avoids a second transmission render of the scene.
        if (mat instanceof THREE.MeshPhysicalMaterial) mat.transmission = 0;
        mat.color.setHex(train ? 0x454747 : 0x191a19);
        mat.side = THREE.DoubleSide;
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = train ? 0.72 : 0.82;
        mat.roughness = 0.15;
        mat.envMapIntensity = train ? 1.12 : 0.44;
      }
      // Scale the finish field by the desired mean gloss. Keep the original
      // albedo tint and any printed markings instead of painting over them.
      if (/^M_(TrainInt_(Seat|Wall|Ceiling|Divider|Cove|Strap)|Hall_Glass|Train_Glass|Glass_PSD)$/.test(name)) {
        mat.map ??= satin.color;
        mat.normalMap = satin.normal;
        mat.normalScale.setScalar(mat.transparent ? 0.035 : 0.22);
        mat.roughnessMap = mat.metalnessMap = satin.roughness;
        mat.roughness *= 255 / 123;
        mat.metalness = 1;
      }
      if (/^M_TrainInt_(ChromeRail|SeatEdge|Vent)$/.test(name)) {
        mat.normalMap = brushed.normal;
        mat.normalScale.setScalar(0.06);
        mat.roughnessMap = mat.metalnessMap = brushed.roughness;
      }
      fixtureShading(mat, name);
      variants.set(key, mat);
    }
    // ConcourseScene translates each slab into hall coordinates before merging.
    if (hall) floorCoordinates(o, 128, 28, 1.2);
    if (floor) floorCoordinates(o, train ? 22.8 : 9, train ? 3 : 11.52, train ? 1.35 : 1.2);
    if (column) columnCoordinates(o);
    o.material = mat;
  });
}
