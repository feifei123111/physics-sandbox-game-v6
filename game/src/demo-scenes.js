// Boom Blocks — deterministic demo scenes for screenshots.
// Each scene builds a fixed world from a fixed seed, steps it a fixed number
// of frames, and stops: the same scene always renders the same frame, so a
// screenshot taken today matches one taken tomorrow. `?scene=<name>` picks
// one; without it the game runs interactively.
// The four challenge scenes replay a scripted solution through the same
// ChallengeManager the player uses, so a screenshot of a challenge win is
// proof the challenge can really be won — and the ?selftest=1 harness reads
// the same results.
// v6: the screenshot set is re-shot around impact frames, not settled
// ones. A new scene, castle-blast, exists only to be photographed: two
// bombs, timed so the frozen frame lands seven frames after the second
// blast — flash still hot, shockwave rings mid-expansion, blocks in the
// air, hit-flashed and squash-stamped by the impacts of the last frames.
// The sand scene rains a little harder for a fuller panorama. Nothing a
// player can play changed: scenes are staging, not rules.

import { WORLD, PHYSICS } from './config.js';
import { Rng } from './random.js';
import { makeBall, makeBomb, makePlank } from './body-factory.js';
import {
  buildTower, buildCar, buildHouse, buildBridge, buildRamp, rainBalls, placeBomb,
  buildCastle, buildPyramid, buildWreckingBall,
} from './scene-builder.js';

const GROUND = WORLD.groundTop;

