// Boom Blocks — one-click preset builders.
// Each builder drops a ready-made structure into the world: a tower to knock
// over, a car to launch, a house to bury in sand, a bridge to collapse, a
// ramp to fly off. The toolbar's preset buttons call these. The challenge
// builders live here too: the target range, the bridge-test gap and the
// fill-the-bin container, plus the nail that joins touching planks.
// v4: builders unchanged — the rescue fix was blast placement in the
// replay, and the backdrop pass is the renderer's, so no scene moved.
// v6: builders unchanged again — the castle the new screenshot blows up
// is this exact castle, measured with this exact geometry.

import { WORLD } from './config.js';
import {
  makeBox, makeBall, makePlank, makeWheel, makeBomb, makeRamp,
  makeTarget, makeCliff, makeBinWall, makeAnchor, makeWreckBall,
} from './body-factory.js';
import { makeBody } from './physics-engine.js';

const GROUND = WORLD.groundTop;

/** A tall tower of about ten staggered layers, centred on cx. */
export function buildTower(engine, rng, cx = WORLD.width / 2, layers = 10) {
  const size = 46;
  const barH = size * 0.55;
  // A running cursor: every layer rests exactly on the one below, no gaps.
  let top = GROUND;
  const built = [];
  for (let layer = 0; layer < layers; layer++) {
    if (layer % 2 === 0) {
      // A row of three blocks, each slightly offset for a hand-built look.
      // Exact-sized and spaced so neighbours never spawn overlapped.
      const y = top - size / 2;
      for (let i = -1; i <= 1; i++) {
        const b = makeBox(cx + i * (size + 4) + rng.jitter(1), y, rng, size, true);
        engine.add(b);
        built.push(b);
      }
      top -= size;
    } else {
      // A single long block laid across the row below.
      const y = top - barH / 2;
      const b = makeBody({
        shape: 'box', x: cx + rng.jitter(3), y, w: size * 3 + 6, h: barH,
        color: rng.pick(['#ffa94d', '#4dabf7', '#9775fa']), kind: 'box', restitution: 0.12,
      });
      engine.add(b);
      built.push(b);
      top -= barH;
    }
  }
  // A bright ball crowns the tower, resting on the top layer.
  const crown = makeBall(cx, top - 20, rng, 20);
  engine.add(crown);
  built.push(crown);
  return built;
}

/** A little car: a body box on two wheels, joined by stiff rod constraints. */
export function buildCar(engine, rng, cx = WORLD.width / 2, cy = GROUND - 60) {
  // Geometry, worked out so nothing overlaps at spawn: the wheels sit at cy,
  // the body rests 1 px above the wheel tops, the cabin 1 px above the body.
  const bodyY = cy - 42;
  const cabinY = cy - 75;
  const body = makeBody({
    shape: 'box', x: cx, y: bodyY, w: 110, h: 34,
    color: '#e64980', kind: 'car-body', restitution: 0.15,
  });
  const cabin = makeBody({
    shape: 'box', x: cx - 6, y: cabinY, w: 58, h: 30,
    color: '#4dabf7', kind: 'car-body', restitution: 0.15,
  });
  const wheelL = makeWheel(cx - 36, cy, rng, 24);
  const wheelR = makeWheel(cx + 36, cy, rng, 24);
  engine.add(body);
  engine.add(cabin);
  engine.add(wheelL);
  engine.add(wheelR);
  // Axles: from the body's bottom edge down to each wheel centre.
  engine.addConstraint(body, wheelL, -36, 17, 0, 0);
  engine.addConstraint(body, wheelR, 36, 17, 0, 0);
  // Cabin: from the body's top edge up to the cabin's bottom edge.
  engine.addConstraint(body, cabin, -6, -17, 0, 15);
  return [body, cabin, wheelL, wheelR];
}

