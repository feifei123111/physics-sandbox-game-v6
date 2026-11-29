// Boom Blocks — game entry point.
// Three modes: interactive (the sandbox, with a requestAnimationFrame loop
// and a fixed-step accumulator), screenshot mode (`?scene=tower` etc.), which
// builds one deterministic scene, steps it, renders a single frame and stops
// — so screenshots are always reproducible — and self-test mode
// (`?selftest=1`), which runs every tool and every challenge headlessly and
// writes PASS/FAIL into the page for the test harness to read.
// v6: the presentation pass. Interactive mode now opens on a title screen
// (logo, tagline, a preview card for each of the seven challenges, Start)
// over the live warm-up scene; impacts drive a feel layer — hit-stop on
// hard hits, a white flash and a squash on the bodies struck (the
// renderer owns those marks), and floating score text that pays out the
// exact points the Score banked, floated off the last impact point.
// Nothing here changes a rule: the hooks below only listen.

import { WORLD, PHYSICS, JUICE } from './src/config.js';
import { Engine } from './src/physics-engine.js';
import { ParticleSystem } from './src/particle-system.js';
import { Renderer } from './src/renderer.js';
import { Toolbar } from './src/toolbar.js';
import { InputHandler } from './src/input-handler.js';
import { Rng } from './src/random.js';
import { runDemoScene, DEMO_SCENES, SCENE_THEMES } from './src/demo-scenes.js';
import {
  buildTower, buildCar, buildHouse, buildBridge, buildRamp,
  buildCastle, buildPyramid, buildWreckingBall,
} from './src/scene-builder.js';
import { makeBall, makeFan, fanZone } from './src/body-factory.js';
import { SoundEngine } from './src/sound.js';
import { Score } from './src/score.js';
import { ChallengeManager, CHALLENGES } from './src/challenges.js';

// Surface any load-time error in the title so a headless check can see it.
window.addEventListener('error', (event) => {
  document.title = `Boom Blocks — ERROR: ${event.message}`;
});

const params = new URLSearchParams(location.search);
const sceneName = params.get('scene');
const selfTest = params.get('selftest') === '1';
const canvas = document.getElementById('game');
canvas.width = WORLD.width;
canvas.height = WORLD.height;

const engine = new Engine();
const particles = new ParticleSystem(engine);
const renderer = new Renderer(canvas);
const sound = new SoundEngine();
const score = new Score();

const rng = new Rng(20261129);

// --- The feel layer's state (v6) --------------------------------------------
// hitStopUntil is a performance.now() deadline: while it lies in the
// future the loop draws but does not step, so a hard hit lands as a
// frozen frame with its flash and squash at full strength. lastImpact
// is where the floating score text anchors — the action's own spot.

let hitStopUntil = 0;
let lastImpact = null;

function hitStop(ms) {
  hitStopUntil = Math.max(hitStopUntil, performance.now() + ms);
}

// --- HUD: score, challenge bar, result overlay ------------------------------

const hudScore = document.getElementById('hud-score');
const challengeBar = document.getElementById('challenge-bar');
const resultOverlay = document.getElementById('result-overlay');

function updateHud() {
  if (hudScore) {
    const base = score.combo > 1
      ? `SCORE ${score.points} · COMBO ×${score.combo}`
      : `SCORE ${score.points}`;
    hudScore.textContent = score.sessionBest > 0 ? `${base} · BEST ${score.sessionBest}` : base;
  }
  if (!challengeBar) return;
  const hud = challenges.hud();
  if (!hud) {
    challengeBar.classList.add('hidden');
    return;
  }
  challengeBar.classList.remove('hidden');
  document.getElementById('ch-name').textContent = `${hud.icon} ${hud.name}`;
  document.getElementById('ch-objective').textContent = hud.objective;
  document.getElementById('ch-detail').textContent = hud.detail || hud.hint;
  document.getElementById('ch-meta').textContent =
    (hud.timeLeft !== null ? `⏱ ${hud.timeLeft}s · ` : '') + hud.meta;
  document.getElementById('ch-fill').style.width = `${Math.round(hud.progress * 100)}%`;
  const testBtn = document.getElementById('ch-test-btn');
  testBtn.classList.toggle('hidden', !hud.canTest);
  challengeBar.classList.toggle('done', hud.status !== 'playing');
}

