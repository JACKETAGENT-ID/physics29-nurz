// Bridgewright — build bridges, test them with a truck, watch them collapse.
// Boot, game state, fixed-step loop, levels, testing and the ?shot= demo scenes.
import { makeSeededRandom } from './rng.js';
import { LEVELS, makeTerrain } from './terrain.js';
import {
  GRAVITY, STEP, countStandingMembers, makeWorld, stepWorld, totalStructureCost,
} from './physics.js';
import {
  MATERIALS, buildDemoBridge, buildMember, eraseNear, makeBuilder, memberCost, placeAnchors,
} from './bridge.js';
import { dropBoulder, driveTruck, makeTruck, truckCentreX, truckHasFallen } from './vehicle.js';
import { makeSoundBank } from './audio.js';
import { makeRecorder, makeReplayer } from './replay.js';
import { renderFrame } from './render.js';
import {
  attachInput, buildToolbar, hideBanner, refreshToolbar, showBanner, updateHud,
} from './ui.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const rng = makeSeededRandom(parseInt(params.get('seed') || '20261129', 10));
const sounds = makeSoundBank();

const game = {
  canvas,
  sounds,
  levelIndex: 0,
  level: LEVELS[0],
  terrain: null,
  world: null,
  builder: null,
  truck: null,
  mode: 'build', // build | test | replay | done
  selectedMaterial: 'timber',
  tool: 'build',
  materialButtons: {},
  crossings: 0,
  attempts: 0,
  windOn: false,
  windStrength: 0,
  paused: false,
  drag: null,
  statusMessage: '',
  tick: 0,
  testTime: 0,
  recorder: makeRecorder(),
  replayer: null,
  preReplayPositions: null,
  creakCooldown: 0,
};

function loadLevel(index) {
  game.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  game.level = LEVELS[game.levelIndex];
  game.terrain = makeTerrain(game.level);
  game.world = makeWorld(game.terrain);
  game.world.wind = 0;
  game.builder = makeBuilder(game.world);
  placeAnchors(game.builder);
  game.truck = null;
  game.mode = 'build';
  game.drag = null;
  game.testTime = 0;
  game.windOn = false;
  game.windStrength = game.level.wind;
  game.statusMessage = game.level.hint;
  game.recorder.stop();
  game.replayer = makeReplayer(game.recorder);
  hideBanner();
  refreshToolbar(game);
  updateHud(game);
}

function budgetLeft() {
  return game.level.budget - game.builder.spent;
}

game.selectMaterial = function selectMaterial(id) {
  game.selectedMaterial = id;
  game.tool = 'build';
  refreshToolbar(game);
};

game.selectTool = function selectTool(tool) {
  game.tool = tool === game.tool ? 'build' : tool;
  refreshToolbar(game);
  updateHud(game);
};

game.buildDrag = function buildDrag(x1, y1, x2, y2) {
  const mat = game.selectedMaterial;
  const result = buildMember(game.builder, mat, x1, y1, x2, y2, budgetLeft());
  if (!result.member) {
    game.statusMessage = result.reason;
    sounds.click();
  } else {
    game.statusMessage = `${MATERIALS[mat].name} placed — $${result.cost}. $${budgetLeft()} left.`;
    sounds.place();
  }
  updateHud(game);
};

game.eraseAt = function eraseAt(x, y) {
  const removed = eraseNear(game.builder, x, y);
  game.statusMessage = removed ? 'Member removed — half refunded.' : 'Nothing to erase there.';
  updateHud(game);
  return removed;
};

game.dropBoulderAt = function dropBoulderAt(x, y) {
  dropBoulder(game.world, x, y);
  game.statusMessage = 'Boulder dropped — watch the deck sag.';
  sounds.thud();
  updateHud(game);
};

game.buildExample = function buildExample() {
  buildDemoBridge(game.builder, game.level.budget);
  game.statusMessage = 'Example bridge built — test it, then make it your own.';
  sounds.place();
  updateHud(game);
};

