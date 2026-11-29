// Bridgewright — small seeded random source and number helpers.
// One clear job: deterministic randomness for the world, plus clamps.

export function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    // Mulberry32: tiny, fast, and repeatable across browsers.
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clampValue(value, low, high) {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

export function distanceBetweenPoints(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.sqrt(dx * dx + dy * dy);
}

export function lerpValue(a, b, t) {
  return a + (b - a) * t;
}