/** A small house: two walls, a floor plank and a triangular roof of planks. */
export function buildHouse(engine, rng, cx = WORLD.width / 2) {
  const built = [];
  const wallH = 110;
  const half = 95;
  for (const side of [-1, 1]) {
    const wall = makeBody({
      shape: 'box', x: cx + side * half, y: GROUND - wallH / 2, w: 26, h: wallH,
      color: '#ffa94d', kind: 'house', restitution: 0.1,
    });
    engine.add(wall);
    built.push(wall);
  }
  const floor = makeBody({
    shape: 'box', x: cx, y: GROUND - 12, w: half * 2 + 30, h: 24,
    color: '#c98f4e', kind: 'house', restitution: 0.1,
  });
  engine.add(floor);
  built.push(floor);
  // Roof: two planks leaning together like a tent, peak in the middle.
  // (The sign matters: side * +0.62 tips the outer end down onto the wall
  // and the inner end up to the peak; the opposite sign builds a valley
  // that falls in on itself.) The high ends meet at the peak and are pinned
  // there by a rod constraint, like a real roof truss: without it the two
  // planks slide apart down the walls and the peak opens up.
  const roofs = [];
  for (const side of [-1, 1]) {
    const roof = makePlank(cx + side * 50, GROUND - wallH - 35, side * 0.62, rng);
    engine.add(roof);
    built.push(roof);
    roofs.push(roof);
  }
  // Left plank's high end is at its local +x, the right's at its local -x.
  engine.addConstraint(roofs[0], roofs[1], 58, 0, -58, 0);
  return built;
}

/** A chain of planks spanning a gap — a bridge that sags and snaps. */
export function buildBridge(engine, rng, cx = WORLD.width / 2, planks = 7) {
  const built = [];
  const span = 130;
  const startX = cx - ((planks - 1) * span) / 2;
  let prev = null;
  for (let i = 0; i < planks; i++) {
    const p = makePlank(startX + i * span, GROUND - 190, 0, rng);
    engine.add(p);
    built.push(p);
    if (prev) engine.addConstraint(prev, p, 58, 0, -58, 0);
    prev = p;
  }
  // Posts at each end hold the bridge up. They are static: a tall thin post
  // standing free topples at the first nudge, and the bridge needs its ends
  // pinned.
  for (const end of [0, planks - 1]) {
    const post = makeBody({
      shape: 'box', x: startX + end * span, y: GROUND - 95, w: 36, h: 190,
      color: '#8a5a3b', kind: 'bridge-post', restitution: 0.1, isStatic: true,
    });
    engine.add(post);
    built.push(post);
  }
  return built;
}

/** A static ramp for launching cars, plus a bomb waiting at its foot. */
export function buildRamp(engine, rng, cx = WORLD.width / 2) {
  const ramp = makeRamp(cx, GROUND - 70, -0.32);
  engine.add(ramp);
  return [ramp];
}

/** A ready-made bomb, placed where a demo scene wants the blast to start. */
export function placeBomb(engine, x, y) {
  const bomb = makeBomb(x, y, null);
  engine.add(bomb);
  return bomb;
}

/** Scatter a few balls above the scene for instant chaos. */
export function rainBalls(engine, rng, count = 6, cx = WORLD.width / 2) {
  const built = [];
  for (let i = 0; i < count; i++) {
    const b = makeBall(cx + rng.range(-160, 160), 60 + rng.range(0, 120), rng, 20);
    engine.add(b);
    built.push(b);
  }
  return built;
}

/** A wrecking-ball rig: a static anchor, a heavy steel ball hanging from
 * it on a chain (a distance constraint), ready to swing. The ball hangs
 * down-right of the anchor at rest; drag it back and let go to swing it
 * into something breakable. Returns [anchor, ball]. */
export function buildWreckingBall(engine, x, y, hangX = 90, hangY = 130) {
  const anchor = makeAnchor(x, y);
  engine.add(anchor);
  const ball = makeWreckBall(x + hangX, y + hangY);
  engine.add(ball);
  engine.addConstraint(anchor, ball, 0, 0, 0, 0);
  return [anchor, ball];
}

// --- v3 preset scenes: castle, pyramid --------------------------------------

