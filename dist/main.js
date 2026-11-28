import {
  COURSE, START, PRIZE, UPGRADES, createDrivers, drive, driveRival,
  gateCoordinates, rankDrivers, wrapAngle,
} from './race.js';

const $ = id => document.getElementById(id);
const controls = {
  KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'drift',
};
const saveKey = 'racing-sands-garage-v1';

function readSave() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(saveKey)) ?? {}; } catch { /* The garage can run in memory. */ }
  const levels = Object.fromEntries(UPGRADES.map(({ key }) => {
    const value = saved.levels?.[key];
    return [key, Number.isInteger(value) ? Math.max(0, Math.min(3, value)) : 0];
  }));
  return { gold: Number.isSafeInteger(saved.gold) && saved.gold >= 0 ? saved.gold : 0, levels };
}

const save = readSave();
let drivers = createDrivers();
let state = 'ready';
let time = 0;
let playerTime = null;
let countdown = 0;
let finishCount = 0;
let notice = '';
let noticeTime = 0;
let world;
const pressed = new Set();
const touches = new Map();
const inputs = { gas: false, brake: false, left: false, right: false, drift: false };
const map = $('map');
const ctx = map.getContext('2d');

function storeSave() {
  try { localStorage.setItem(saveKey, JSON.stringify(save)); } catch { /* Keep progress for this session. */ }
}

function priceFor(upgrade) {
  return upgrade.price + save.levels[upgrade.key] * 75;
}

for (const upgrade of UPGRADES) {
  const card = document.createElement('article');
  card.className = 'upgrade';
  card.innerHTML = `<span class="upgrade-icon" aria-hidden="true">${upgrade.icon}</span><div><h3>${upgrade.name}</h3><p>${upgrade.effect}</p><div class="levels" aria-hidden="true"><i></i><i></i><i></i></div></div><button type="button"></button>`;
  const button = card.querySelector('button');
  upgrade.button = button;
  upgrade.bars = card.querySelectorAll('.levels i');
  button.addEventListener('click', () => {
    const cost = priceFor(upgrade);
    if (state === 'running' || state === 'countdown' || save.levels[upgrade.key] >= 3 || save.gold < cost) return;
    save.gold -= cost;
    save.levels[upgrade.key]++;
    storeSave();
    $('shop-status').textContent = `${upgrade.name} upgraded to level ${save.levels[upgrade.key]}. ${save.gold} gold remaining.`;
    updateGarage();
  });
  $('upgrades').append(card);
}

function updateGarage() {
  $('gold').textContent = save.gold.toLocaleString();
  for (const upgrade of UPGRADES) {
    const level = save.levels[upgrade.key];
    const cost = priceFor(upgrade);
    upgrade.bars.forEach((bar, index) => bar.classList.toggle('filled', index < level));
    upgrade.button.textContent = level === 3 ? 'MAX' : `◆ ${cost}`;
    upgrade.button.disabled = level === 3 || save.gold < cost || state === 'running' || state === 'countdown';
    upgrade.button.setAttribute('aria-label', level === 3 ? `${upgrade.name}, maximum level` : `Upgrade ${upgrade.name} to level ${level + 1} for ${cost} gold`);
  }
}

const rows = drivers.map(driver => {
  const row = document.createElement('li');
  row.classList.toggle('player', driver.index === 0);
  row.innerHTML = `<span class="standing-number"></span><i class="standing-color" aria-hidden="true"></i><strong>${driver.name}</strong><span class="standing-progress"></span>`;
  row.children[1].style.background = driver.color;
  $('standings').append(row);
  return row;
});

function updateStandings() {
  const board = $('standings');
  rankDrivers(drivers).forEach((driver, index) => {
    const row = rows[driver.index];
    row.children[0].textContent = String(index + 1).padStart(2, '0');
    row.lastElementChild.textContent = driver.place === null ? `${driver.gate}/${COURSE.length}` : 'FIN';
    if (board.children[index] !== row) board.insertBefore(row, board.children[index] ?? null);
  });
}