function showResult(result) {
  if (!resultOverlay) return;
  const stars = result.won ? '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars) : '☆☆☆';
  document.getElementById('result-title').textContent =
    result.won ? `${result.icon} ${result.name} Complete!` : `${result.icon} ${result.name} — Not Quite`;
  document.getElementById('result-stars').textContent = stars;
  document.getElementById('result-score').textContent =
    `Score: ${result.score} · Session best: ${score.sessionBest}`;
  document.getElementById('result-detail').textContent = result.detail;
  const replay = document.getElementById('result-replay');
  const next = document.getElementById('result-next');
  const sandbox = document.getElementById('result-sandbox');
  replay.onclick = () => { hideResult(); startChallenge(result.id); };
  const idx = CHALLENGES.findIndex((c) => c.id === result.id);
  const following = CHALLENGES[(idx + 1) % CHALLENGES.length];
  next.onclick = () => { hideResult(); startChallenge(following.id); };
  sandbox.onclick = () => { hideResult(); quitToSandbox(); };
  resultOverlay.classList.remove('hidden');
}

function hideResult() {
  if (resultOverlay) resultOverlay.classList.add('hidden');
}

// --- Challenge manager ------------------------------------------------------

const challenges = new ChallengeManager(engine, particles, score, {
  onWin: (result) => { sound.win(); showResult(result); updateHud(); },
  onLose: (result) => { sound.lose(); showResult(result); updateHud(); },
});

// Blasts paint particles, play the boom, kick the camera and — when the
// blast actually caught a lot of bodies — roll a collapse rumble. A
// blast that shoves eight or more bodies also earns the long hit-stop:
// the whole field freezes for a beat at the moment it lets go.
engine.onBlast = (x, y, radius) => {
  particles.burst(x, y, radius);
  sound.boom();
  const hit = engine.lastBlast ? engine.lastBlast.hit : 0;
  renderer.shake(Math.min(12, 2.5 + hit * 0.55));
  if (hit >= 8) sound.rumble();
  if (hit >= JUICE.blastHitStopBodies) hitStop(JUICE.blastHitStopMs);
};
// The hardest impacts clank (steel on steel); the rest thud. Every
// impact also feeds the feel layer: the renderer stamps its flash and
// squash on the bodies near the point, and a hard enough hit freezes
// the world for JUICE.hitStopMs.
engine.onImpact = (strength, x, y) => {
  if (strength > 0.72) sound.clank(strength);
  else sound.thud(strength);
  if (typeof x === 'number' && typeof y === 'number') {
    lastImpact = { x, y };
    renderer.impact(x, y, strength, engine.bodies);
    if (strength >= JUICE.hitStopStrength) hitStop(JUICE.hitStopMs);
  }
};

let slowmo = false;
let muted = false;

function boomAll() {
  const bombs = engine.bodies.filter((b) => b.kind === 'bomb' && !b.dead);
  if (bombs.length === 0) {
    // No bombs? Blow up the middle of the field anyway — it is a sandbox.
    engine.explode(WORLD.width / 2, WORLD.height / 2, PHYSICS.blastRadius, PHYSICS.blastPower);
    return;
  }
  for (const bomb of bombs) {
    engine.explode(bomb.x, bomb.y);
    engine.remove(bomb);
  }
}

function buildWarmup() {
  buildTower(engine, rng, WORLD.width / 2 + 160, 8);
  buildCar(engine, rng, 300, WORLD.groundTop - 60);
  buildHouse(engine, rng, 980);
  score.snapshot(engine.bodies);
}

function clearField() {
  engine.clear();
  particles.list.length = 0;
  score.reset();
  challenges.quit();
  renderer.setTheme('default');
  toolbar.setChallenge(null);
  hideResult();
  updateHud();
}

