export const START = { x: 0, z: 0 };
export const COURSE = [
  { x: 0, z: 150 }, { x: -62, z: 332 }, { x: -126, z: 511 },
  { x: -35, z: 704 }, { x: 76, z: 880 }, { x: 39, z: 1080 },
].map((gate, index, points) => {
  const previous = points[index - 1] ?? START;
  return { ...gate, angle: Math.atan2(gate.x - previous.x, gate.z - previous.z) };
});

export const GATE_HALF_WIDTH = 23;
export const PRIZE = 250;
export const UPGRADES = [
  { key: 'engine', name: 'Engine tune', icon: '↗', effect: 'Higher top speed', price: 150 },
  { key: 'tires', name: 'Sand tires', icon: '◈', effect: 'Sharper turns', price: 125 },
  { key: 'gears', name: 'Short gears', icon: '≋', effect: 'Quicker acceleration', price: 100 },
];

const drivers = [
  ['You', '#6acabd', 0, 0], ['Cinder', '#d86d45', -7.4, 35.6],
  ['Viper', '#bead59', 7.4, 35.1], ['Rook', '#98a4b3', -14.8, 34.1],
  ['Dusty', '#a787b4', 14.8, 33.4], ['Rust', '#c78565', 3.7, 32.5],
];

export const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function createDrivers() {
  return drivers.map(([name, color, lane, pace], index) => ({
    index, name, color, lane, pace, x: lane, z: index === 0 ? -4 : index === 5 ? 5 : 10 - index * 1.8,
    heading: 0, motion: 0, speed: 0, gate: 0, place: null,
  }));
}

export function gateCoordinates(x, z, gate) {
  const dx = x - gate.x;
  const dz = z - gate.z;
  const sine = Math.sin(gate.angle);
  const cosine = Math.cos(gate.angle);
  return { depth: dx * sine + dz * cosine, lateral: dx * cosine - dz * sine };
}

export function drive(driver, inputs, upgrades, dt) {
  const maxSpeed = 41 + upgrades.engine * 3.4;
  const accel = 15 + upgrades.gears * 3.2;
  if (inputs.gas) driver.speed += accel * dt;
  if (inputs.brake) driver.speed -= (driver.speed > 0 ? 29 : 12) * dt;
  if (inputs.drift) driver.speed *= Math.exp(-.82 * dt);
  driver.speed *= Math.exp((inputs.gas || inputs.brake ? -.10 : -.58) * dt);
  driver.speed = clamp(driver.speed, -11, maxSpeed);
  const steer = Number(inputs.left) - Number(inputs.right);
  const grip = 4.5 + upgrades.tires * 1.1;
  const turning = (.84 + upgrades.tires * .15) * (inputs.drift ? 1.9 : 1);
  driver.heading += steer * Math.min(Math.abs(driver.speed) / 10, 1) * turning * Math.sign(driver.speed) * dt;
  driver.motion += wrapAngle(driver.heading - driver.motion) * (1 - Math.exp(-(inputs.drift ? grip * .35 : grip) * dt));
  advance(driver, dt);
}

export function driveRival(driver, time, dt) {
  const gate = COURSE[driver.gate];
  const lane = driver.lane * .69;
  const x = gate.x + Math.cos(gate.angle) * lane + Math.sin(gate.angle) * 7;
  const z = gate.z - Math.sin(gate.angle) * lane + Math.cos(gate.angle) * 7;
  const desired = Math.atan2(x - driver.x, z - driver.z);
  const error = wrapAngle(desired - driver.heading);
  driver.heading += clamp(error, -1.6 * dt, 1.6 * dt);
  driver.motion = driver.heading;
  const pace = driver.pace + 1.7 * Math.sin(time * .65 + driver.index) - Math.abs(error) * 7;
  driver.speed += clamp(pace - driver.speed, -20 * dt, (12.4 + driver.index * .65) * dt);
  advance(driver, dt);
}

function advance(driver, dt) {
  const gate = COURSE[driver.gate];
  const before = gateCoordinates(driver.x, driver.z, gate);
  driver.x += Math.sin(driver.motion) * driver.speed * dt;
  driver.z += Math.cos(driver.motion) * driver.speed * dt;
  const after = gateCoordinates(driver.x, driver.z, gate);
  if ((before.depth < 0 && after.depth >= 0) || (before.depth > 0 && after.depth <= 0)) {
    const intersection = before.lateral + (after.lateral - before.lateral) * before.depth / (before.depth - after.depth);
    if (Math.abs(intersection) < GATE_HALF_WIDTH) driver.gate++;
  }
}

export function rankDrivers(racers) {
  return racers.slice().sort((a, b) => {
    if (a.place !== null || b.place !== null) return (a.place ?? Infinity) - (b.place ?? Infinity);
    if (a.gate !== b.gate) return b.gate - a.gate;
    const gate = COURSE[a.gate];
    return Math.hypot(a.x - gate.x, a.z - gate.z) - Math.hypot(b.x - gate.x, b.z - gate.z);
  });
}