const routePoints = [START, ...COURSE];
const courseX = routePoints.map(point => point.x);
const courseZ = routePoints.map(point => point.z);
const courseCenter = {
  x: (Math.min(...courseX) + Math.max(...courseX)) / 2,
  z: (Math.min(...courseZ) + Math.max(...courseZ)) / 2,
};
function projectMap(point) {
  const x = (point.z - courseCenter.z) * .205;
  const y = (point.x - courseCenter.x) * .37;
  return [146 + x, 81 + y - x * .10];
}

function drawMap() {
  ctx.fillStyle = '#1b1c19';
  ctx.fillRect(0, 0, map.width, map.height);
  ctx.fillStyle = '#30312b';
  for (let y = 10; y < map.height; y += 12) {
    for (let x = 8; x < map.width; x += 12) ctx.fillRect(x, y, 1, 1);
  }
  const player = drivers[0];
  ctx.beginPath();
  routePoints.forEach(point => ctx.lineTo(...projectMap(point)));
  ctx.strokeStyle = '#695d48';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  routePoints.forEach((point, index) => {
    const [x, y] = projectMap(point);
    const next = player.gate + 1 === index;
    ctx.fillStyle = next ? '#ffc064' : index <= player.gate ? '#84ac9b' : '#8a7b62';
    ctx.fillRect(x - (next ? 4 : 3), y - (next ? 4 : 3), next ? 8 : 6, next ? 8 : 6);
    ctx.fillText(index === 0 ? 'START' : index === COURSE.length ? 'FINISH' : index, x, y - 9);
  });
  for (const driver of drivers.slice().reverse()) {
    const [x, y] = projectMap(driver);
    const px = Math.round(Math.max(4, Math.min(map.width - 4, x)));
    const py = Math.round(Math.max(4, Math.min(map.height - 4, y)));
    ctx.fillStyle = driver.index ? '#bd8d82' : '#9ff5e0';
    const size = driver.index ? 3 : 6;
    ctx.fillRect(px - size / 2, py - size / 2, size, size);
  }
}

