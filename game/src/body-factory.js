// Boom Blocks — factories for every spawnable body.
// Each tool in the toolbar maps to one factory here, and the scene builders
// use the same factories, so a tower block and a player-dropped box are the
// same kind of object with the same behaviour. The challenge pieces live
// here too: fans, targets, test weights and the static cliffs and bin walls.
// v4: factories unchanged — the visual pass lives in the renderer, so a
// body built by v4 is a body built by v3, field for field.
// v6: still unchanged, for the same reason — the feel pass reads body
// fields, it never writes new ones the physics could trip over.

import { makeBody } from './physics-engine.js';
import { PALETTE, PHYSICS, WORLD } from './config.js';

function colour(rng, list) {
  if (rng && rng.pick) return rng.pick(list);
  return list[Math.floor(Math.random() * list.length)];
}

/** A chunky coloured box. Size jitter keeps stacks looking hand-built. */
export function makeBox(x, y, rng, size = 46, exact = false) {
  const s = exact ? size : size * (rng ? rng.range(0.85, 1.15) : 1);
  return makeBody({
    shape: 'box', x, y, w: s, h: s,
    color: colour(rng, PALETTE.box),
    kind: 'box',
    restitution: 0.12,
  });
}

/** A bouncy ball. */
export function makeBall(x, y, rng, radius = 22) {
  const r = radius * (rng ? rng.range(0.85, 1.2) : 1);
  return makeBody({
    shape: 'circle', x, y, r,
    color: colour(rng, PALETTE.ball),
    kind: 'ball',
    restitution: 0.55,
    friction: 0.35,
  });
}

/** A long thin plank — the bridge and house-roof piece. */
export function makePlank(x, y, angle = 0, rng) {
  return makeBody({
    shape: 'box', x, y, w: 120, h: 14, angle,
    color: PALETTE.plank,
    kind: 'plank',
    restitution: 0.08,
    friction: 0.8,
  });
}

/** A wheel with a bright hub, made to roll. */
export function makeWheel(x, y, rng, radius = 26) {
  return makeBody({
    shape: 'circle', x, y, r: radius,
    color: PALETTE.wheel,
    kind: 'wheel',
    restitution: 0.3,
    friction: 0.9,
  });
}

/** A dark bomb with a sparking fuse. Explodes on click or on blast. */
export function makeBomb(x, y, rng) {
  return makeBody({
    shape: 'circle', x, y, r: 20,
    color: PALETTE.bomb,
    kind: 'bomb',
    restitution: 0.25,
    friction: 0.6,
  });
}

/** A fan: a static blower. Its wind zone lives in the engine, keyed by id. */
export function makeFan(x, y, dir = 1) {
  // Keep the housing out of the dirt: a fan buried in the ground blows at
  // nothing and cannot be clicked to flip.
  const cy = Math.max(30, Math.min(y, WORLD.groundTop - 30));
  const fan = makeBody({
    shape: 'box', x, y: cy, w: 54, h: 54,
    color: PALETTE.fan,
    kind: 'fan',
    isStatic: true,
  });
  fan.dir = dir;
  return fan;
}

/** The wind zone a fan owns: call engine.addWindZone with this. */
export function fanZone(fan) {
  return {
    x: fan.x, y: fan.y, dir: fan.dir,
    strength: PHYSICS.fanStrength, radius: PHYSICS.fanRadius,
    fanId: fan.id,
  };
}

/** A golden target: the crown of the siege castle and the rescue tower,
 * and the five standing targets of Bullseye.
 * A circle, not a box: a ball balanced on a tower rolls off at the
 * slightest touch, where a box would sit there and take the hit. It is
 * light on purpose (density 0.35): a dropped ball must send it flying,
 * not just nudge it a few pixels. */
export function makeTarget(x, y, rng) {
  return makeBody({
    shape: 'circle', x, y, r: 22,
    color: PALETTE.target,
    kind: 'target',
    density: 0.35,
    restitution: 0.3,
    friction: 0.25,
  });
}

/** The anchor block a wrecking ball hangs from: small, static, steel. */
export function makeAnchor(x, y) {
  return makeBody({
    shape: 'box', x, y, w: 22, h: 22,
    color: '#495057',
    kind: 'anchor',
    isStatic: true,
  });
}

/** The wrecking ball itself: a heavy steel sphere (density 2.6) that
 * swings on a chain from an anchor. Heavy enough to knock a tower's
 * corner off, round enough to roll away afterwards. */
export function makeWreckBall(x, y) {
  return makeBody({
    shape: 'circle', x, y, r: 24,
    color: '#343a40',
    kind: 'wreck',
    density: 2.6,
    restitution: 0.25,
    friction: 0.5,
  });
}

/** A heavy steel ball: the load in the bridge test. */
export function makeWeight(x, y, radius = 22, density = 3) {
  return makeBody({
    shape: 'circle', x, y, r: radius,
    color: PALETTE.weight,
    kind: 'weight',
    density,
    restitution: 0.1,
    friction: 0.9,
  });
}

/** A static ramp: a long plank pinned in place, for the flight scene. */
export function makeRamp(x, y, angle) {
  return makeBody({
    shape: 'box', x, y, w: 320, h: 18, angle,
    color: PALETTE.plankEdge,
    kind: 'ramp',
    isStatic: true,
  });
}

/** A static block: a heavy anchor that never moves (house walls use it). */
export function makeStaticBox(x, y, w, h, color) {
  return makeBody({
    shape: 'box', x, y, w, h,
    color: color ?? '#9775fa',
    kind: 'static-box',
    isStatic: true,
  });
}

/** A static cliff: one side of the bridge-test gap. */
export function makeCliff(x, y, w, h) {
  return makeBody({
    shape: 'box', x, y, w, h,
    color: PALETTE.cliff,
    kind: 'cliff',
    isStatic: true,
  });
}

/** A static bin wall: part of the fill-the-bin container. */
export function makeBinWall(x, y, w, h) {
  return makeBody({
    shape: 'box', x, y, w, h,
    color: PALETTE.bin,
    kind: 'bin',
    isStatic: true,
  });
}