export const DEMO_SCENES = {
  /** A tall tower, a car parked beside it, colourful balls raining down. */
  tower: {
    seed: 7,
    frames: 45,
    caption: 'A ten-layer tower, a parked car, and balls raining from above',
    setup(engine, particles, rng) {
      buildTower(engine, rng, 680, 10);
      buildCar(engine, rng, 300, GROUND - 60);
      rainBalls(engine, rng, 6, 680);
    },
  },

  /** A bomb at the tower's foot goes off; the tower comes down mid-frame. */
  collapse: {
    seed: 11,
    frames: 42,
    caption: 'The tower mid-collapse after a bomb at its foot',
    setup(engine, particles, rng) {
      buildTower(engine, rng, 640, 10);
      placeBomb(engine, 640, GROUND - 28);
    },
    tick(frame, engine) {
      if (frame === 5) engine.explode(640, GROUND - 30);
    },
  },

  /** A car on a ramp, a bomb behind it: the car is caught mid-flight. */
  flight: {
    seed: 13,
    frames: 42,
    caption: 'A car launched off a ramp by a blast, caught mid-air',
    setup(engine, particles, rng) {
      buildRamp(engine, rng, 520);
      buildCar(engine, rng, 480, 636);
      placeBomb(engine, 396, 688);
    },
    tick(frame, engine) {
      // 32 frames after the blast the car is just past the top of its arc.
      if (frame === 10) engine.explode(396, 688, 200, 780);
    },
  },

  /** A house and a bridge under a steady rain of sand and water.
   * v6 pours a little harder (6 sand, 5 water a frame) so the frozen
   * panorama is a genuine melee of piled sand and splashing water; the
   * 1500-particle cap still bounds the total. */
  sand: {
    seed: 17,
    frames: 150,
    caption: 'Sand and water raining over a house and a bridge',
    setup(engine, particles, rng) {
      buildHouse(engine, rng, 450);
      buildBridge(engine, rng, 880, 5);
    },
    tick(frame, engine, particles) {
      particles.rainSand(430, 220, 6);
      particles.rainWater(770, 180, 5);
    },
  },

  /** The castle, photographed at the worst moment of its life (v6).
   * Two bombs: one under the curtain wall at frame 24, one under the
   * left tower at frame 31, and the scene stops at frame 38 — seven
   * frames after the second blast, while its flash and shockwave rings
   * are still expanding, the wall bars are airborne, and the left tower
   * is coming down on top of the first blast's debris. The golden flag
   * ball rides the right tower, close enough to the first blast to be
   * kicked off its perch. This scene is the entry's cover. */
  'castle-blast': {
    seed: 67,
    frames: 38,
    caption: 'Two bombs tear the castle apart: flash, shockwave rings and blocks in the air',
    setup(engine, particles, rng) {
      buildCastle(engine, rng, 640, { siege: true });
      placeBomb(engine, 640, GROUND - 28);
      placeBomb(engine, 450, GROUND - 28);
    },
    tick(frame, engine) {
      if (frame === 24) engine.explode(640, GROUND - 30);
      if (frame === 31) engine.explode(450, GROUND - 30);
    },
  },

  /** Demolition, solved: two bombs bring the whole tower down. */
  'challenge-demolition': {
    seed: 21,
    frames: 170,
    caption: 'Demolition challenge: two bombs topple the tower for three stars',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(21));
      ctx.challenges.start('demolition');
    },
    tick(frame, engine, particles, rng, ctx) {
      if (frame === 5) {
        const bomb = makeBomb(640, GROUND - 28);
        engine.add(bomb);
        ctx.challenges.onSpawn('bomb', bomb);
        engine.explode(640, GROUND - 30);
        engine.remove(bomb);
      }
      if (frame === 30) {
        // Only spend the second bomb if the first did not do enough: a
        // one-bomb finish earns the third star, and the replay proves it.
        const progress = ctx.challenges.evaluate()?.progress ?? 0;
        if (progress < 0.5) {
          const bomb = makeBomb(640, 420);
          engine.add(bomb);
          ctx.challenges.onSpawn('bomb', bomb);
          engine.explode(640, 420);
          engine.remove(bomb);
        }
      }
    },
  },

  /** Bullseye, solved: one ball rolled at each of the five targets.
   * The balls start on the ground 350 px left of their target and roll
   * straight into it — no arc to judge, so the replay always connects. */
  'challenge-targets': {
    seed: 23,
    frames: 300,
    caption: 'Bullseye challenge: five balls rolled in, five targets sent flying',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(23));
      ctx.challenges.start('targets');
    },
    tick(frame, engine, particles, rng, ctx) {
      const spots = [700, 820, 940, 1060, 1150];
      const i = [5, 35, 65, 95, 125].indexOf(frame);
      if (i >= 0) {
        const ball = makeBall(spots[i] - 350, GROUND - 22, rng, 20);
        ball.vx = 520;
        engine.add(ball);
        ctx.challenges.onSpawn('ball', ball);
      }
    },
  },

  /** Bridge Test, solved: four planks on the cliffs and the centre pier
   * hold the three weights. The planks sit end to end with small overlaps
   * (100 px apart), so each one rests on stone or on its nailed neighbour. */
  'challenge-bridge': {
    seed: 29,
    frames: 320,
    caption: 'Bridge Test challenge: four planks span the gap and hold the load',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(29));
      ctx.challenges.start('bridge');
    },
    tick(frame, engine, particles, rng, ctx) {
      const xs = [470, 570, 670, 770];
      const i = [5, 10, 15, 20].indexOf(frame);
      if (i >= 0) {
        const plank = makePlank(xs[i], 549, 0, rng);
        engine.add(plank);
        ctx.challenges.onSpawn('plank', plank);
      }
      if (frame === 60) ctx.challenges.testBridge();
    },
  },

  /** Fill the Bin, solved: a steady rain of sand fills the container. */
  'challenge-fill': {
    seed: 31,
    frames: 200,
    caption: 'Fill the Bin challenge: sand rains in until the bin is full',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(31));
      ctx.challenges.start('fill');
    },
    tick(frame, engine, particles) {
      particles.rainSand(640, 130, 6);
    },
  },

  /** Castle Siege, solved: one ball flung in a high arc clips the golden
   * ball off the right-hand tower; it tumbles down the tower's outer face
   * and comes to rest at its foot. The arc was tuned against the real
   * castle geometry (tower top at GROUND-246, flag centre at GROUND-268). */
  'challenge-siege': {
    seed: 37,
    frames: 280,
    caption: 'Castle Siege challenge: one arcing shot knocks the golden ball off the castle',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(37));
      ctx.challenges.start('siege');
    },
    tick(frame, engine, particles, rng, ctx) {
      if (frame === 8) {
        // A heavy ball (r 26): a r-20 shot only nudges the flag along the
        // crenellations, the r-26 shot carries it clean off the tower.
        const ball = makeBall(380, 240, rng, 26);
        ball.vx = 480;
        ball.vy = -180;
        engine.add(ball);
        ctx.challenges.onSpawn('ball', ball);
      }
    },
  },

  /** Tower Rescue, solved: bombs under the tower's heart, not at its outer
   * feet. Blasting the feet (600/680) tips the wreckage into a heap and the
   * golden ball comes to rest 80+ px up — a two-star finish. Blasting closer
   * to the centre (618/662) drops the tower straight down and flattens the
   * pile, so the ball rides the wreckage all the way to the ground: gap 0,
   * three stars. Both placements were verified against the real manager
   * with a headless probe (v4); the centre line also holds for blasts at
   * frames 40 and 90, so the trick is the placement, not the timing. */
  'challenge-rescue': {
    seed: 41,
    frames: 320,
    caption: 'Tower Rescue challenge: two bombs under the tower\'s heart drop the golden ball to the ground',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(41));
      ctx.challenges.start('rescue');
    },
    tick(frame, engine, particles, rng, ctx) {
      const blasts = { 10: 618, 60: 662 };
      if (blasts[frame] !== undefined) {
        const bomb = makeBomb(blasts[frame], GROUND - 28);
        engine.add(bomb);
        ctx.challenges.onSpawn('bomb', bomb);
        engine.explode(blasts[frame], GROUND - 30);
        engine.remove(bomb);
      }
    },
  },

  /** Basket Toss, solved: three balls dropped over the bin mouth settle
   * inside. They fall from just above the rim so the bounce stays in. */
  'challenge-basket': {
    seed: 43,
    frames: 260,
    caption: 'Basket Toss challenge: three balls dropped in, three balls stay in',
    setup(engine, particles, rng, ctx) {
      ctx.challenges.setRng(new Rng(43));
      ctx.challenges.start('basket');
    },
    tick(frame, engine, particles, rng, ctx) {
      const drops = { 5: 850, 55: 885, 105: 915 };
      if (drops[frame] !== undefined) {
        const ball = makeBall(drops[frame], 430, rng, 20);
        engine.add(ball);
        ctx.challenges.onSpawn('ball', ball);
      }
    },
  },

  /** The castle preset, mid-siege: a bomb at the wall brings it down. */
  castle: {
    seed: 47,
    frames: 55,
    caption: 'The castle preset with a bomb going off at its wall',
    setup(engine, particles, rng) {
      buildCastle(engine, rng, 640);
      placeBomb(engine, 640, GROUND - 28);
    },
    tick(frame, engine) {
      if (frame === 8) engine.explode(640, GROUND - 30);
    },
  },

  /** The pyramid preset, balls raining onto its slopes. */
  pyramid: {
    seed: 53,
    frames: 60,
    caption: 'The pyramid preset under a rain of balls',
    setup(engine, particles, rng) {
      buildPyramid(engine, rng, 640);
      rainBalls(engine, rng, 5, 640);
    },
  },

  /** The wrecking ball, mid-swing: hung left of a tower, pulled back and
   * released, caught as it ploughs into the tower's side. The geometry is
   * worked out, not guessed: chain 416 from an anchor at (520, 180), the
   * ball released on the chain's circle at (211, 458), so its arc crosses
   * the tower's left face (x ≈ 757) at y ≈ 520 — mid-tower, not a graze
   * over the top. v6 photographs this scene for the dossier: the frozen
   * frame is the impact frame, tower blocks flashing and squashing
   * where the ball connects. */
  wreck: {
    seed: 61,
    frames: 112,
    caption: 'The wrecking ball swings into a tower',
    setup(engine, particles, rng) {
      buildTower(engine, rng, 830, 8);
      const [, ball] = buildWreckingBall(engine, 520, 180, 190, 370);
      ball.x = 211;
      ball.y = 458;
      ball.vx = 0;
      ball.vy = 0;
    },
  },

  /** The siege preset: the castle with its golden flag ball, and the
   * arcing shot that knocks it off, frozen mid-flight. */
  siege: {
    seed: 59,
    frames: 95,
    caption: 'The siege preset: an arcing shot knocks the golden ball off the castle',
    setup(engine, particles, rng) {
      buildCastle(engine, rng, 640, { siege: true });
    },
    tick(frame, engine, particles, rng) {
      if (frame === 8) {
        const ball = makeBall(380, 240, rng, 26);
        ball.vx = 480;
        ball.vy = -180;
        engine.add(ball);
      }
    },
  },
};

