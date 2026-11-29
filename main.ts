// Bridgewright hand-in (Node 22, standard library only).
//
// This program hands the game in: it copies game/ and screenshots/ from
// beside this file into /output (or MAKEFUN_OUTPUT_DIR outside the grader)
// and writes /output/dossier.json with the vendored make.fun library.
// It runs twice in the grader and both runs must write the same bytes,
// so everything below is deterministic: plain copies, no timestamps.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all,
// or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(source: string, target: string): void {
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true });
}

function countGameEntries(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    total += 1;
    if (entry.isDirectory()) total += countGameEntries(join(dir, entry.name));
  }
  return total;
}

// A short report of every dossier refusal buildDossier would make, one line
// each, so a local run shows them all instead of stopping at the first.
function listRefusals(root: string): string[] {
  const lines: string[] = [];
  const gameDir = join(root, 'game');
  const shotDir = join(root, 'screenshots');
  const fmt = (n: number) => n.toLocaleString('en-US');
  if (existsSync(gameDir)) {
    const entries = countGameEntries(gameDir);
    if (entries > caps.game_max_files) {
      lines.push(`dossier cap: game has ${fmt(entries)} entries, max ${fmt(caps.game_max_files)}`);
    }
  } else {
    lines.push('dossier: game/ is missing');
  }
  if (existsSync(shotDir)) {
    const shots = readdirSync(shotDir).filter((name) => !name.startsWith('.'));
    if (shots.length > caps.screenshots.max) {
      lines.push(`dossier cap: ${shots.length} screenshots, max ${caps.screenshots.max}`);
    }
    for (const name of shots) {
      const size = lstatSync(join(shotDir, name)).size;
      if (size > caps.screenshots.max_bytes) {
        lines.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes, max ${fmt(caps.screenshots.max_bytes)}`);
      }
    }
  } else {
    lines.push('dossier: screenshots/ is missing');
  }
  return lines;
}

mkdirSync(outputDir, { recursive: true });
if (!existsSync(join(repoRoot, 'game'))) {
  console.error('dossier: game/ is missing from the repository');
  process.exitCode = 1;
} else {
  copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
}
if (existsSync(join(repoRoot, 'screenshots'))) {
  copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
}

try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  // Self-check: the dossier we just wrote must parse back as JSON, so a
  // truncated or corrupt write is caught here, not by the grader.
  const written = readFileSync(join(outputDir, 'dossier.json'), 'utf8');
  JSON.parse(written);
  console.log(`wrote ${outputDir}/dossier.json (${written.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const extra = listRefusals(outputDir);
  console.error(`dossier: ${err.message}`);
  for (const line of extra) console.error(line);
  process.exitCode = 1;
}