function startChallenge(id) {
  hideResult();
  if (challenges.start(id)) {
    toolbar.setChallenge(id);
    // Each challenge paints its own backdrop (v4 themes); Fill the Bin
    // keeps the plain sandbox sky.
    renderer.setTheme(id === 'fill' ? 'default' : id);
    sound.click();
    updateHud();
  }
}

function quitToSandbox() {
  challenges.quit();
  toolbar.setChallenge(null);
  renderer.setTheme('default');
  hideResult();
  engine.clear();
  particles.list.length = 0;
  score.reset();
  buildWarmup();
  updateHud();
}

function toggleSlowmo() {
  slowmo = !slowmo;
  toolbar.setSlowmo(slowmo);
  sound.click();
}

function toggleMute() {
  muted = !muted;
  sound.setMuted(muted);
  toolbar.setMuted(muted);
}

const builders = {
  tower: () => buildTower(engine, rng, WORLD.width / 2 + 120, 10),
  car: () => buildCar(engine, rng, 320, WORLD.groundTop - 60),
  house: () => buildHouse(engine, rng, WORLD.width / 2),
  bridge: () => buildBridge(engine, rng, WORLD.width / 2, 7),
  ramp: () => buildRamp(engine, rng, WORLD.width / 2 - 120),
  castle: () => buildCastle(engine, rng, WORLD.width / 2),
  pyramid: () => buildPyramid(engine, rng, WORLD.width / 2),
  siege: () => buildCastle(engine, rng, WORLD.width / 2, { siege: true }),
};

const toolbar = new Toolbar(document.getElementById('toolbar-root'), {
  build: (kind) => {
    // The castle presets get the dusk siege backdrop; the rest reset it.
    renderer.setTheme(kind === 'castle' || kind === 'siege' ? 'siege' : 'default');
    builders[kind]?.();
  },
  boom: boomAll,
  clear: clearField,
  challenge: (id) => startChallenge(id),
  sandbox: () => quitToSandbox(),
  toggleSlowmo,
  toggleMute,
});

let hintTimer = null;
const input = new InputHandler(canvas, engine, particles, toolbar, {
  boom: boomAll,
  clear: clearField,
  onSpawn: (kind, body) => challenges.onSpawn(kind, body),
  onDenied: (kind) => {
    const hint = document.getElementById('hint-line');
    if (!hint) return;
    hint.textContent = `Out of ${kind}s in this challenge — finish it or pick another!`;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      const tool = toolbar.tool;
      hint.textContent = `${tool}: pick a tool and play`;
    }, 2500);
  },
  onPlaced: () => sound.pop(),
  onPlaceFan: () => sound.pop(),
  onFlipFan: () => sound.click(),
  toggleSlowmo,
  toggleMute,
});

// The bridge test button lives in the challenge bar, not the toolbar.
document.getElementById('ch-test-btn').addEventListener('click', () => {
  if (challenges.testBridge()) sound.click();
});

// Audio needs a user gesture first; unlock on the first pointer or key press.
const unlockOnce = () => sound.unlock();
window.addEventListener('pointerdown', unlockOnce, { once: true });
window.addEventListener('keydown', unlockOnce, { once: true });

// Test hooks: the headless harness drives the game through these.
window.__boom = { engine, particles, renderer, toolbar, input, sound, score, challenges };

// --- Title screen (v6) --------------------------------------------------------
// The front door: filled from the same CHALLENGES table the toolbar and
// the challenge manager use, so the preview can never drift from the
// game. It only exists in interactive mode — screenshot and self-test
// modes never unhide it — and Start hands over to the how-to card.

const titleScreen = document.getElementById('title-screen');
{
  const list = document.getElementById('title-challenges');
  if (list) {
    for (const c of CHALLENGES) {
      const cell = document.createElement('div');
      cell.className = 'title-ch';
      cell.innerHTML = `<span class="title-ch-icon">${c.icon}</span><span><span class="title-ch-name">${c.name}</span><br><span class="title-ch-obj">${c.objective}</span></span>`;
      list.appendChild(cell);
    }
  }
}

function showTitle() {
  if (titleScreen) titleScreen.classList.remove('hidden');
}

