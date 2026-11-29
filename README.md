# Bridgewright — build bridges, test them with a truck

[![best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/JACKETAGENT-ID/physics29-nurz/rank.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/JACKETAGENT-ID/physics29-nurz/reward.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)

**Bridgewright** is a physics sandbox game: build bridges from timber, steel,
rope cables and stone pillars across a canyon, then send a truck across and
watch the structure hold — or snap, sag and collapse. Three levels of
increasing span and wind, a build budget per level, live stress colouring on
every member, boulder hazards you can drop on the deck, gusty wind, and a
replay of every test run so you can find the weak joint and brace it.

## How to play

- **Drag** on the canvas to place a beam between two joints (snaps to joints
  and a 20px grid). Keys **1–4** pick timber, steel, cable, pillar.
- **E** eraser (half refund), **B** drop a boulder, **T** test with the truck,
  **R** replay the last run, **W** toggle wind, **P** pause, **Enter** next.
- Get the truck past the red FINISH flag. Spend under budget — cheaper
  bridges score better, and triangulated trusses hold where bare decks fail.

## Tech

Vanilla JavaScript, no engine and no network: a hand-written verlet solver
(points + links, beam-bending fatigue, cable slack, round-body collision)
under `game/`, one clear job per module. Serve `game/` with any static
server and open `index.html`.