game.toggleWind = function toggleWind() {
  game.windOn = !game.windOn;
  game.statusMessage = game.windOn ? 'Wind is up — gusts push the truck and the deck.' : 'Wind died down.';
  sounds.click();
  updateHud(game);
};

game.togglePause = function togglePause() {
  game.paused = !game.paused;
  game.statusMessage = game.paused ? 'Paused.' : 'Running.';
  updateHud(game);
};

game.runTest = function runTest() {
  if (game.mode === 'test') return;
  if (countStandingMembers(game.world) < 1) {
    game.statusMessage = 'Build something first — the truck needs a bridge!';
    updateHud(game);
    return;
  }
  game.truck = makeTruck(game.world, game.level.truckStartX, game.level.plateauY);
  game.mode = 'test';
  game.testTime = 0;
  game.attempts++;
  game.statusMessage = 'Truck rolling — hold together, bridge!';
  game.recorder.start();
  hideBanner();
  sounds.click();
  updateHud(game);
};

game.playReplay = function playReplay() {
  if (game.mode === 'replay') return;
  if (!game.replayer || !game.replayer.play()) {
    game.statusMessage = 'No collapse recorded yet — run a test first.';
    updateHud(game);
    return;
  }
  game.preReplayPositions = game.world.points.map((p) => [p.x, p.y]);
  game.mode = 'replay';
  game.statusMessage = 'Replaying the collapse…';
  updateHud(game);
};

game.resetLevel = function resetLevel() {
  loadLevel(game.levelIndex);
  game.statusMessage = 'Fresh canyon — build again.';
  updateHud(game);
};

game.nextLevel = function nextLevel() {
  loadLevel(game.levelIndex + 1);
};

function finishTest(success, reason) {
  game.recorder.stop();
  game.mode = 'done';
  if (success) {
    game.crossings++;
    const cost = totalStructureCost(game.world.members);
    // The truck keeps rolling on ground friction and settles on the far
    // plateau; the result scene gives it a moment to level out.
    showBanner(game, '★ CROSSING COMPLETE ★', `The truck made it across ${game.level.name} — structure cost $${cost}.`, false);
    sounds.win();
  } else {
    showBanner(game, '💥 BRIDGE DOWN', reason, true);
    sounds.lose();
  }
  updateHud(game);
}

function stepGame() {
  const world = game.world;
  // Gusty wind: a slow swell on top of the level's base wind.
  world.wind = game.windOn ? game.windStrength * (0.7 + 0.3 * Math.sin(world.time * 1.3)) : 0;
  const snapped = stepWorld(world, rng);
  if (snapped > 0) sounds.snap();
  game.tick++;
  game.recorder.capture(world, game.tick);
  if (game.mode === 'test' && game.truck) {
    game.testTime += STEP;
    driveTruck(world, game.truck, STEP, 1);
    const centre = truckCentreX(game.truck);
    if (centre > world.terrain.finishX()) {
      finishTest(true, '');
    } else if (truckHasFallen(game.truck, world.terrain)) {
      finishTest(false, 'The truck went swimming. Brace the middle and try again.');
    } else if (game.testTime > 30) {
      finishTest(false, 'The truck stalled out. A flatter deck helps it climb.');
    }
  }
  // Creaks when the structure groans under load.
  if (game.creakCooldown > 0) game.creakCooldown -= STEP;
  let maxStress = 0;
  for (const member of world.members) {
    if (!member.broken && member.stress > maxStress) maxStress = member.stress;
  }
  if (maxStress > 0.82 && game.creakCooldown <= 0) {
    sounds.creak();
    game.creakCooldown = 0.7;
  }
  void GRAVITY;
  void memberCost;
}

