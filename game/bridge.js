// Bridgewright bridge building — materials, snapping, beams and pillars.
// One clear job: turn player drags into structure, and price it.
import { makeMember, makePoint } from './physics.js';
import { distanceBetweenPoints } from './rng.js';

export const GRID = 20;
export const SNAP_RADIUS = 30;

export const MATERIALS = {
  timber: {
    id: 'timber', name: 'Timber Beam', key: '1',
    color: '#c98f4e', dark: '#8a5f2c', costPerPx: 0.30,
    stiffness: 0.9, breakStrain: 0.08, mass: 1.0,
    blurb: 'Cheap & light. Bends before it snaps.',
  },
  steel: {
    id: 'steel', name: 'Steel Beam', key: '2',
    color: '#9fb2c8', dark: '#5d7186', costPerPx: 0.55,
    stiffness: 1.0, breakStrain: 0.055, mass: 1.9,
    blurb: 'Strong & heavy. Holds huge loads, hates flex.',
  },
  cable: {
    id: 'cable', name: 'Rope Cable', key: '3',
    color: '#d8c08a', dark: '#a68d54', costPerPx: 0.18,
    stiffness: 1.0, breakStrain: 0.22, mass: 0.35,
    blurb: 'Tension only — great for hanging decks.',
  },
  pillar: {
    id: 'pillar', name: 'Stone Pillar', key: '4',
    color: '#8d93a5', dark: '#5b6070', costPerPx: 0.22,
    stiffness: 1.0, breakStrain: Infinity, mass: 3.0,
    blurb: 'A fixed column from the canyon floor.',
  },
};

export function makeBuilder(world) {
  return {
    world,
    points: world.points,
    members: world.members,
    nextPointId: 1,
    spent: 0,
  };
}

// Find an existing joint near a point, else a grid point to build on.
export function snapPoint(builder, x, y) {
  let best = null;
  let bestDist = SNAP_RADIUS;
  for (const point of builder.points) {
    if (point.kind === 'wheel' || point.kind === 'debris') continue;
    const d = distanceBetweenPoints(x, y, point.x, point.y);
    if (d < bestDist) { best = point; bestDist = d; }
  }
  if (best) return { point: best, x: best.x, y: best.y, existing: true };
  const gx = Math.round(x / GRID) * GRID;
  const gy = Math.round(y / GRID) * GRID;
  return { point: null, x: gx, y: gy, existing: false };
}

function pointAt(builder, x, y) {
  const snapped = snapPoint(builder, x, y);
  if (snapped.point) return snapped.point;
  const point = makePoint(snapped.x, snapped.y, { id: builder.nextPointId++, kind: 'joint' });
  builder.world.points.push(point);
  return point;
}

function memberExists(builder, a, b) {
  for (const member of builder.members) {
    if (member.broken) continue;
    if ((member.a === a && member.b === b) || (member.a === b && member.b === a)) return true;
  }
  return false;
}

export function memberCost(material, lengthPx) {
  return Math.round(lengthPx * MATERIALS[material].costPerPx);
}

// Lay one member between two points. Returns the member, or null with a reason.
export function buildMember(builder, materialId, x1, y1, x2, y2, budgetLeft) {
  const mat = MATERIALS[materialId];
  if (!mat) return { member: null, reason: 'Unknown material.' };
  const length = distanceBetweenPoints(x1, y1, x2, y2);
  if (length < 24) return { member: null, reason: 'Too short — drag further.' };
  if (length > 340) return { member: null, reason: 'Too long — one span max 340px.' };
  const cost = memberCost(materialId, length);
  if (cost > budgetLeft) return { member: null, reason: 'Over budget — shorten it or pick cheaper stock.' };

  const a = pointAt(builder, x1, y1);
  const b = pointAt(builder, x2, y2);
  if (a === b) return { member: null, reason: 'Same joint twice.' };
  if (memberExists(builder, a, b)) return { member: null, reason: 'That member is already there.' };

  if (materialId === 'pillar') {
    // A pillar drops a fixed column from the joint down to the canyon floor.
    const ground = builder.world.terrain.groundHeightAt(a.x);
    if (a.y >= ground - 8) return { member: null, reason: 'Pillars need open air below them.' };
    const foot = makePoint(a.x, ground, { id: builder.nextPointId++, kind: 'joint', fixed: true });
    builder.world.points.push(foot);
    const pillarCost = memberCost('pillar', ground - a.y);
    if (pillarCost > budgetLeft) return { member: null, reason: 'Over budget — pillar too tall.' };
    const member = makeMember(a, foot, {
      stiffness: 1, breakStrain: Infinity, material: 'pillar',
    });
    builder.members.push(member);
    builder.spent += pillarCost;
    return { member, cost: pillarCost, reason: '' };
  }

  const member = makeMember(a, b, {
    stiffness: mat.stiffness,
    breakStrain: mat.breakStrain,
    cable: materialId === 'cable',
    material: materialId,
  });
  // Heavier members weigh their joints down.
  a.mass = Math.max(a.mass, mat.mass);
  b.mass = Math.max(b.mass, mat.mass);
  builder.members.push(member);
  builder.spent += cost;
  return { member, cost, reason: '' };
}

