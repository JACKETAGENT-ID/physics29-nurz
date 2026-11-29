// Bridgewright physics — verlet points, links, gravity, wind and terrain.
// One clear job: move the world one fixed step. No drawing, no input here.
import { clampValue } from './rng.js';

export const GRAVITY = 1500; // px per second squared, tuned for a 1280x800 stage
export const STEP = 1 / 60;
export const SOLVER_PASSES = 4;

export function makePoint(x, y, options) {
  const opt = options || {};
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    builtY: y, // height where the joint was built; sag is measured from here
    fixed: !!opt.fixed,
    mass: opt.mass || 1,
    radius: opt.radius || 3,
    kind: opt.kind || 'joint',
    id: opt.id || 0,
  };
}

export function makeMember(a, b, options) {
  const opt = options || {};
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a,
    b,
    restLength: Math.sqrt(dx * dx + dy * dy),
    stiffness: opt.stiffness === undefined ? 1 : opt.stiffness,
    // breakStrain: stretch fraction that snaps the member at once.
    // Infinity = it never snaps from stretch alone.
    breakStrain: opt.breakStrain === undefined ? Infinity : opt.breakStrain,
    // cable: only pulls when stretched, never pushes when slack.
    cable: !!opt.cable,
    material: opt.material || 'timber',
    broken: false,
    strain: 0, // stretch this step, for the snap check
    peakStrain: 0, // largest stretch seen before solving, this step
    stress: 0, // 0..1 smoothed strain, for the renderer
    impulse: 0, // solver correction summed over the step's passes
    loadFatigue: 0, // seconds spent overloaded
    bendFatigue: 0, // seconds spent bent past the safe angle
  };
}

export function makeWorld(terrain) {
  return {
    terrain,
    points: [],
    members: [],
    particles: [],
    wind: 0, // -1..1, set by the game; 0 = calm
    time: 0,
    shake: 0,
  };
}

export function addPoint(world, point) {
  world.points.push(point);
  return point;
}

export function addMember(world, member) {
  world.members.push(member);
  return member;
}

function applyForces(world, dt) {
  const windPush = world.wind * 260;
  for (const point of world.points) {
    if (point.fixed) continue;
    const vx = (point.x - point.prevX) * 0.995;
    const vy = (point.y - point.prevY) * 0.995;
    point.prevX = point.x;
    point.prevY = point.y;
    const windFactor = point.kind === 'debris' ? 1.6 : 0.6;
    point.x += vx + windPush * windFactor * dt * dt;
    point.y += vy + GRAVITY * dt * dt;
  }
}

function solveMember(world, member) {
  if (member.broken) return;
  const a = member.a;
  const b = member.b;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist === 0) return;
  const stretch = (dist - member.restLength) / member.restLength;
  member.strain = stretch;
  // The first solve pass sees the raw load; remember it for the snap check,
  // since later passes have already pulled the stretch back toward zero.
  if (Math.abs(stretch) > Math.abs(member.peakStrain)) member.peakStrain = stretch;
  // Cables go slack instead of pushing their ends apart.
  if (member.cable && stretch <= 0) {
    member.stress = 0;
    return;
  }
  member.stress = clampValue(Math.abs(stretch) / member.breakStrain, 0, 1);
  const diff = (dist - member.restLength) / dist;
  // The solver's correction is the closest thing verlet has to tension, and
  // it is what a loaded beam actually feels (strain stays near zero because
  // the solver wins). Summed over the passes, it measures the load.
  member.impulse += Math.abs(diff);
  const aWeight = a.fixed ? 0 : 1 / a.mass;
  const bWeight = b.fixed ? 0 : 1 / b.mass;
  const weightSum = aWeight + bWeight;
  if (weightSum === 0) return;
  const correction = diff * member.stiffness;
  if (!a.fixed) {
    a.x += dx * correction * (aWeight / weightSum);
    a.y += dy * correction * (aWeight / weightSum);
  }
  if (!b.fixed) {
    b.x -= dx * correction * (bWeight / weightSum);
    b.y -= dy * correction * (bWeight / weightSum);
  }
}

// ---- beam bending: a joint where exactly two beams meet resists rotating
// away from the angle it was built at, like a real beam. Bend too far and
// the joint fatigues, then snaps — this is what makes a bare deck fail under
// a truck while a triangulated truss holds. Cables and pillars never bend.
const BEND_LIMITS = {
  // Calibrated from live runs: a triangulated truss deflects 0.4 degrees
  // under the truck, a bare deck with boulders 8.5-9 degrees. The limits sit
  // between: a braced bridge holds, an unbraced span groans, then gives.
  timber: { k: 0.05, bendDeg: 6, snapDeg: 14, fatigueTime: 0.4 },
  steel: { k: 0.1, bendDeg: 3, snapDeg: 8, fatigueTime: 0.4 },
};