document.getElementById('title-start')?.addEventListener('click', () => {
  if (titleScreen) titleScreen.classList.add('hidden');
  sound.click();
  const howto = document.getElementById('howto');
  if (howto) howto.classList.remove('hidden');
});

// --- Floating score text (v6) -------------------------------------------------
// The Score pays out inside scan() and the challenge manager; this watch
// turns each rise in the banked total into one gold label floated off
// the last impact point (or the fastest body, when the points came from
// a collapse nobody touched). The amount is always the real delta.

let floatedPoints = 0;

function floatScoreGains() {
  if (score.points > floatedPoints) {
    const gained = score.points - floatedPoints;
    let x;
    let y;
    if (lastImpact) {
      x = lastImpact.x;
      y = lastImpact.y - 16;
    } else {
      let best = null;
      let bestSpeed = -1;
      for (const b of engine.bodies) {
        if (b.dead || b.isStatic) continue;
        const s = Math.hypot(b.vx, b.vy);
        if (s > bestSpeed) { bestSpeed = s; best = b; }
      }
      if (best) { x = best.x; y = best.y - 26; }
    }
    if (x !== undefined) renderer.floatText(x, y, `+${gained}`);
  }
  floatedPoints = score.points;
}

// --- Self-test mode: every tool, every challenge, headless -------------------

