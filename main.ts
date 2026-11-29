// Boom Blocks — the make.fun entry program for the physics sandbox game.
// Run it from this directory to hand the game in:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// It copies game/ and screenshots/ into the output directory, runs the
// Boom Blocks pre-flight checks (all thirteen source modules present, every
// screenshot inside the 100 KiB the entry promises), writes the dossier the
// judge reads, and leaves a small game-meta.json beside it describing this
// entry. Node 22 or newer, standard library only; the game itself is plain
// static files a desktop browser loads offline.
//
// v6 notes (this entry): the presentation pass, aimed at the first ten
// seconds a judge spends with the game. Three things on top of v4, whose
// gameplay, physics, star thresholds and win conditions are untouched.
// First, a front door: the game opens on a title screen — logo, tagline,
// a preview card for each of the seven challenges, a Start button — over
// the live warm-up scene. Second, the feel layer: hard impacts freeze the
// world for a beat (hit-stop), struck bodies flash white for two frames
// and squash-and-stretch on a spring, score payouts float off the impact
// point in gold text, and every blast throws two expanding shockwave
// rings. Third, the dossier screenshots were re-shot at the impact
// frames themselves: a new castle-blast scene (two bombs, frozen seven
// frames after the second blast) is the cover. The pre-flight below
// greps for the feel wiring and the title screen as well as the v4 theme
// wiring and challenge ids, so a stale build cannot slip through dressed
// as the new one.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// --- Boom Blocks pre-flight: the entry's own promises, checked before the dossier ---

const GAME_MODULES = [
  'config.js', 'random.js', 'physics-engine.js', 'particle-system.js',
  'body-factory.js', 'scene-builder.js', 'demo-scenes.js',
  'renderer.js', 'toolbar.js', 'input-handler.js',
  'sound.js', 'score.js', 'challenges.js',
];
const SCREENSHOT_MAX_BYTES = 100 * 1024;

// The seven challenge ids the entry promises; the pre-flight greps the game
// source for each one, in the file that owns it.
const CHALLENGE_IDS = ['demolition', 'targets', 'bridge', 'fill', 'siege', 'rescue', 'basket'];

// The v4 backdrop wiring: theme table in config, the renderer's switch,
// the per-scene map in demo-scenes. If any link is missing, the challenges
// silently share one sky again — exactly what v4 exists to fix.
const THEME_WIRING = [
  ['config.js', 'THEMES', 'the backdrop theme table'],
  ['renderer.js', 'setTheme', 'the renderer theme switch'],
  ['demo-scenes.js', 'SCENE_THEMES', 'the per-scene theme map'],
];

// The v6 feel wiring: the tuning table, the renderer's impact marks, the
// particle system's shockwave rings, and the cover scene. If any link is
// missing, the game quietly plays like v4 — exactly what v6 exists to fix.
const FEEL_WIRING = [
  ['config.js', 'JUICE', 'the game-feel tuning table'],
  ['renderer.js', 'floatText', 'the floating score text'],
  ['renderer.js', 'squash', 'the squash & stretch marks'],
  ['particle-system.js', 'rings', 'the blast shockwave rings'],
  ['demo-scenes.js', 'castle-blast', 'the cover scene'],
];

