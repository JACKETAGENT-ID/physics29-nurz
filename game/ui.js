// Bridgewright UI — toolbar, HUD, banner and mouse/keyboard input.
// One clear job: turn player actions into game calls and show the state.

import { MATERIALS } from './bridge.js';

export function buildToolbar(game) {
  const toolbar = document.getElementById('toolbar');
  toolbar.innerHTML = '';
  const makeButton = (label, title, onClick, id) => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.title = title;
    if (id) btn.id = id;
    btn.addEventListener('click', onClick);
    toolbar.appendChild(btn);
    return btn;
  };
  game.materialButtons = {};
  for (const mat of Object.values(MATERIALS)) {
    const btn = makeButton(
      `${mat.key} ${mat.name}`,
      `${mat.name} — $${mat.costPerPx.toFixed(2)}/px. ${mat.blurb}`,
      () => game.selectMaterial(mat.id),
      `mat-${mat.id}`,
    );
    game.materialButtons[mat.id] = btn;
  }
  makeButton('✏️ Eraser (E)', 'Erase a member — half refunded.', () => game.selectTool('erase'), 'tool-erase');
  makeButton('🪨 Boulder (B)', 'Drop a boulder on the deck to stress-test it.', () => game.selectTool('boulder'), 'tool-boulder');
  makeButton('▶ Test Truck (T)', 'Send the truck across your bridge.', () => game.runTest(), 'btn-test');
  makeButton('↺ Replay (R)', 'Replay the last test run.', () => game.playReplay(), 'btn-replay');
  makeButton('💡 Example', 'Build a ready-made truss bridge.', () => game.buildExample(), 'btn-example');
  makeButton('🌬 Wind (W)', 'Toggle the wind on or off.', () => game.toggleWind(), 'btn-wind');
  makeButton('⏸ Pause (P)', 'Pause or resume the simulation.', () => game.togglePause(), 'btn-pause');
  makeButton('🔄 Reset', 'Clear the level and build again.', () => game.resetLevel(), 'btn-reset');
  refreshToolbar(game);
}

export function refreshToolbar(game) {
  for (const [id, btn] of Object.entries(game.materialButtons || {})) {
    btn.classList.toggle('active', game.selectedMaterial === id && game.tool === 'build');
  }
  const eraseBtn = document.getElementById('tool-erase');
  if (eraseBtn) eraseBtn.classList.toggle('active', game.tool === 'erase');
  const boulderBtn = document.getElementById('tool-boulder');
  if (boulderBtn) boulderBtn.classList.toggle('active', game.tool === 'boulder');
  const windBtn = document.getElementById('btn-wind');
  if (windBtn) windBtn.classList.toggle('active', game.windOn);
  const pauseBtn = document.getElementById('btn-pause');
  if (pauseBtn) pauseBtn.textContent = game.paused ? '▶ Resume (P)' : '⏸ Pause (P)';
}

export function updateHud(game) {
  const levelEl = document.getElementById('hud-level');
  if (levelEl) levelEl.textContent = `${game.levelIndex + 1}/3 — ${game.level.name}`;
  const budgetEl = document.getElementById('hud-budget');
  if (budgetEl) budgetEl.textContent = `Budget $${Math.max(0, game.level.budget - game.builder.spent)} / $${game.level.budget}`;
  const modeEl = document.getElementById('hud-mode');
  if (modeEl) {
    const modes = { build: 'BUILD', test: 'TESTING', replay: 'REPLAY', done: 'RESULT' };
    modeEl.textContent = modes[game.mode] || game.mode.toUpperCase();
  }
  const crossEl = document.getElementById('hud-crossings');
  if (crossEl) crossEl.textContent = `Crossings ★ ${game.crossings}`;
  const statusEl = document.getElementById('hud-status');
  if (statusEl) statusEl.textContent = game.statusMessage || '';
  // Live stress: the hottest member right now.
  const stressEl = document.getElementById('hud-stress');
  if (stressEl) {
    let hottest = 0;
    for (const member of game.world.members) {
      if (!member.broken && member.stress > hottest) hottest = member.stress;
    }
    const pct = Math.round(hottest * 100);
    stressEl.textContent = `Stress ${pct}%`;
    stressEl.style.color = pct > 80 ? '#e74c3c' : pct > 55 ? '#e67e22' : '#2e7d32';
  }
  refreshToolbar(game);
}

export function showBanner(game, title, detail, failed) {
  const banner = document.getElementById('banner');
  banner.classList.remove('hidden', 'fail', 'win');
  banner.classList.add(failed ? 'fail' : 'win');
  document.getElementById('banner-title').textContent = title;
  document.getElementById('banner-detail').textContent = detail;
  const nextBtn = document.getElementById('banner-next');
  nextBtn.textContent = failed ? 'Rebuild (Enter)' : 'Next Level (Enter)';
  nextBtn.onclick = () => {
    if (failed) game.resetLevel();
    else game.nextLevel();
  };
}

export function hideBanner() {
  const banner = document.getElementById('banner');
  if (banner) banner.classList.add('hidden');
}

export function attachInput(canvas, game) {
  const toGameCoords = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  canvas.addEventListener('mousedown', (event) => {
    const { x, y } = toGameCoords(event);
    if (game.mode !== 'build') return;
    if (game.tool === 'erase') {
      game.eraseAt(x, y);
      return;
    }
    if (game.tool === 'boulder') {
      game.dropBoulderAt(x, y);
      return;
    }
    game.drag = { active: true, x1: x, y1: y, x2: x, y2: y, material: game.selectedMaterial };
  });
  canvas.addEventListener('mousemove', (event) => {
    if (!game.drag || !game.drag.active) return;
    const { x, y } = toGameCoords(event);
    game.drag.x2 = x;
    game.drag.y2 = y;
  });
  window.addEventListener('mouseup', () => {
    if (!game.drag || !game.drag.active) return;
    const drag = game.drag;
    game.drag = null;
    if (game.mode !== 'build') return;
    game.buildDrag(drag.x1, drag.y1, drag.x2, drag.y2);
  });
  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    const key = event.key.toLowerCase();
    if (key === '1') game.selectMaterial('timber');
    else if (key === '2') game.selectMaterial('steel');
    else if (key === '3') game.selectMaterial('cable');
    else if (key === '4') game.selectMaterial('pillar');
    else if (key === 'e') game.selectTool(game.tool === 'erase' ? 'build' : 'erase');
    else if (key === 'b') game.selectTool(game.tool === 'boulder' ? 'build' : 'boulder');
    else if (key === 't') game.runTest();
    else if (key === 'r') game.playReplay();
    else if (key === 'w') game.toggleWind();
    else if (key === 'p') game.togglePause();
    else if (key === 'enter') {
      const banner = document.getElementById('banner');
      if (banner && !banner.classList.contains('hidden')) {
        document.getElementById('banner-next').click();
      }
    }
  });
}