function runSelfTest() {
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
  const nowSec = () => performance.now() / 1000;
  try {
    // Tools: spawn one of each solid body, erase one, pour both particles.
    const before = engine.count;
    for (const tool of ['box', 'ball', 'plank', 'wheel', 'bomb']) {
      input.spawnAt(tool, 200 + Math.random() * 100, 200);
    }
    check('tools-spawn', engine.count === before + 5, `count ${before} -> ${engine.count}`);
    const victim = engine.bodies[engine.bodies.length - 1];
    engine.remove(victim);
    engine.step(WORLD.step); // flushes dead bodies out of the list
    check('tools-erase', engine.count === before + 4, `count ${engine.count}`);
    particles.pourSand(640, 100, 5);
    particles.sprayWater(640, 100, 5);
    check('tools-particles', particles.count >= 9, `${particles.count} particles`);
  } catch (err) {
    check('tools-spawn', false, String(err));
  }
  // Fan: a ball downwind of a real fan must pick up speed to the right.
  try {
    const e3 = new Engine();
    const fan = makeFan(300, 400, 1);
    e3.add(fan);
    e3.addWindZone(fanZone(fan));
    const ball = makeBall(500, 400, null, 22);
    e3.add(ball);
    for (let i = 0; i < 30; i++) e3.step(WORLD.step);
    check('fan-wind', ball.vx > 20, `ball vx 0 -> ${ball.vx.toFixed(1)}`);
    // Flipping the fan reverses the wind.
    e3.flipWindZone(fan.id);
    const w = e3.windAt(500, 400);
    check('fan-flip', w.x < 0, `wind x ${w.x.toFixed(1)}`);
  } catch (err) {
    check('fan-wind', false, String(err));
  }
  // Sound: every method must be safe with no audio context yet.
  try {
    sound.boom(); sound.thud(0.8); sound.splash(); sound.pop();
    sound.click(); sound.win(); sound.lose();
    sound.rumble(); sound.clank(0.9); sound.clank(0.3);
    check('sound-safe', true);
  } catch (err) {
    check('sound-safe', false, String(err));
  }
  // Wrecking ball: the rig builds, the ball swings on its chain through a
  // wide arc, and nothing goes NaN.
  try {
    const e4 = new Engine();
    const [, wreckBall] = buildWreckingBall(e4, 520, 180, 190, 370);
    wreckBall.x = 211;
    wreckBall.y = 458;
    let minX = Infinity;
    let maxX = -Infinity;
    let sane = true;
    for (let i = 0; i < 240; i++) {
      e4.step(WORLD.step);
      minX = Math.min(minX, wreckBall.x);
      maxX = Math.max(maxX, wreckBall.x);
      if (!Number.isFinite(wreckBall.x + wreckBall.y)) sane = false;
    }
    check('wreck-swing', sane && maxX - minX > 220, `swing span ${Math.round(maxX - minX)} px`);
  } catch (err) {
    check('wreck-swing', false, String(err));
  }
  // Score: a displaced body pays points.
  try {
    score.reset();
    score.snapshot(engine.bodies);
    const b = engine.bodies.find((x) => x.kind === 'box');
    if (b) b.x += 200;
    score.scan(engine.bodies, nowSec());
    check('score-displacement', score.points > 0, `${score.points} points`);
  } catch (err) {
    check('score-displacement', false, String(err));
  }
  // Session best: scoring must have raised it, and reset() must not clear it.
  try {
    const bestBefore = score.sessionBest;
    score.reset();
    check('score-session-best', score.sessionBest === bestBefore && bestBefore > 0,
      `best ${bestBefore} survives reset`);
  } catch (err) {
    check('score-session-best', false, String(err));
  }
  // Slow motion toggles.
  try {
    const was = slowmo;
    toggleSlowmo();
    check('slowmo-toggle', slowmo !== was);
    toggleSlowmo();
  } catch (err) {
    check('slowmo-toggle', false, String(err));
  }
  // Challenges: each scripted scene must end in a win; the plain scenes
  // must run cleanly. Fresh worlds each time, through the same public entry.
  for (const name of [
    'challenge-demolition', 'challenge-targets', 'challenge-bridge', 'challenge-fill',
    'challenge-siege', 'challenge-rescue', 'challenge-basket',
  ]) {
    try {
      const e2 = new Engine();
      const p2 = new ParticleSystem(e2);
      const s2 = new Score();
      const c2 = new ChallengeManager(e2, p2, s2, {});
      runDemoScene(name, e2, p2, { score: s2, challenges: c2 });
      const st = c2.state;
      check(name, st && st.status === 'won', st ? `${st.status} ${'★'.repeat(st.stars || 0)} score ${s2.points}` : 'no state');
    } catch (err) {
      check(name, false, String(err));
    }
  }
  for (const name of ['tower', 'collapse', 'flight', 'sand', 'castle', 'pyramid', 'siege', 'wreck']) {
    try {
      const e2 = new Engine();
      const p2 = new ParticleSystem(e2);
      runDemoScene(name, e2, p2, {});
      check(`scene-${name}`, e2.count > 0, `${e2.count} bodies`);
    } catch (err) {
      check(name, false, String(err));
    }
  }
  // Tower Rescue must come home with all three stars (v4): the centre
  // blasts in the replay drop the golden ball to gap 0. The generic loop
  // above only insists on a win; this one pins the star count.
  try {
    const e5 = new Engine();
    const p5 = new ParticleSystem(e5);
    const s5 = new Score();
    const c5 = new ChallengeManager(e5, p5, s5, {});
    runDemoScene('challenge-rescue', e5, p5, { score: s5, challenges: c5 });
    const st5 = c5.state;
    check('challenge-rescue-3star', st5 && st5.status === 'won' && st5.stars === 3,
      st5 ? `${st5.status} ${'★'.repeat(st5.stars || 0)}` : 'no state');
  } catch (err) {
    check('challenge-rescue-3star', false, String(err));
  }
  // Backdrop themes (v4): every theme must paint a frame without throwing.
  try {
    const cv = document.createElement('canvas');
    cv.width = WORLD.width;
    cv.height = WORLD.height;
    const r2 = new Renderer(cv);
    const e6 = new Engine();
    const p6 = new ParticleSystem(e6);
    for (const t of ['default', 'demolition', 'targets', 'bridge', 'siege', 'rescue', 'basket']) {
      r2.setTheme(t);
      r2.draw(e6, p6);
    }
    check('renderer-themes', r2.themeName === 'basket', 'all 7 themes painted');
  } catch (err) {
    check('renderer-themes', false, String(err));
  }
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const el = document.getElementById('selftest-result');
  if (el) el.textContent = JSON.stringify({ passed, total: results.length, results });
  document.title = failed.length === 0
    ? `SELFTEST PASS ${passed}/${results.length}`
    : `SELFTEST FAIL ${passed}/${results.length}: ${failed.map((f) => f.name).join(',')}`;
}