// Remove the nearest member or loose joint to a point. Refunds half its cost.
export function eraseNear(builder, x, y) {
  let bestMember = null;
  let bestDist = 26;
  for (const member of builder.members) {
    if (member.broken) continue;
    const mx = (member.a.x + member.b.x) / 2;
    const my = (member.a.y + member.b.y) / 2;
    const d = distanceBetweenPoints(x, y, mx, my);
    if (d < bestDist) { bestMember = member; bestDist = d; }
  }
  if (!bestMember) return false;
  bestMember.broken = true;
  builder.members = builder.members.filter((m) => m !== bestMember);
  builder.world.members = builder.world.members.filter((m) => m !== bestMember);
  builder.spent = Math.max(0, builder.spent - Math.floor(memberCost(bestMember.material, bestMember.restLength) / 2));
  pruneLooseJoints(builder);
  return true;
}

function pruneLooseJoints(builder) {
  const used = new Set();
  for (const member of builder.members) { used.add(member.a); used.add(member.b); }
  const keep = [];
  for (const point of builder.world.points) {
    if (point.kind === 'joint' && !point.fixed && !used.has(point)) continue;
    keep.push(point);
  }
  builder.world.points.length = 0;
  builder.world.points.push(...keep);
  builder.points = builder.world.points;
}

// Pin the two cliff rims as fixed anchor joints for the level.
export function placeAnchors(builder) {
  const anchors = [];
  for (const spot of builder.world.terrain.anchorSpots()) {
    const point = makePoint(spot.x, spot.y, { id: builder.nextPointId++, kind: 'joint', fixed: true });
    builder.world.points.push(point);
    anchors.push(point);
  }
  return anchors;
}

// A ready-made demo bridge: a timber deck stiffened by an UNDER-truss —
// triangles hang below the deck so the roadway stays clear for the truck —
// with a tension cable chord along the bottom and stay cables to the anchors.
// Used by the ?shot= demo scenes and by the "Example" button in-game.
export function buildDemoBridge(builder, budgetLeft) {
  const terrain = builder.world.terrain;
  const level = terrain.level;
  const deckY = level.plateauY + 6;
  const left = level.leftEdge - 6;
  const right = level.rightEdge + 6;
  const span = right - left;
  const segs = Math.max(3, Math.round(span / 120));
  const stepX = span / segs;
  const trussDepth = 58;
  const placed = [];
  const apexes = [];
  for (let i = 0; i < segs; i++) {
    const x1 = left + stepX * i;
    const x2 = left + stepX * (i + 1);
    const r = buildMember(builder, 'timber', x1, deckY, x2, deckY, budgetLeft - builder.spent);
    if (r.member) placed.push(r.member);
  }
  for (let i = 0; i < segs; i++) {
    const x1 = left + stepX * i;
    const x2 = left + stepX * (i + 1);
    const apexX = (x1 + x2) / 2;
    const apexY = deckY + trussDepth;
    apexes.push([apexX, apexY]);
    const r1 = buildMember(builder, 'timber', x1, deckY, apexX, apexY, budgetLeft - builder.spent);
    if (r1.member) placed.push(r1.member);
    const r2 = buildMember(builder, 'timber', x2, deckY, apexX, apexY, budgetLeft - builder.spent);
    if (r2.member) placed.push(r2.member);
  }
  // Bottom chord in tension: cables between neighbouring truss points.
  for (let i = 0; i + 1 < apexes.length; i++) {
    buildMember(builder, 'cable', apexes[i][0], apexes[i][1], apexes[i + 1][0], apexes[i + 1][1], budgetLeft - builder.spent);
  }
  // Stay cables from each cliff anchor down to the nearest truss point.
  if (apexes.length > 0) {
    buildMember(builder, 'cable', left, deckY - 2, apexes[0][0], apexes[0][1], budgetLeft - builder.spent);
    buildMember(builder, 'cable', right, deckY - 2, apexes[apexes.length - 1][0], apexes[apexes.length - 1][1], budgetLeft - builder.spent);
  }
  return placed;
}