let accumulator = 0;
let lastTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (game.paused) return;
  if (!lastTime) lastTime = now;
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.25) dt = 0.25;
  accumulator += dt;
  if (game.mode === 'replay' && game.replayer) {
    const snap = game.replayer.advance();
    if (snap) {
      snap.positions.forEach((value, i) => {
        const point = game.world.points[Math.floor(i / 2)];
        if (!point) return;
        if (i % 2 === 0) point.x = value; else point.y = value;
      });
      snap.broken.forEach((broken, i) => {
        if (game.world.members[i]) game.world.members[i].broken = broken === 1;
      });
    } else {
      // Replay over: put the world back where it was and let the player rebuild.
      game.mode = 'build';
      if (game.preReplayPositions) {
        game.world.points.forEach((point, i) => {
          const pos = game.preReplayPositions[i];
          if (pos) { point.x = pos[0]; point.y = pos[1]; }
        });
      }
      game.statusMessage = 'Replay finished — strengthen the weak spot and test again.';
      updateHud(game);
    }
  } else {
    while (accumulator >= STEP) {
      stepGame();
      accumulator -= STEP;
    }
  }
  renderFrame(ctx, game.world, game.truck, game.drag, 1280, 800);
}

// ---- demo scenes for screenshots: real play, staged by query string ----
// ?shot=build    — a half-built bridge with the toolbar visible
// ?shot=cross    — the truck mid-crossing on a finished bridge
// ?shot=collapse — a weak deck snapping under truck + boulders
// ?shot=result   — truck past the flag, crossing banner up
function runShotScene(kind) {
  const world = game.world;
  if (kind === 'build') {
    buildDemoBridge(game.builder, game.level.budget);
    game.drag = { active: true, x1: 640, y1: 470, x2: 760, y2: 470, material: 'timber' };
    game.statusMessage = 'Drag to place a beam — snap to joints, mind the budget.';
  } else if (kind === 'cross') {
    buildDemoBridge(game.builder, game.level.budget);
    game.runTest();
    // Catch the truck mid-span, level on the deck — not already past the flag.
    for (let i = 0; i < 60 * 6; i++) {
      stepGame();
      if (game.truck && truckCentreX(game.truck) > 620) { for (let j = 0; j < 8; j++) stepGame(); break; }
    }
    game.paused = true;
  } else if (kind === 'collapse') {
    // A deck with no truss: it sags, snaps, and the truck goes down with it.
    const deckY = game.level.plateauY + 6;
    const left = game.level.leftEdge - 6;
    const right = game.level.rightEdge + 6;
    const segs = 2;
    for (let i = 0; i < segs; i++) {
      buildMember(game.builder, 'timber', left + ((right - left) / segs) * i, deckY, left + ((right - left) / segs) * (i + 1), deckY, budgetLeft());
    }
    // The truck rolls in first; the boulders drop on the deck just as it
    // reaches mid-span, and the span gives way right under it.
    game.runTest();
    for (let i = 0; i < 60 * 6; i++) {
      stepGame();
      if (game.truck && truckCentreX(game.truck) > 400) break;
    }
    dropBoulder(world, (left + right) / 2, deckY - 110);
    dropBoulder(world, (left + right) / 2 + 50, deckY - 170);
    dropBoulder(world, (left + right) / 2 - 50, deckY - 230);
    // Stop once the first member gives way and the truck has tumbled back
    // down toward the canyon, so the failure reads at a glance.
    for (let i = 0; i < 60 * 6; i++) {
      stepGame();
      if (game.world.members.some((m) => m.broken)) {
        for (let j = 0; j < 60; j++) stepGame();
        break;
      }
    }
    game.paused = true;
  } else if (kind === 'result') {
    buildDemoBridge(game.builder, game.level.budget);
    game.runTest();
    for (let i = 0; i < 60 * 12; i++) {
      stepGame();
      if (game.mode === 'done') break;
    }
    // Let the truck roll out and settle level on the far plateau.
    for (let i = 0; i < 60; i++) stepGame();
    game.paused = true;
  }
  updateHud(game);
}

loadLevel(0);
buildToolbar(game);
attachInput(canvas, game);
updateHud(game);
// Exposed for playtesting and screenshots: window.__bridgewright.
window.__bridgewright = game;

const shotKind = params.get('shot');
if (shotKind) {
  runShotScene(shotKind);
  renderFrame(ctx, game.world, game.truck, game.drag, 1280, 800);
} else {
  requestAnimationFrame(frame);
}