/** A castle: two square towers with crenellations, a wall between them and
 * a plank gate. Built from exact-size boxes on a running cursor, like the
 * tower, so nothing spawns overlapped. With `opts.siege`, the right tower's
 * flag ball is the golden target of the Castle Siege challenge (exposed as
 * `built.flagBall`); otherwise both towers carry a coloured pennant ball. */
export function buildCastle(engine, rng, cx = WORLD.width / 2, opts = {}) {
  const built = [];
  const size = 44;
  const towerAt = (tx, levels, withTarget = false) => {
    let top = GROUND;
    for (let layer = 0; layer < levels; layer++) {
      for (const dx of [-size / 2 - 2, size / 2 + 2]) {
        const b = makeBox(tx + dx, top - size / 2, rng, size, true);
        engine.add(b);
        built.push(b);
      }
      top -= size;
    }
    // Crenellations: two small blocks with a gap, and a flag ball on top.
    for (const dx of [-size / 2 - 2, size / 2 + 2]) {
      const b = makeBox(tx + dx, top - 13, rng, 26, true);
      engine.add(b);
      built.push(b);
    }
    if (withTarget) {
      // The golden target (r 22) straddles the two crenellation blocks:
      // its centre sits exactly one radius above their top surface.
      const flag = makeTarget(tx, top - 26 - 22, rng);
      engine.add(flag);
      built.push(flag);
      return flag;
    }
    const flag = makeBall(tx, top - 26 - 14, rng, 13);
    flag.color = rng.weighted(['#e64980', '#ffd43b', '#4dabf7'], [3, 2, 1]);
    engine.add(flag);
    built.push(flag);
    return null;
  };
  towerAt(cx - 190, 5);
  const flagBall = towerAt(cx + 190, 5, !!opts.siege);
  if (flagBall) built.flagBall = flagBall;
  // The curtain wall: three stacked long bars spanning the two towers.
  let top = GROUND;
  for (let i = 0; i < 3; i++) {
    const bar = makeBody({
      shape: 'box', x: cx, y: top - 13, w: 290, h: 26,
      color: rng.pick(['#ffa94d', '#4dabf7', '#9775fa']), kind: 'box', restitution: 0.12,
    });
    engine.add(bar);
    built.push(bar);
    top -= 26;
  }
  return built;
}

/** A pyramid of boxes: rows of 6, 5, 4, 3, 2, 1 with a ball at the apex. */
export function buildPyramid(engine, rng, cx = WORLD.width / 2) {
  const built = [];
  const size = 46;
  let top = GROUND;
  for (let row = 0; row < 6; row++) {
    const count = 6 - row;
    const y = top - size / 2;
    for (let i = 0; i < count; i++) {
      const x = cx + (i - (count - 1) / 2) * (size + 4);
      const b = makeBox(x, y, rng, size, true);
      engine.add(b);
      built.push(b);
    }
    top -= size;
  }
  const apex = makeBall(cx, top - 18, rng, 18);
  engine.add(apex);
  built.push(apex);
  return built;
}

/** The rescue tower: five layers with a golden target ball on top instead
 * of the usual crown. Bring it down gently — that is the whole challenge.
 * Five layers (not eight) is deliberate: blasting the legs of a shorter
 * tower drops the ball onto a low pile of wreckage instead of leaving it
 * stranded on a tall remnant column. v4 probing pinned the rest down: the
 * tower itself needed no change — bombs under its heart (618/662 in the
 * replay) flatten the pile completely and the ball lands at gap 0, where
 * feet blasts (600/680) left it resting 80+ px up. */
