// Bridgewright terrain — the canyon each level is built across.
// One clear job: describe the ground (plateaus, cliff faces, canyon floor)
// and the rim ledges where beams can be pinned for free.

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 800;

export const LEVELS = [
  {
    id: 'green-valley',
    name: 'Green Valley',
    hint: 'A gentle first crossing — timber alone can hold the truck.',
    leftEdge: 400,
    rightEdge: 800,
    plateauY: 540,
    floorY: 740,
    budget: 420,
    wind: 0,
    truckStartX: 180,
  },
  {
    id: 'howling-gorge',
    name: 'Howling Gorge',
    hint: 'A longer span in gusty wind — brace it with steel or cables.',
    leftEdge: 330,
    rightEdge: 950,
    plateauY: 520,
    floorY: 760,
    budget: 640,
    wind: 0.55,
    truckStartX: 150,
  },
  {
    id: 'bottomless-chasm',
    name: 'Bottomless Chasm',
    hint: 'The widest drop. Stone pillars from the floor can save a fortune.',
    leftEdge: 280,
    rightEdge: 1000,
    plateauY: 500,
    floorY: 780,
    budget: 900,
    wind: 0.35,
    truckStartX: 120,
  },
];

export function makeTerrain(level) {
  const cliffRun = 8; // horizontal run of each cliff face: near-vertical,
  // so a bridge end meets the far plateau with no gap to jump.
  return {
    level,
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
    // Ground height at x: plateau, sloping cliff face, canyon floor.
    groundHeightAt(x) {
      const lv = level;
      if (x <= lv.leftEdge) return lv.plateauY;
      if (x < lv.leftEdge + cliffRun) {
        const t = (x - lv.leftEdge) / cliffRun;
        return lv.plateauY + (lv.floorY - lv.plateauY) * t * t;
      }
      if (x <= lv.rightEdge) return lv.floorY;
      if (x < lv.rightEdge + cliffRun) {
        const t = (x - lv.rightEdge) / cliffRun;
        return lv.floorY - (lv.floorY - lv.plateauY) * t * t;
      }
      return lv.plateauY;
    },
    // Anchor ledges: the two cliff rims where beams pin for free.
    anchorSpots() {
      return [
        { x: level.leftEdge - 6, y: level.plateauY },
        { x: level.rightEdge + 6, y: level.plateauY },
      ];
    },
    // Finish line: the truck centre must pass this x on the far plateau.
    finishX() {
      return level.rightEdge + 130;
    },
  };
}