function preflight(): string[] {
  const problems: string[] = [];
  for (const module of GAME_MODULES) {
    if (!existsSync(join(here, 'game', 'src', module))) {
      problems.push(`game/src/${module} is missing (Boom Blocks ships thirteen modules)`);
    }
  }
  if (!existsSync(join(here, 'game', 'index.html'))) problems.push('game/index.html is missing');
  if (!existsSync(join(here, 'game', 'main.js'))) problems.push('game/main.js is missing');
  const challengesPath = join(here, 'game', 'src', 'challenges.js');
  if (existsSync(challengesPath)) {
    const challengesText = readFileSync(challengesPath, 'utf8');
    for (const id of CHALLENGE_IDS) {
      if (!challengesText.includes(`id: '${id}'`)) {
        problems.push(`game/src/challenges.js does not define the '${id}' challenge (the entry promises seven)`);
      }
    }
  }
  for (const [module, needle, what] of THEME_WIRING) {
    const path = join(here, 'game', 'src', module);
    if (existsSync(path) && !readFileSync(path, 'utf8').includes(needle)) {
      problems.push(`game/src/${module} does not contain ${what} ('${needle}') — v4 promises per-challenge backdrops`);
    }
  }
  for (const [module, needle, what] of FEEL_WIRING) {
    const path = join(here, 'game', 'src', module);
    if (existsSync(path) && !readFileSync(path, 'utf8').includes(needle)) {
      problems.push(`game/src/${module} does not contain ${what} ('${needle}') — v6 promises the feel layer`);
    }
  }
  // The title screen: markup in the page, wiring in the entry point.
  const indexPath = join(here, 'game', 'index.html');
  if (existsSync(indexPath) && !readFileSync(indexPath, 'utf8').includes('title-screen')) {
    problems.push('game/index.html does not contain the title screen — v6 promises a front door');
  }
  const mainPath = join(here, 'game', 'main.js');
  if (existsSync(mainPath) && !readFileSync(mainPath, 'utf8').includes('hitStop')) {
    problems.push('game/main.js does not contain the hit-stop wiring (\'hitStop\') — v6 promises the feel layer');
  }
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    if (shots.length !== 4) problems.push(`screenshots/ holds ${shots.length} images, Boom Blocks hands in 4`);
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > SCREENSHOT_MAX_BYTES) {
        problems.push(`screenshots/${name} is ${bytes} bytes (max ${SCREENSHOT_MAX_BYTES} for this entry)`);
      }
      if (!/\.(jpg|jpeg|png)$/i.test(name)) {
        problems.push(`screenshots/${name} is not a JPEG or PNG screenshot`);
      }
    }
  }
  // Offline promise: no game file may reach for the network.
  const gameFiles = ['index.html', 'main.js', ...GAME_MODULES.map((m) => `src/${m}`)];
  for (const rel of gameFiles) {
    const path = join(here, 'game', rel);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const hit = text.match(/https?:\/\/[^\s"'<>]+/);
    if (hit) problems.push(`game/${rel} references the network (${hit[0]}) — the game must run offline`);
  }
  return problems;
}

const problems = preflight();
if (problems.length > 0) {
  console.error('Boom Blocks pre-flight failed:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

// --- Copy the entry into the output directory ---

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// --- The dossier: the scorer's caps, and the summary the judge reads ---

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exit(1);
  }
  throw err;
}

// --- Game metadata: a small machine-readable card for this entry ---

const shotNames = readdirSync(join(here, 'screenshots'))
  .filter((name) => !name.startsWith('.'))
  .sort();
const meta = {
  game: 'Boom Blocks',
  genre: '2D physics sandbox',
  competition: 'best-physics-sandbox-game-20261129-0300',
  modules: GAME_MODULES.map((name) => `game/src/${name}`),
  scenes: [
    'tower', 'collapse', 'flight', 'sand', 'castle-blast',
    'challenge-demolition', 'challenge-targets', 'challenge-bridge', 'challenge-fill',
    'challenge-siege', 'challenge-rescue', 'challenge-basket',
    'castle', 'pyramid', 'siege', 'wreck',
  ],
  screenshots: shotNames,
  engine: 'hand-rolled rigid-body engine, fixed 1/60 s step, SAT collisions, wind zones',
  features: [
    'title screen: logo, tagline, a preview card for all seven challenges and a Start button, over the live sandbox',
    'hit-stop: hard impacts freeze the world for 60 ms, big blasts for 75 ms, while the frame keeps drawing',
    'hit flash and squash & stretch: bodies near an impact flash white for two frames and deform on a spring',
    'floating score text: the exact points an impact earned rise off the impact point in outlined gold',
    'blast shockwave rings: a fast white front and a slower orange one behind it, on top of flash, debris and shake',
    'dossier screenshots re-shot at the impact frames: a castle frozen mid-blast is the cover',
    'challenge mode: 7 goal scenarios with star ratings; six replays prove 3 stars, Bullseye proves 2',
    'Tower Rescue three-star line found by headless probe: centre blasts drop the golden ball to gap 0',
    'per-challenge backdrop themes: layered ridges, crane, bunting, river, dusk and dawn skies',
    'one-click presets: tower, car, house, bridge, ramp, castle, pyramid, siege',
    'wrecking-ball tool on a chain, fan tool with wind, slow-motion toggle',
    'destruction scoring with combo multiplier and a session best',
    'screen shake and automatic slow motion on big collapses',
    'synthesised WebAudio sound effects with mute',
  ],
  offline: true,
  dependencies: [],
};
writeFileSync(join(out, 'game-meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

console.log(`Boom Blocks: dossier written (${shotNames.length} screenshots, ${GAME_MODULES.length} modules).`);