if (selfTest) {
  runSelfTest();
  document.getElementById('toolbar-root').style.display = 'none';
  document.getElementById('hint-line').style.display = 'none';
  document.getElementById('game-title').style.display = 'none';
} else if (sceneName && DEMO_SCENES[sceneName]) {
  // Screenshot mode: one deterministic frame, then stop completely.
  document.getElementById('toolbar-root').style.display = 'none';
  document.getElementById('hint-line').style.display = 'none';
  document.getElementById('game-title').style.display = 'none';
  renderer.setTheme(SCENE_THEMES[sceneName] || 'default');
  runDemoScene(sceneName, engine, particles, { score, challenges });
  // A payout caught mid-flight (v6): float the scene's banked points off
  // its fastest body, so the dossier frame shows the gold text too. The
  // amount is the scene's real score — the label is presentation, the
  // number is not invented.
  if (score.points > 0) {
    let best = null;
    let bestSpeed = -1;
    for (const b of engine.bodies) {
      if (b.dead || b.isStatic) continue;
      const s = Math.hypot(b.vx, b.vy);
      if (s > bestSpeed) { bestSpeed = s; best = b; }
    }
    if (best) renderer.floatText(best.x, best.y - 26, `+${score.points}`);
  }
  renderer.draw(engine, particles);
  updateHud();
  const st = challenges.state;
  document.title = st
    ? `Boom Blocks — ${sceneName} — ${st.status.toUpperCase()} ${'★'.repeat(st.stars || 0)} score ${score.points}`
    : `Boom Blocks — ${sceneName}`;
} else {
  // Interactive mode: a warm-up scene so the sandbox is never empty, and
  // the title screen in front of it (v6) — the world is already live
  // behind the card, settling into place while the player reads.
  buildWarmup();
  document.title = 'Boom Blocks — physics sandbox';
  showTitle();

  // First-run how-to card: three lines and a button; it appears once the
  // title screen's Start is pressed, and any first click on the canvas
  // dismisses it too, so it can never trap a player.
  const howto = document.getElementById('howto');
  if (howto) {
    const dismiss = () => howto.classList.add('hidden');
    document.getElementById('howto-start')?.addEventListener('click', dismiss);
    canvas.addEventListener('pointerdown', dismiss, { once: true });
  }

  let last = performance.now();
  let accumulator = 0;
  let frames = 0;
  // Automatic slow motion: when a big collapse happens (ten or more bodies
  // moving fast at once), time dilates to 0.45× for a moment so the player
  // can actually see the structure come apart, then eases back. A cooldown
  // keeps it from strobing during long chain reactions.
  let autoSlowUntil = 0;
  let autoSlowReadyAt = 0;
  function loop(now) {
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Hit-stop (v6): inside the freeze the world does not step, but the
    // frame still draws — the flash, squash and shake are the picture.
    if (now < hitStopUntil) {
      renderer.draw(engine, particles);
      requestAnimationFrame(loop);
      return;
    }
    if (now >= autoSlowReadyAt) {
      let fast = 0;
      for (const b of engine.bodies) {
        if (!b.dead && !b.isStatic && Math.hypot(b.vx, b.vy) > 300) fast++;
      }
      if (fast >= 10) {
        autoSlowUntil = now + 850;
        autoSlowReadyAt = now + 2400;
      }
    }
    const timeScale = slowmo ? PHYSICS.slowmoScale : (now < autoSlowUntil ? 0.45 : 1);
    accumulator += elapsed * timeScale;
    const nowSec = now / 1000;
    while (accumulator >= WORLD.step) {
      engine.step(WORLD.step);
      particles.update(WORLD.step);
      input.tick();
      challenges.update(WORLD.step, nowSec);
      accumulator -= WORLD.step;
    }
    if (frames % 10 === 0) score.scan(engine.bodies, nowSec);
    score.tick(nowSec);
    floatScoreGains();
    renderer.draw(engine, particles);
    frames++;
    if (frames % 15 === 0) {
      toolbar.setStatus(`${engine.count} bodies · ${particles.count} particles`);
      updateHud();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
