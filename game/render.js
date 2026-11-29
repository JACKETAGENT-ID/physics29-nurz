// Bridgewright renderer — draw the whole scene on one canvas.
// One clear job: turn the world into pixels. No simulation here.
import { MATERIALS } from './bridge.js';
import { clampValue } from './rng.js';

const SKY_TOP = '#7ec8e3';
const SKY_BOTTOM = '#dff3fb';
const GRASS = '#5da85f';
const DIRT = '#8a6a44';
const ROCK = '#6f6a63';

function drawSky(ctx, width, height, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, SKY_TOP);
  grad.addColorStop(0.62, SKY_BOTTOM);
  grad.addColorStop(1, '#f6e8c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Sun with a soft halo.
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(1080, 96, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 243, 176, 0.25)';
  ctx.beginPath();
  ctx.arc(1080, 96, 70, 0, Math.PI * 2);
  ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 340 + time * 12) % (width + 260)) - 130;
    const cy = 70 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 44, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, terrain) {
  const level = terrain.level;
  const w = terrain.width;
  const h = terrain.height;
  // Fill the region BELOW the ground line: start at the bottom edge, walk
  // up the left cliff, along the ground profile, and back down the right.
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, level.plateauY);
  for (let x = 0; x <= w; x += 8) {
    ctx.lineTo(x, terrain.groundHeightAt(x));
  }
  ctx.lineTo(w, level.plateauY);
  ctx.lineTo(w, h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, level.plateauY - 40, 0, h);
  grad.addColorStop(0, GRASS);
  grad.addColorStop(0.12, DIRT);
  grad.addColorStop(1, ROCK);
  ctx.fillStyle = grad;
  ctx.fill();
  // Grass fringe along the top edge.
  ctx.strokeStyle = '#4c9448';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 8) {
    ctx.moveTo(x, terrain.groundHeightAt(x));
    ctx.lineTo(x, terrain.groundHeightAt(x) - 4);
  }
  ctx.stroke();
  // Rocky texture strokes on the canyon floor.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const x = 340 + ((i * 97) % 600);
    const y = level.floorY + 14 + ((i * 53) % 40);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 18, y + 4);
    ctx.stroke();
  }
  // Finish flag on the far plateau.
  const flagX = terrain.finishX();
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(flagX, level.plateauY);
  ctx.lineTo(flagX, level.plateauY - 54);
  ctx.stroke();
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath();
  ctx.moveTo(flagX, level.plateauY - 54);
  ctx.lineTo(flagX + 34, level.plateauY - 44);
  ctx.lineTo(flagX, level.plateauY - 34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#333';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', flagX + 2, level.plateauY + 22);
}

function memberColor(member) {
  const mat = MATERIALS[member.material];
  if (!mat) return '#888';
  if (member.broken) return '#5a4632';
  // Stress tints the member from its material colour toward red.
  const s = clampValue(member.stress, 0, 1);
  if (s < 0.05) return mat.color;
  const from = hexToRgb(mat.color);
  const to = { r: 226, g: 52, b: 44 };
  const mix = (a, b) => Math.round(a + (b - a) * s);
  return `rgb(${mix(from.r, to.r)}, ${mix(from.g, to.g)}, ${mix(from.b, to.b)})`;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function drawMembers(ctx, world) {
  for (const member of world.members) {
    if (member.broken) continue;
    const a = member.a;
    const b = member.b;
    if (member.material === 'cable') {
      ctx.strokeStyle = memberColor(member);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
    } else if (member.material === 'pillar') {
      ctx.strokeStyle = memberColor(member);
      ctx.lineWidth = 12;
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = memberColor(member);
      ctx.lineWidth = member.material === 'steel' ? 7 : 9;
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Timber grain line.
    if (member.material === 'timber') {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 2);
      ctx.lineTo(b.x, b.y - 2);
      ctx.stroke();
    }
  }
  // Joints.
  for (const point of world.points) {
    if (point.kind !== 'joint') continue;
    ctx.fillStyle = point.fixed ? '#3d3d3d' : '#f5f0e6';
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(point.x, point.y, point.fixed ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawTruck(ctx, truck) {
  if (!truck) return;
  const rear = truck.rear;
  const front = truck.front;
  const bodyRear = truck.bodyRear;
  const bodyFront = truck.bodyFront;
  const cab = truck.cab;
  // Body.
  ctx.fillStyle = '#e67e22';
  ctx.strokeStyle = '#8e4a12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bodyRear.x, bodyRear.y);
  ctx.lineTo(bodyFront.x, bodyFront.y);
  ctx.lineTo(cab.x, cab.y);
  ctx.lineTo(bodyRear.x - 6, bodyRear.y - 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cargo bed.
  ctx.fillStyle = '#f39c12';
  ctx.fillRect(
    Math.min(bodyRear.x, bodyFront.x) - 4,
    Math.min(bodyRear.y, bodyFront.y) - 6,
    Math.abs(bodyFront.x - bodyRear.x) + 8,
    8,
  );
  // Cab window.
  ctx.fillStyle = '#bfe6f5';
  ctx.beginPath();
  ctx.arc((bodyFront.x + cab.x) / 2, (bodyFront.y + cab.y) / 2, 7, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  for (const wheel of [rear, front]) {
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(wheel.x, wheel.y, wheel.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#999';
    ctx.beginPath();
    ctx.arc(wheel.x, wheel.y, 5, 0, Math.PI * 2);
    ctx.fill();
    // Spokes, rotating with travel.
    const angle = wheel.x * 0.08;
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wheel.x - Math.cos(angle) * 9, wheel.y - Math.sin(angle) * 9);
    ctx.lineTo(wheel.x + Math.cos(angle) * 9, wheel.y + Math.sin(angle) * 9);
    ctx.stroke();
  }
}

function drawBoulders(ctx, world) {
  for (const point of world.points) {
    if (point.kind !== 'boulder') continue;
    ctx.fillStyle = '#7a746c';
    ctx.strokeStyle = '#4a453f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, point.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.beginPath();
    ctx.arc(point.x - 5, point.y - 6, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    const alpha = 1 - p.age / p.life;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawDragPreview(ctx, drag) {
  if (!drag || !drag.active) return;
  const mat = MATERIALS[drag.material] || MATERIALS.timber;
  ctx.strokeStyle = mat.color;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 7;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.moveTo(drag.x1, drag.y1);
  ctx.lineTo(drag.x2, drag.y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1.5;
  for (const [x, y] of [[drag.x1, drag.y1], [drag.x2, drag.y2]]) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawWind(ctx, world, width) {
  if (!world.wind) return;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  const dir = world.wind > 0 ? '→' : '←';
  ctx.fillText(`WIND ${dir.repeat(Math.max(1, Math.round(Math.abs(world.wind) * 3)))}`, 16, 120);
}

export function renderFrame(ctx, world, truck, drag, width, height) {
  ctx.save();
  if (world.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  }
  drawSky(ctx, width, height, world.time);
  drawTerrain(ctx, world.terrain);
  drawMembers(ctx, world);
  drawBoulders(ctx, world);
  drawTruck(ctx, truck);
  drawParticles(ctx, world);
  drawDragPreview(ctx, drag);
  drawWind(ctx, world, width);
  ctx.restore();
}
