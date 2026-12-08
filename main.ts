/**
 * Gol Nusantara — make.fun entry build script.
 *
 * Run with Node 22+ (type-stripping):  node main.ts
 * Copies the static game (game/) and the real screenshots (screenshots/)
 * into the output directory, then writes dossier.json with the kit's
 * buildDossier using the exact caps from vendor/makefun-game.ts, plus
 * build-info.json. The game itself is plain HTML/CSS/JS with zero
 * network requests and zero dependencies.
 *
 * Output directory: the grader runs this with a read-only repository at
 * /bot and a writable /output, so it writes to MAKEFUN_OUTPUT_DIR when
 * set (the grader sets it to /output) and to a local out/ otherwise.
 * Writing into the repository itself fails in the grader (read-only).
 */
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = path.dirname(fileURLToPath(import.meta.url));
const gameDir = path.join(root, 'game');
const shotsDir = path.join(root, 'screenshots');
// Grader convention (kit starter): output goes to MAKEFUN_OUTPUT_DIR
// (/output in the grader), never into the read-only repository.
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? path.join(root, 'out');

function listFiles(dir: string, base: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, base));
    else out.push(path.relative(base, p));
  }
  return out.sort();
}

// The grader reads /output as a different user, so every file left there
// must be world-readable (0644) and every directory world-readable and
// enterable (0755), whatever the container's umask. Best effort: the
// grader's defaults already produce those modes, this only guarantees it.
function chmodTree(dir: string): void {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    try {
      const st = statSync(p);
      if (st.isDirectory()) {
        chmodSync(p, 0o755);
        chmodTree(p);
      } else if (st.isFile()) {
        chmodSync(p, 0o644);
      }
    } catch {
      // Leave the file as the platform made it.
    }
  }
}

function main(): void {
  if (!existsSync(path.join(gameDir, 'index.html'))) {
    console.error('ERROR: game/index.html not found — nothing to build.');
    process.exit(1);
  }
  if (!existsSync(shotsDir) || readdirSync(shotsDir).filter((f) => !f.startsWith('.')).length < 3) {
    console.error('ERROR: screenshots/ must hold at least 3 renders of the game.');
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  cpSync(gameDir, path.join(outDir, 'game'), { recursive: true });
  cpSync(shotsDir, path.join(outDir, 'screenshots'), { recursive: true });

  // Caps exactly as the kit header prescribes; the scorer runs this same
  // file byte-for-byte and requires dossier.json to match.
  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(path.join(outDir, 'dossier.json'), dossier);

  const files = listFiles(outDir, outDir);
  // No wall-clock time here: the grader runs the program twice and the
  // two outputs must match byte for byte, so nothing in /output may
  // depend on when the run happened.
  const manifest = {
    name: 'Gol Nusantara',
    bounty: 'best-soccer-game-20261207-1600',
    entry: 'game/index.html',
    files,
  };
  writeFileSync(path.join(outDir, 'build-info.json'), JSON.stringify(manifest, null, 2) + '\n');
  chmodTree(outDir);
  console.log('Gol Nusantara build OK');
  console.log('  out/: ' + files.length + ' files');
  for (const f of files) console.log('    - ' + f);
  console.log('  open out/game/index.html in a desktop browser to play (fully offline).');
}

main();