/**
 * Build the named scene, step it, and leave the world ready to render once.
 * `ctx` carries the live Score and ChallengeManager when the caller has
 * them (the challenge scenes need both); it may be omitted for the plain
 * four. Returns the scene, or null for an unknown name.
 */
export function runDemoScene(name, engine, particles, ctx = {}) {
  const scene = DEMO_SCENES[name];
  if (!scene) return null;
  const rng = new Rng(scene.seed);
  scene.setup(engine, particles, rng, ctx);
  for (let frame = 0; frame < scene.frames; frame++) {
    if (scene.tick) scene.tick(frame, engine, particles, rng, ctx);
    engine.step(WORLD.step);
    particles.update(WORLD.step);
    if (ctx.challenges) ctx.challenges.update(WORLD.step, frame * WORLD.step);
    if (ctx.score && frame % 10 === 0) ctx.score.scan(engine.bodies, frame * WORLD.step);
  }
  if (ctx.score) ctx.score.scan(engine.bodies, scene.frames * WORLD.step);
  return scene;
}

/** The scene names, in screenshot order. */
export const SCENE_NAMES = Object.keys(DEMO_SCENES);

/** Backdrop theme per scene (v4): the renderer paints layered ridges and a
 * little scene-specific dressing — a crane for Demolition, bunting for the
 * fairground challenges, a river under the bridge, dusk for the siege.
 * v6 adds the castle-blast cover scene, which wears the siege dusk. */
export const SCENE_THEMES = {
  'challenge-demolition': 'demolition',
  'challenge-targets': 'targets',
  'challenge-bridge': 'bridge',
  'challenge-fill': 'default',
  'challenge-siege': 'siege',
  'challenge-rescue': 'rescue',
  'challenge-basket': 'basket',
  'castle-blast': 'siege',
  castle: 'siege',
  siege: 'siege',
};