export function buildRescueTower(engine, rng, cx = WORLD.width / 2) {
  const size = 46;
  const barH = size * 0.55;
  let top = GROUND;
  const built = [];
  for (let layer = 0; layer < 5; layer++) {
    if (layer % 2 === 0) {
      const y = top - size / 2;
      for (let i = -1; i <= 1; i++) {
        const b = makeBox(cx + i * (size + 4) + rng.jitter(1), y, rng, size, true);
        engine.add(b);
        built.push(b);
      }
      top -= size;
    } else {
      const y = top - barH / 2;
      const b = makeBody({
        shape: 'box', x: cx + rng.jitter(3), y, w: size * 3 + 6, h: barH,
        color: rng.pick(['#ffa94d', '#4dabf7', '#9775fa']), kind: 'box', restitution: 0.12,
      });
      engine.add(b);
      built.push(b);
      top -= barH;
    }
  }
  const ball = makeTarget(cx, top - 22, rng);
  engine.add(ball);
  return { tower: built, ball };
}

// --- Challenge scenes -------------------------------------------------------

/** Five golden targets standing on the ground in a row (Bullseye).
 * They sit on the ground, not on posts: a ball rolled or thrown at one
 * hits it square and sends it flying, where a ball perched on a post
 * just sat there and took the hit. */
export function buildTargetRange(engine, rng) {
  const spots = [700, 820, 940, 1060, 1150];
  const targets = [];
  for (const x of spots) {
    // A touch of jitter keeps the row from looking stamped out by a machine.
    const target = makeTarget(x + rng.jitter(6), GROUND - 22, rng);
    engine.add(target);
    targets.push(target);
  }
  return { targets, posts: [] };
}

/** Two cliffs with a 320 px gap between them, and a centre pier holding the
 * middle up (Bridge Test). A chain of planks with no support in the middle
 * folds like a rope under a load; the pier turns the gap into two short
 * spans, each plank resting on stone or on its nailed neighbour. */
export function buildBridgeGap(engine, rng) {
  // Cliff tops sit 180 px above the ground; planks rest on them.
  const platformTop = GROUND - 180;
  const left = makeCliff(390, platformTop + 90, 180, 180);
  const right = makeCliff(890, platformTop + 90, 180, 180);
  const pier = makeBody({
    shape: 'box', x: 640, y: platformTop + 90, w: 36, h: 180,
    color: '#8a5a3b', kind: 'bridge-pier', restitution: 0.1, isStatic: true,
  });
  engine.add(left);
  engine.add(right);
  engine.add(pier);
  return { left, right, pier, gapX0: 480, gapX1: 800, platformTop, gapCx: 640 };
}

/** A U-shaped bin: floor plus two walls (Fill the Bin). */
export function buildFillBin(engine, rng, cx = WORLD.width / 2) {
  const floor = makeBinWall(cx, GROUND - 12, 300, 24);
  const wallH = 200;
  const left = makeBinWall(cx - 150, GROUND - 24 - wallH / 2, 24, wallH);
  const right = makeBinWall(cx + 150, GROUND - 24 - wallH / 2, 24, wallH);
  engine.add(floor);
  engine.add(left);
  engine.add(right);
  const bin = {
    x0: cx - 138, x1: cx + 138,
    y0: GROUND - 24 - wallH, y1: GROUND - 24,
  };
  return { bin, cx, floor, left, right };
}

/**
 * Nail a freshly placed plank to any plank it touches end to end: rod
 * constraints between the facing ends, so player-built bridges hold together
 * instead of sliding apart. Two rods per joint (top and bottom of the plank
 * ends): one rod alone is a hinge — the chain folds into a V under a load —
 * but two parallel rods keep neighbouring planks at the same angle, so the
 * chain can sag a little as a whole without folding open. Skips pairs that
 * are already nailed.
 */
export function tryNailPlank(engine, plank) {
  for (const other of engine.bodies) {
    if (other === plank || other.dead || other.kind !== 'plank') continue;
    const dx = Math.abs(other.x - plank.x);
    const dy = Math.abs(other.y - plank.y);
    if (dx > 135 || dy > 24) continue;
    const already = engine.constraints.some((c) =>
      (c.a === plank && c.b === other) || (c.a === other && c.b === plank));
    if (already) continue;
    const [left, right] = other.x < plank.x ? [other, plank] : [plank, other];
    engine.addConstraint(left, right, 58, -6, -58, -6);
    engine.addConstraint(left, right, 58, 6, -58, 6);
  }
}