function clock(seconds) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  const tenths = Math.floor(seconds * 10);
  return `${minutes}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

function updateHud() {
  const player = drivers[0];
  $('gate').textContent = player.gate;
  $('race-time').textContent = clock(playerTime ?? time);
  $('speed').textContent = String(Math.round(Math.abs(player.speed) * 3.6)).padStart(3, '0');
  const gate = COURSE[player.gate];
  const navigation = $('navigation');
  navigation.hidden = state !== 'running';
  if (state === 'running' && gate) {
    const dx = gate.x - player.x;
    const dz = gate.z - player.z;
    const delta = wrapAngle(player.heading - Math.atan2(dx, dz));
    $('direction').style.transform = `rotate(${delta}rad)`;
    const passed = gateCoordinates(player.x, player.z, gate).depth > 0;
    const distance = Math.round(Math.hypot(dx, dz));
    $('distance').textContent = `${passed ? 'TURN BACK · ' : ''}${distance} m`;
  }
  const message = state === 'countdown' ? Math.ceil(countdown) : noticeTime > 0 ? notice : '';
  if ($('race-call').textContent !== String(message)) $('race-call').textContent = message;
  updateStandings();
  drawMap();
}

function stageRace(startImmediately) {
  drivers = createDrivers();
  state = startImmediately ? 'countdown' : 'ready';
  countdown = 3;
  time = 0;
  playerTime = null;
  finishCount = 0;
  noticeTime = 0;
  pressed.clear();
  touches.clear();
  world.reset();
  $('start-deck').hidden = startImmediately;
  $('result').hidden = true;
  $('start').lastChild.textContent = ' START RACE';
  $('touch').hidden = !startImmediately;
  $('reset').disabled = !startImmediately;
  if (startImmediately) {
    $('start').blur();
    $('reset').blur();
  }
  updateGarage();
  updateHud();
}

function finishRace() {
  state = 'finished';
  playerTime = time;
  noticeTime = 0;
  const place = drivers[0].place;
  const results = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  if (place === 1) {
    save.gold += PRIZE;
    storeSave();
  }
  $('result').textContent = `${results[place - 1]} place · ${clock(time)}${place === 1 ? ` · +${PRIZE} gold` : ''}`;
  $('result').hidden = false;
  $('start').lastChild.textContent = ' RACE AGAIN';
  $('start-deck').hidden = false;
  $('touch').hidden = true;
  $('reset').disabled = false;
  updateGarage();
}

function step(dt) {
  noticeTime = Math.max(0, noticeTime - dt);
  if (state === 'countdown') {
    countdown -= dt;
    if (countdown > 0) return;
    state = 'running';
    notice = 'GO!';
    noticeTime = .85;
  }
  if (state !== 'running' && (state !== 'finished' || finishCount === drivers.length)) return;
  time += dt;
  for (const key of Object.keys(inputs)) inputs[key] = false;
  for (const key of pressed) inputs[controls[key]] = true;
  for (const key of touches.values()) inputs[key] = true;
  const player = drivers[0];
  const previous = player.gate;
  const finishers = [];
  for (const driver of drivers) {
    if (driver.place !== null) continue;
    if (driver.index === 0) drive(driver, inputs, save.levels, dt);
    else driveRival(driver, time, dt);
    if (driver.gate === COURSE.length) finishers.push(driver);
  }
  const lastGate = COURSE.at(-1);
  finishers.sort((a, b) => {
    const lead = driver => gateCoordinates(driver.x, driver.z, lastGate).depth / Math.max(1, Math.abs(driver.speed));
    return lead(b) - lead(a);
  });
  for (const driver of finishers) {
    driver.place = ++finishCount;
    driver.speed = 0;
  }
  if (player.place !== null && state === 'running') finishRace();
  else if (player.gate !== previous) {
    notice = `GATE ${String(player.gate).padStart(2, '0')}`;
    noticeTime = .65;
  }
}

window.addEventListener('keydown', event => {
  if (!world) return;
  if (event.code === 'KeyR' && !event.repeat && state !== 'ready') stageRace(true);
  if (!controls[event.code] || (state !== 'countdown' && state !== 'running')) return;
  if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  pressed.add(event.code);
});
window.addEventListener('keyup', event => pressed.delete(event.code));
window.addEventListener('blur', () => { pressed.clear(); touches.clear(); });
document.querySelectorAll('[data-control]').forEach(button => {
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, button.dataset.control);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, event => touches.delete(event.pointerId));
  }
});
$('start').addEventListener('click', () => stageRace(true));
$('reset').addEventListener('click', () => stageRace(true));
updateGarage();
updateHud();

try {
  const { createWorld } = await import('./world.js');
  world = createWorld($('world'), $('viewport'), drivers);
  world.render(drivers, 0, 0);
  $('start').disabled = false;
  $('load-status').textContent = '';
  let last = null;
  let remainder = 0;
  let hudElapsed = 0;
  const fixedStep = 1 / 120;
  world.loop(timestamp => {
    const dt = last === null ? 0 : Math.min(.067, (timestamp - last) / 1000);
    last = timestamp;
    remainder += dt;
    while (remainder >= fixedStep) {
      step(fixedStep);
      remainder -= fixedStep;
    }
    hudElapsed += dt;
    if (hudElapsed >= .075) {
      updateHud();
      hudElapsed = 0;
    }
    world.render(drivers, dt, timestamp / 1000);
  });
} catch (error) {
  console.error(error);
  $('load-status').textContent = 'The 3D scene could not load. This demo requires WebGL 2.';
}