function beamMembersAt(world, joint) {
  const found = [];
  for (const member of world.members) {
    if (member.broken) continue;
    if (member.material !== 'timber' && member.material !== 'steel') continue;
    if (member.a === joint || member.b === joint) found.push(member);
  }
  return found;
}

function farEndOf(member, joint) {
  return member.a === joint ? member.b : member.a;
}

function angleBetweenPoints(joint, a, b) {
  const ux = a.x - joint.x;
  const uy = a.y - joint.y;
  const vx = b.x - joint.x;
  const vy = b.y - joint.y;
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function rotatePointAround(point, centre, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - centre.x;
  const dy = point.y - centre.y;
  point.x = centre.x + dx * cos - dy * sin;
  point.y = centre.y + dx * sin + dy * cos;
}

// One soft pass of the bending constraint for every two-beam joint.
function applyBending(world) {
  for (const joint of world.points) {
    if (joint.fixed || joint.kind !== 'joint') continue;
    const beams = beamMembersAt(world, joint);
    if (beams.length !== 2) continue;
    const a = farEndOf(beams[0], joint);
    const b = farEndOf(beams[1], joint);
    const angle = angleBetweenPoints(joint, a, b);
    if (joint.bendRest === undefined) joint.bendRest = angle;
    const error = wrapAngle(angle - joint.bendRest);
    if (Math.abs(error) < 0.0005) continue;
    const bothSteel = beams[0].material === 'steel' && beams[1].material === 'steel';
    const k = BEND_LIMITS[bothSteel ? 'steel' : 'timber'].k;
    if (!a.fixed) rotatePointAround(a, joint, error * k * 0.5);
    if (!b.fixed) rotatePointAround(b, joint, -error * k * 0.5);
  }
}

// Snap or fatigue joints bent past what their material tolerates.
function breakBentBeams(world) {
  for (const joint of world.points) {
    if (joint.fixed || joint.kind !== 'joint') continue;
    const beams = beamMembersAt(world, joint);
    if (beams.length !== 2) continue;
    const a = farEndOf(beams[0], joint);
    const b = farEndOf(beams[1], joint);
    const angle = angleBetweenPoints(joint, a, b);
    if (joint.bendRest === undefined) { joint.bendRest = angle; continue; }
    const deflection = Math.abs(wrapAngle(angle - joint.bendRest)) * (180 / Math.PI);
    const bothSteel = beams[0].material === 'steel' && beams[1].material === 'steel';
    const limits = BEND_LIMITS[bothSteel ? 'steel' : 'timber'];
    const weaker = beams[0].restLength >= beams[1].restLength ? beams[0] : beams[1];
    if (deflection > limits.snapDeg) {
      weaker.broken = true;
      spawnBreakDebris(world, weaker);
      continue;
    }
    if (deflection > limits.bendDeg) {
      weaker.bendFatigue += STEP;
      if (weaker.bendFatigue > limits.fatigueTime) {
        weaker.broken = true;
        spawnBreakDebris(world, weaker);
      }
    } else if (weaker.bendFatigue) {
      weaker.bendFatigue = Math.max(0, weaker.bendFatigue - STEP);
    }
  }
}

// Per-step solver impulse a material tolerates before it starts fatiguing.
// Calibrated from live runs: an unloaded timber deck idles near 2.3, a bare
// deck carrying three boulders sustains 3.6+ — so timber gives way at 4.0
// after a short groan, while a triangulated truss under the truck stays
// under it. Steel holds far more; cables almost never snap this way.
const IMPULSE_LIMIT = { timber: 4.0, steel: 6.5, cable: 9.0, pillar: Infinity };
const LOAD_FATIGUE_TIME = 0.8;

function breakOverstressedMembers(world, rng) {
  for (const member of world.members) {
    if (member.broken) continue;
    // Sudden stretch: a violent yank snaps a member at once.
    if (member.breakStrain !== Infinity && member.peakStrain > member.breakStrain) {
      const overload = member.peakStrain / member.breakStrain;
      if (overload > 1.6 || rng() < (overload - 1) * 2.2) {
        member.broken = true;
        spawnBreakDebris(world, member);
        continue;
      }
    }
    // Sustained overload: a member carrying too much for too long fatigues,
    // groans, then snaps. A truck rolling over a joint only loads it
    // briefly; boulders parked mid-span load it until it gives.
    const limit = IMPULSE_LIMIT[member.material] ?? Infinity;
    if (member.impulse > limit) {
      member.loadFatigue += STEP;
      if (member.loadFatigue > LOAD_FATIGUE_TIME) {
        member.broken = true;
        spawnBreakDebris(world, member);
      }
    } else if (member.loadFatigue) {
      member.loadFatigue = Math.max(0, member.loadFatigue - STEP);
    }
  }
}

export function spawnBreakDebris(world, member) {
  const mx = (member.a.x + member.b.x) / 2;
  const my = (member.a.y + member.b.y) / 2;
  world.shake = Math.min(world.shake + 7, 16);
  for (let i = 0; i < 7; i++) {
    world.particles.push({
      x: mx,
      y: my,
      vx: (Math.random() - 0.5) * 260,
      vy: -Math.random() * 200 - 40,
      life: 0.55 + Math.random() * 0.4,
      age: 0,
      size: 2 + Math.random() * 3.5,
      color: member.material === 'steel' ? '#9fb2c8' : member.material === 'cable' ? '#d8c08a' : '#c98f4e',
    });
  }
}

// Round bodies (wheels, boulders, truck chassis points) rest on beams: push
// them out of a member's segment and press the beam down a little, so the
// load reaches the structure. The chassis counts too — without it the truck's
// body can sink straight through its own deck while the wheels dangle above.
function collideRoundBodiesWithMembers(world) {
  for (const point of world.points) {
    if (point.kind !== 'wheel' && point.kind !== 'boulder' && point.kind !== 'truck') continue;
    for (const member of world.members) {
      if (member.broken) continue;
      if (member.a.kind === 'truck' || member.b.kind === 'truck') continue;
      if (member.a.kind === 'wheel' || member.b.kind === 'wheel') continue;
      const ax = member.a.x;
      const ay = member.a.y;
      const dx = member.b.x - ax;
      const dy = member.b.y - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 === 0 ? 0 : ((point.x - ax) * dx + (point.y - ay) * dy) / len2;
      t = clampValue(t, 0, 1);
      const cx = ax + dx * t;
      const cy = ay + dy * t;
      let nx = point.x - cx;
      let ny = point.y - cy;
      const dist = Math.sqrt(nx * nx + ny * ny);
      const minDist = point.radius + 2;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      const pen = minDist - dist;
      point.x += nx * pen * 0.7;
      point.y += ny * pen * 0.7;
      // Press the beam with the body's weight: this is what loads the
      // structure when a truck or boulder rests on it. (A faint press left
      // the deck feeling nothing; a hard shove yanked joints around.)
      if (!member.a.fixed) { member.a.x -= nx * pen * 0.12; member.a.y -= ny * pen * 0.12; }
      if (!member.b.fixed) { member.b.x -= nx * pen * 0.12; member.b.y -= ny * pen * 0.12; }
    }
  }
}

function collideWithTerrain(world) {
  const terrain = world.terrain;
  for (const point of world.points) {
    if (point.fixed) continue;
    const ground = terrain.groundHeightAt(point.x);
    const floor = ground - point.radius;
    if (point.y > floor) {
      point.y = floor;
      // Friction: bleed horizontal motion when scraping the ground.
      const vx = point.x - point.prevX;
      point.prevX = point.x - vx * 0.82;
      if (point.y - point.prevY > 0) point.prevY = point.y;
    }
    if (point.x < point.radius) point.x = point.radius;
    if (point.x > terrain.width - point.radius) point.x = terrain.width - point.radius;
    if (point.y < point.radius) point.y = point.radius;
  }
}

function updateParticles(world, dt) {
  for (const p of world.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += GRAVITY * 0.55 * dt;
    p.vx *= 0.985;
  }
  world.particles = world.particles.filter((p) => p.age < p.life);
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 26);
}

// Advance the whole world one fixed step. Returns how many members snapped.
export function stepWorld(world, rng) {
  applyForces(world, STEP);
  for (const member of world.members) { member.peakStrain = 0; member.impulse = 0; }
  for (let i = 0; i < SOLVER_PASSES; i++) {
    for (const member of world.members) solveMember(world, member);
    applyBending(world);
    collideRoundBodiesWithMembers(world);
    collideWithTerrain(world);
  }
  const before = world.members.filter((m) => m.broken).length;
  breakOverstressedMembers(world, rng);
  breakBentBeams(world);
  const after = world.members.filter((m) => m.broken).length;
  updateParticles(world, STEP);
  world.time += STEP;
  return after - before;
}

export function countStandingMembers(world) {
  let n = 0;
  for (const member of world.members) if (!member.broken) n++;
  return n;
}

export function totalStructureCost(members) {
  let cost = 0;
  for (const member of members) {
    if (member.broken) continue;
    const rate = member.material === 'steel' ? 0.55 : member.material === 'cable' ? 0.18 : 0.3;
    cost += member.restLength * rate;
  }
  return Math.round(cost);
}
