import * as THREE from './vendor/three.module.min.js';
import { COURSE, GATE_HALF_WIDTH, START } from './race.js';

const TILE = 144;
const SEGMENTS = 24;
const box = new THREE.BoxGeometry(1, 1, 1);
const flat = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
const object = new THREE.Object3D();

function hash(x, z) {
  const bits = Math.imul(x | 0, 0x45d9f3b) ^ Math.imul(z | 0, 0x27d4eb2d);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295;
}

function height(x, z) {
  const waves = Math.sin(x * .027 + Math.sin(z * .012) * 1.7) * 3.3
    + Math.cos(z * .026 - x * .016) * 2.3 + Math.sin(z * .012 + x * .008) * 3;
  const ridge = Math.pow(.5 + .5 * Math.sin(x * .009 - z * .005 + Math.sin(z * .014)), 7) * 22;
  const broad = THREE.MathUtils.smoothstep(Math.abs(x + 28 + 38 * Math.sin(z / 150)), 35, 155);
  return (waves * (.55 + broad * .65) + ridge * broad) * THREE.MathUtils.smoothstep(Math.hypot(x, z), 21, 80);
}

function mesh(parent, material, x, y, z, w, h, d, geometry = box) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(x, y, z);
  item.scale.set(w, h, d);
  parent.add(item);
  return item;
}

function makeSky() {
  const shader = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 ray;
      void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec3 ray;
      float jag(float x, float h) {
        float i = floor(x * h); float f = fract(x * h);
        return mix(fract(sin(i * 173.43) * 438.7), fract(sin((i+1.) * 173.43) * 438.7), smoothstep(0., 1., f));
      }
      void main() {
        vec3 dir = normalize(ray);
        float u = atan(dir.x, dir.z);
        float x = floor(u * 340.) / 340.;
        float y = floor(dir.y * 300.) / 300.;
        vec3 glow = vec3(.94,.507,.292);
        vec3 dusk = vec3(.21,.354,.445);
        vec3 col = mix(glow, dusk, floor(smoothstep(-.01,.44,y)*19.)/19.);
        float atmosphere = max(0., 1. - distance(vec2(x, y), vec2(.29,.135)) * 2.1);
        col += vec3(.17,.118,.047) * atmosphere;
        float sun = distance(vec2(x,y),vec2(.29,.135));
        if (sun < .072) col = mix(vec3(1.,.62,.31),vec3(1.,.91,.62),smoothstep(.076,.19,y));
        float clouds = jag(x + .4, 7.) * .56 + jag(x, 36.) * .26 + jag(x, 91.) * .18;
        float ribbon = sin(y * 106. + jag(x,6.) * .95) * .5 + .5;
        if (y > .09 && y < .42 && clouds * ribbon > .65 && sun > .072) col = mix(col, vec3(.92,.62,.46),.48);
        float farRidge = -.012 + jag(x, 9.) * .053 + jag(x, 40.) * .012;
        float nearRidge = -.028 + jag(x + .11, 13.) * .043 + jag(x, 55.) * .009;
        if (y < farRidge) col = vec3(.65,.34,.325);
        if (y < nearRidge) col = vec3(.51,.259,.252);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(780, 28, 14), shader);
  sky.renderOrder = -10;
  return sky;
}

const landMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
landMaterial.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 sandPosition;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nsandPosition = (modelMatrix * vec4(position, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 sandPosition;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 grid = floor(sandPosition.xz * 2.5);
      float grain = fract(sin(dot(grid, vec2(12.9898,78.233))) * 43758.5453);
      float ripple = sin(sandPosition.z * 1.8 + sandPosition.x * .51 + sin(sandPosition.x * .09) * 3.);
      diffuseColor.rgb *= .89 + grain * .19 + step(.71, ripple) * .045;`);
};
const cactus = flat(0x596640);
const stone = flat(0x9c5d45);
const rockShape = new THREE.DodecahedronGeometry(1);

function makeTile(tx, tz) {
  const tile = new THREE.Group();
  tile.position.set(tx * TILE, 0, tz * TILE);
  const geometry = new THREE.PlaneGeometry(TILE, TILE, SEGMENTS, SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(TILE / 2, 0, TILE / 2);
  const points = geometry.attributes.position;
  const colors = [];
  const base = new THREE.Color();
  for (let i = 0; i < points.count; i++) {
    const x = tile.position.x + points.getX(i);
    const z = tile.position.z + points.getZ(i);
    const y = height(x, z);
    points.setY(i, y);
    const hue = Math.sin(x * .047 + Math.cos(z * .033) * 1.6) * .023;
    base.setHSL(.074 + hue, .56, .47 + Math.sin(z * .052 - x * .027) * .045 + y * .002 + hash(x, z) * .034);
    colors.push(base.r, base.g, base.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  tile.add(new THREE.Mesh(geometry, landMaterial));

  const stems = new THREE.InstancedMesh(box, cactus, 30);
  const rocks = new THREE.InstancedMesh(rockShape, stone, 24);
  let stemCount = 0;
  let rockCount = 0;
  for (let i = 0; i < 24; i++) {
    const seed = tz * 79 + tx * 553;
    const x = hash(i + seed, 14) * TILE;
    const z = hash(i + seed, 39) * TILE;
    const wx = x + tile.position.x;
    const wz = z + tile.position.z;
    if ([START, ...COURSE].some(point => Math.hypot(wx - point.x, wz - point.z) < 32)) continue;
    const y = height(wx, wz);
    const size = hash(i + seed, 54);
    object.rotation.set(0, 0, 0);
    if (i < 10) {
      const tall = .9 + size * 2.8;
      for (const [ox, oy, w, h] of [[0, .5, .32, 1], [-.29, .57, .37, .11], [-.42, .71, .18, .35]]) {
        object.position.set(x + ox * tall, y + oy * tall, z);
        object.scale.set(w * tall, h * tall, .26 * tall);
        object.updateMatrix();
        stems.setMatrixAt(stemCount++, object.matrix);
      }
    } else {
      object.position.set(x, y, z);
      object.rotation.y = size * 5;
      object.scale.set(.4 + size * 2.1, .25 + size * 1.1, .5 + size * 1.7);
      object.updateMatrix();
      rocks.setMatrixAt(rockCount++, object.matrix);
    }
  }
  stems.count = stemCount;
  rocks.count = rockCount;
  tile.add(stems, rocks);
  return tile;
}

const charcoal = flat(0x242124);
const tire = flat(0x1d1b20);
const trim = flat(0xb7a18d);
const glass = flat(0x405464);
const backGlass = flat(0x253d48);
const redLight = new THREE.MeshBasicMaterial({ color: 0xff573d });
const headlight = new THREE.MeshBasicMaterial({ color: 0xffedbd });
const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x46281f, transparent: true, opacity: .33, depthWrite: false });
const shadowShape = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
const wheelShape = new THREE.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2);

function makeCar(scene, paint, player) {
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  group.add(chassis);
  scene.add(group);
  const color = new THREE.Color(paint);
  const body = flat(color);
  const shade = flat(color.clone().multiplyScalar(.67));
  const stripe = flat(player ? 0xf4d296 : 0x382924);
  mesh(chassis, body, 0, .90, 0, 2.95, .76, 5.6);
  mesh(chassis, shade, 0, .55, .06, 2.9, .33, 5.5);
  mesh(chassis, body, 0, 1.34, 1.65, 2.65, .25, 2.25);
  mesh(chassis, shade, 0, 1.27, -2.02, 2.87, .27, 1.31);
  mesh(chassis, glass, 0, 1.71, -.54, 2.20, .70, 1.38);
  mesh(chassis, body, 0, 2.08, -.51, 2.25, .19, 1.37);
  mesh(chassis, backGlass, 0, 1.66, -1.25, 2.17, .80, .16).rotation.x = -.54;
  mesh(chassis, glass, 0, 1.69, .21, 2.17, .77, .17).rotation.x = .54;
  for (const x of [-.26, .26]) {
    mesh(chassis, stripe, x, 1.48, 1.64, .31, .035, 2.11);
    mesh(chassis, stripe, x, 2.185, -.51, .31, .025, 1.33);
    mesh(chassis, stripe, x, 1.42, -2.12, .31, .035, .92);
  }
  mesh(chassis, charcoal, 0, 1.58, 1.51, .88, .19, .70);
  mesh(chassis, trim, 0, .64, -2.84, 3.05, .16, .17);
  mesh(chassis, trim, 0, .69, 2.83, 2.98, .16, .17);
  mesh(chassis, charcoal, 0, 1.02, -2.825, 2.70, .33, .09);
  mesh(chassis, charcoal, 0, 1.04, 2.823, 2.57, .33, .09);
  mesh(chassis, headlight, 0, .86, -2.89, .47, .18, .04);
  for (const side of [-1, 1]) {
    mesh(chassis, body, side * 1.09, 1.70, -.52, .13, .73, .17);
    mesh(chassis, trim, side * 1.485, 1.12, -.73, .05, .08, .28);
    mesh(chassis, shade, side * 1.49, 1.39, .46, .24, .15, .33);
    for (const x of [.89, 1.17]) {
      mesh(chassis, redLight, side * x, 1.04, -2.88, .19, .18, .07);
      mesh(chassis, headlight, side * x, 1.08, 2.88, .18, .19, .07);
    }
    for (const z of [-1.77, 1.82]) {
      mesh(chassis, tire, side * 1.37, .49, z, .57, .51, .51, wheelShape);
      mesh(chassis, trim, side * 1.67, .49, z, .055, .25, .25, wheelShape);
    }
  }
  const shadow = mesh(scene, shadowMaterial, 0, 0, 0, 2.02, 1, 3.35, shadowShape);
  return { group, chassis, shadow };
}

function makeGate(scene, gate, index) {
  const group = new THREE.Group();
  group.position.set(gate.x, height(gate.x, gate.z), gate.z);
  group.rotation.y = gate.angle;
  scene.add(group);
  const beam = new THREE.MeshBasicMaterial({ color: 0x78e3cb });
  const shade = flat(0x394641);
  const checked = flat(0xf2dbad);
  const edge = index === COURSE.length - 1 ? checked : beam;
  for (const side of [-1, 1]) {
    const poleX = side * GATE_HALF_WIDTH;
    const poleY = height(gate.x + Math.cos(gate.angle) * poleX, gate.z - Math.sin(gate.angle) * poleX) - group.position.y;
    mesh(group, shade, poleX, (poleY + 12) / 2, 0, 1.02, 12 - poleY, 1.0);
    for (let j = 0; j < 5; j++) mesh(group, beam, poleX, 3.4 + j * 1.75, -.54, .62, 1.1, .13);
    mesh(group, edge, poleX - side * 3.6, 11.65, 0, 8.2, .67, .85);
  }
  const label = document.createElement('canvas');
  label.width = 88;
  label.height = 17;
  const ctx = label.getContext('2d');
  ctx.fillStyle = '#23342f';
  ctx.fillRect(0, 0, 88, 17);
  ctx.fillStyle = '#9ceed8';
  ctx.fillRect(0, 0, 88, 1);
  ctx.fillRect(0, 16, 88, 1);
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(index === COURSE.length - 1 ? 'FINISH' : `GATE ${String(index + 1).padStart(2, '0')}`, 44, 12);
  const texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  const banner = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
  const sign = mesh(group, banner, 0, 11.65, 0, 26, 5, 1, new THREE.PlaneGeometry(1, 1));
  sign.rotation.y = Math.PI;
  return { beam, banner };
}

export function createWorld(canvas, viewport, racers) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd68a67, .0041);
  const camera = new THREE.PerspectiveCamera(56, 1, .12, 900);
  const sky = makeSky();
  scene.add(sky, new THREE.HemisphereLight(0xffe5c9, 0x936047, 2.35));
  const sun = new THREE.DirectionalLight(0xffd6a0, 2.08);
  sun.position.set(60, 40, 100);
  scene.add(sun);

  const cars = racers.map(driver => makeCar(scene, driver.color, driver.index === 0));
  const gates = COURSE.map((gate, index) => makeGate(scene, gate, index));
  const marker = flat(0xe6b78a);
  const darkMarker = flat(0x6a4339);
  for (let row = 0; row < 2; row++) {
    for (let column = -11; column <= 11; column++) {
      mesh(scene, (row + column) % 2 ? marker : darkMarker, column * 1.7, .026, 14 + row * .73, 1.7, .035, .72);
    }
  }

  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({
    color: 0xe7a76c, transparent: true, opacity: .47, depthWrite: false,
  }), 165);
  dust.frustumCulled = false;
  scene.add(dust);
  const puffs = Array.from({ length: 165 }, () => ({ life: 0, x: 0, y: 0, z: 0, size: 0 }));
  let puffIndex = 0;
  let dustClock = 0;
  const tiles = new Map();
  let tileX = Infinity;
  let tileZ = Infinity;
  let yaw = 0;
  let snapCamera = true;
  const focus = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = viewport;
    const scale = Math.max(2, Math.round(width / 460));
    renderer.setSize(Math.max(1, Math.round(width / scale)), Math.max(1, Math.round(height / scale)), false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(viewport);
  resize();

  function updateTiles(x, z) {
    const tx = Math.floor(x / TILE);
    const tz = Math.floor(z / TILE);
    if (tx === tileX && tz === tileZ) return;
    tileX = tx;
    tileZ = tz;
    for (const [key, tile] of tiles) {
      const [a, b] = key.split(',').map(Number);
      if (Math.abs(a - tx) <= 3 && Math.abs(b - tz) <= 3) continue;
      scene.remove(tile);
      tile.children[0].geometry.dispose();
      tile.children[1].dispose();
      tile.children[2].dispose();
      tiles.delete(key);
    }
    for (let b = tz - 3; b <= tz + 3; b++) {
      for (let a = tx - 3; a <= tx + 3; a++) {
        const key = `${a},${b}`;
        if (tiles.has(key)) continue;
        const tile = makeTile(a, b);
        tiles.set(key, tile);
        scene.add(tile);
      }
    }
  }

  function render(drivers, dt, time) {
    const player = drivers[0];
    updateTiles(player.x, player.z);
    dustClock += dt;
    const emit = dustClock > .055;
    if (emit) dustClock = 0;
    for (const driver of drivers) {
      const { group, chassis, shadow } = cars[driver.index];
      const y = height(driver.x, driver.z);
      const forwardX = Math.sin(driver.heading);
      const forwardZ = Math.cos(driver.heading);
      group.position.set(driver.x, y, driver.z);
      group.rotation.y = driver.heading;
      chassis.rotation.x = (height(driver.x - forwardX * 2, driver.z - forwardZ * 2) - height(driver.x + forwardX * 2, driver.z + forwardZ * 2)) * .21;
      shadow.position.set(driver.x, y + .085, driver.z);
      shadow.rotation.y = driver.heading;
      if (emit && Math.abs(driver.speed) > 6) {
        const puff = puffs[puffIndex++ % puffs.length];
        puff.life = .65 + Math.random() * .55;
        puff.x = driver.x - forwardX * 2.5 + (Math.random() - .5) * 2.4;
        puff.z = driver.z - forwardZ * 2.5 + (Math.random() - .5) * 2.4;
        puff.y = y + .36;
        puff.size = .35 + Math.random() * .42;
      }
    }
    let count = 0;
    object.rotation.set(0, 0, 0);
    for (const puff of puffs) {
      if (puff.life <= 0) continue;
      puff.life -= dt;
      puff.size += dt * 1.3;
      const size = puff.size * Math.min(1, Math.max(0, puff.life) * 3);
      object.position.set(puff.x, puff.y + puff.size * .25, puff.z);
      object.scale.set(size, size * .55, size);
      object.updateMatrix();
      dust.setMatrixAt(count++, object.matrix);
    }
    dust.count = count;
    dust.instanceMatrix.needsUpdate = true;

    const deltaYaw = Math.atan2(Math.sin(player.heading - yaw), Math.cos(player.heading - yaw));
    yaw += deltaYaw * (snapCamera ? 1 : 1 - Math.exp(-dt * 6));
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const y = height(player.x, player.z);
    const back = 11.5 + Math.abs(player.speed) * .032;
    cameraTarget.set(player.x - dx * back, Math.max(y, height(player.x - dx * back, player.z - dz * back)) + 5.25, player.z - dz * back);
    camera.position.lerp(cameraTarget, snapCamera ? 1 : 1 - Math.exp(-dt * 10));
    focus.set(player.x + dx * 18, y + 2.7, player.z + dz * 18);
    camera.lookAt(focus);
    snapCamera = false;
    sky.position.copy(camera.position);
    gates.forEach(({ beam, banner }, index) => {
      beam.color.setHex(index === player.gate ? 0x8ff4db : index < player.gate ? 0x927e63 : 0xd2a16d);
      banner.color.setScalar(index === player.gate ? .91 + Math.sin(time * 4) * .09 : .69);
    });
    renderer.render(scene, camera);
  }

  return {
    render,
    reset() {
      snapCamera = true;
      for (const puff of puffs) puff.life = 0;
    },
    loop: callback => renderer.setAnimationLoop(callback),
  };
}
