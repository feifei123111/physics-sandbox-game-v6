// Boom Blocks — challenge mode: seven goal-driven scenarios on top of the
// sandbox. Each challenge builds its own scene, limits what the player can
// spend (bombs, balls, planks), watches the physics for its win condition,
// and pays out a 1–3 star result. The same manager drives the interactive
// game and the deterministic ?scene=challenge-* replays, so a challenge the
// screenshots show is a challenge the player can really finish.
// v4 note: Tower Rescue's three-star line was found by probing this exact
// manager headlessly — bombs under the tower's heart (618/662) drop the
// golden ball to gap 0; the star thresholds themselves are unchanged.
// v6 note: still unchanged, thresholds and all. The title screen reads
// this file's CHALLENGES table to preview the seven levels; that is a
// read, not a rule change.

import { WORLD, CHALLENGE } from './config.js';
import { Rng } from './random.js';
import { makeWeight } from './body-factory.js';
import {
  buildTower, buildTargetRange, buildBridgeGap, buildFillBin, tryNailPlank,
  buildCastle, buildRescueTower,
} from './scene-builder.js';

const GROUND = WORLD.groundTop;

export const CHALLENGES = [
  {
    id: 'demolition', name: 'Demolition', icon: '💣',
    objective: 'Topple 70% of the tower — 3 bombs only',
    hint: 'Place bombs at the tower foot, then click one to set it off',
  },
  {
    id: 'targets', name: 'Bullseye', icon: '🎯',
    objective: 'Knock all 5 targets away — 6 balls',
    hint: 'Roll or throw balls at the targets — a good hit sends them flying',
  },
  {
    id: 'bridge', name: 'Bridge Test', icon: '🌉',
    objective: 'Span the gap with planks, then hold 3 weights',
    hint: 'Place planks end to end across the gap — the centre pier holds the middle',
  },
  {
    id: 'fill', name: 'Fill the Bin', icon: '⏳',
    objective: 'Pour 100 grains of sand or water into the bin',
    hint: 'Hold Sand or Water over the bin until it fills',
  },
  {
    id: 'siege', name: 'Castle Siege', icon: '🏰',
    objective: 'Knock the golden ball off the castle — 4 balls',
    hint: 'Fling a ball in a high arc onto the right-hand tower',
  },
  {
    id: 'rescue', name: 'Tower Rescue', icon: '🛟',
    objective: 'Bring the golden ball down to earth — 3 bombs',
    hint: 'Blast under the tower\'s heart, not its feet — the ball rides the wreckage straight down',
  },
  {
    id: 'basket', name: 'Basket Toss', icon: '🧺',
    objective: 'Land 3 balls inside the bin — 6 balls',
    hint: 'Drag a ball back and fling it in an arc into the bin',
  },
];

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** How far a body has rotated away from an angle, wrapped to [-PI, PI]. */
function angleAway(angle, from) {
  return Math.atan2(Math.sin(angle - from), Math.cos(angle - from));
}

export class ChallengeManager {
  constructor(engine, particles, score, hooks = {}) {
    this.engine = engine;
    this.particles = particles;
    this.score = score;
    this.hooks = hooks;
    this.state = null;
    this._now = 0;
    this._rng = null;
  }

  get active() {
    return this.state !== null;
  }

  get status() {
    return this.state ? this.state.status : 'idle';
  }

  /** Start a challenge: fresh world, its scene, a fresh score baseline. */
  start(id) {
    const def = CHALLENGES.find((c) => c.id === id);
    if (!def) return false;
    this.engine.clear();
    this.particles.list.length = 0;
    this.score.reset();
    const data = { starts: new Map(), elapsed: 0, loseGrace: 0 };
    if (id === 'demolition') {
      const built = buildTower(this.engine, this.rng(), 640, 10);
      data.towerIds = built.map((b) => b.id);
      data.bombsLeft = 3;
    } else if (id === 'targets') {
      const { targets } = buildTargetRange(this.engine, this.rng());
      data.targetIds = targets.map((b) => b.id);
      data.ballsLeft = 6;
      data.ballsUsed = 0;
    } else if (id === 'bridge') {
      const gap = buildBridgeGap(this.engine, this.rng());
      Object.assign(data, gap);
      data.plankIds = new Set();
      data.planksLeft = 8;
      data.planksUsed = 0;
      data.tested = false;
      data.testTimer = 0;
      data.failed = false;
    } else if (id === 'fill') {
      const { bin, cx } = buildFillBin(this.engine, this.rng(), 640);
      data.bin = bin;
      data.binCx = cx;
      data.counted = 0;
    } else if (id === 'siege') {
      const built = buildCastle(this.engine, this.rng(), 640, { siege: true });
      data.flagId = built.flagBall.id;
      data.ballsLeft = 4;
      data.ballsUsed = 0;
    } else if (id === 'rescue') {
      const { tower, ball } = buildRescueTower(this.engine, this.rng(), 640);
      data.towerIds = tower.map((b) => b.id);
      data.ballId = ball.id;
      data.bombsLeft = 3;
      data.bombsUsed = 0;
    } else if (id === 'basket') {
      const { bin, cx } = buildFillBin(this.engine, this.rng(), 880);
      data.bin = bin;
      data.binCx = cx;
      data.ballsLeft = 6;
      data.ballsUsed = 0;
      data.scored = 0;
    }
    for (const b of this.engine.bodies) data.starts.set(b.id, { x: b.x, y: b.y });
    this.state = {
      id, def, status: 'playing', stars: 0,
      timeLeft: CHALLENGE.timeLimit[id] || 0,
      data, detail: '',
    };
    this.score.snapshot(this.engine.bodies);
    return true;
  }

  /** A fresh seeded stream for the challenge builders. */
  rng() {
    if (!this._rng) this._rng = new Rng((Math.random() * 1e9) >>> 0);
    return this._rng;
  }

  /** Hand the manager a seeded stream (the deterministic demo scenes do). */
  setRng(rng) {
    this._rng = rng;
  }

  /** Leave challenge mode; the caller rebuilds whatever comes next. */
  quit() {
    this.state = null;
  }

  /** A body was spawned: charge the challenge's inventory, or refuse it. */
  onSpawn(kind, body) {
    if (!this.state || this.state.status !== 'playing') return true;
    const data = this.state.data;
    if (this.state.id === 'demolition' && kind === 'bomb') {
      if (data.bombsLeft <= 0) return false;
      data.bombsLeft--;
      return true;
    }
    if ((this.state.id === 'targets' || this.state.id === 'siege' || this.state.id === 'basket') && kind === 'ball') {
      if (data.ballsLeft <= 0) return false;
      data.ballsLeft--;
      data.ballsUsed++;
      return true;
    }
    if (this.state.id === 'bridge' && kind === 'plank') {
      if (data.planksLeft <= 0) return false;
      data.planksLeft--;
      data.planksUsed++;
      data.plankIds.add(body.id);
      tryNailPlank(this.engine, body);
      return true;
    }
    if (this.state.id === 'rescue' && kind === 'bomb') {
      if (data.bombsLeft <= 0) return false;
      data.bombsLeft--;
      data.bombsUsed++;
      return true;
    }
    return true;
  }

  /** Drop the three test weights onto the bridge. They fall from just
   * above the deck (y 300/260), not from the top of the screen: the test
   * is about holding a load, not surviving a bombardment. Density 2: heavy
   * enough to matter, light enough that a well-built deck holds them. */
  testBridge() {
    if (!this.state || this.state.id !== 'bridge' || this.state.status !== 'playing') return false;
    const data = this.state.data;
    if (data.tested) return false;
    data.tested = true;
    data.testTimer = 4;
    const cx = (data.gapX0 + data.gapX1) / 2;
    for (const [dx, y] of [[-46, 300], [0, 260], [46, 300]]) {
      this.engine.add(makeWeight(cx + dx, y, 22, 2));
    }
    return true;
  }

  /** Pure evaluation: what the world looks like right now. */
  evaluate() {
    const s = this.state;
    if (!s) return null;
    const data = s.data;
    const out = { won: false, lost: false, lostKind: '', progress: 0, detail: '', stars: 1 };

    if (s.id === 'demolition') {
      let down = 0;
      for (const id of data.towerIds) {
        const b = this.engine.bodies.find((x) => x.id === id);
        const start = data.starts.get(id);
        if (!b || !start || dist(b, start) > 90) down++;
      }
      const fraction = down / data.towerIds.length;
      out.progress = fraction;
      out.detail = `${Math.round(fraction * 100)}% of the tower down · ${data.bombsLeft} bomb${data.bombsLeft === 1 ? '' : 's'} left`;
      if (fraction >= 0.7) {
        out.won = true;
        out.stars = fraction >= 0.95 ? 3 : fraction >= 0.85 ? 2 : 1;
      } else if (s.timeLeft <= 0) {
        out.lost = true;
        out.lostKind = 'time';
        out.detail = 'Time up — the tower still stands';
      } else if (data.bombsLeft === 0 && !this.engine.bodies.some((b) => b.kind === 'bomb')) {
        out.lost = true;
        out.lostKind = 'ammo';
        out.detail = 'Out of bombs — the tower still stands';
      }
    } else if (s.id === 'targets') {
      let hits = 0;
      for (const id of data.targetIds) {
        const b = this.engine.bodies.find((x) => x.id === id);
        const start = data.starts.get(id);
        if (!b || !start || dist(b, start) > CHALLENGE.targetDistance) {
          hits++;
          if (b && !data[`paid${id}`]) {
            data[`paid${id}`] = true;
            this.score.noteTarget(this._now);
          }
        }
      }
      out.progress = hits / data.targetIds.length;
      out.detail = `${hits} / ${data.targetIds.length} targets down · ${data.ballsLeft} ball${data.ballsLeft === 1 ? '' : 's'} left`;
      if (hits === data.targetIds.length) {
        out.won = true;
        out.stars = data.ballsUsed <= 3 ? 3 : data.ballsUsed <= 5 ? 2 : 1;
      } else if (s.timeLeft <= 0) {
        out.lost = true;
        out.lostKind = 'time';
        out.detail = 'Time up — targets remain';
      } else if (data.ballsLeft === 0 && !this.engine.bodies.some((b) => b.kind === 'ball' && !b.resting && !b.dead)) {
        out.lost = true;
        out.lostKind = 'ammo';
        out.detail = 'Out of balls — targets remain';
      }
    } else if (s.id === 'bridge') {
      if (data.tested) {
        for (const id of data.plankIds) {
          const b = this.engine.bodies.find((x) => x.id === id);
          // A plank that fell to the ground, or folded past vertical, has failed.
          if (!b || b.y > CHALLENGE.bridgeFallY || Math.abs(b.angle) > 0.9) data.failed = true;
        }
        out.progress = 0.5 + 0.5 * (1 - data.testTimer / 4);
        out.detail = data.failed ? 'The bridge gave way!' : `Holding… ${data.testTimer.toFixed(1)}s`;
        if (data.failed) {
          out.lost = true;
          out.lostKind = 'collapse';
          out.detail = 'The bridge collapsed under the weights';
        } else if (data.testTimer <= 0) {
          // A real hold: every plank still near level, near deck height, and
          // the deck still covers the gap — a collapsed pile that happens
          // to lie above the ground does not count.
          const planks = [...data.plankIds]
            .map((id) => this.engine.bodies.find((x) => x.id === id))
            .filter(Boolean);
          const held = planks.length > 0 && planks.every(
            (b) => Math.abs(b.angle) < 0.4 && b.y < 600,
          );
          const centres = planks.map((b) => b.x);
          const spanning = Math.min(...centres) <= 560 && Math.max(...centres) >= 720;
          if (held && spanning) {
            out.won = true;
            out.stars = data.planksUsed <= 5 ? 3 : data.planksUsed <= 7 ? 2 : 1;
            out.detail = `Bridge held with ${data.planksUsed} planks`;
          } else {
            out.lost = true;
            out.lostKind = 'collapse';
            out.detail = 'The deck sagged and gave way under the weights';
          }
        }
      } else {
        out.progress = Math.min(data.planksUsed / 5, 1) * 0.5;
        out.detail = `${data.planksUsed} plank${data.planksUsed === 1 ? '' : 's'} placed · ${data.planksLeft} left — press Test Load when ready`;
        if (s.timeLeft <= 0) {
          out.lost = true;
          out.lostKind = 'time';
          out.detail = 'Time up — the bridge was never tested';
        }
      }
    } else if (s.id === 'fill') {
      const bin = data.bin;
      let count = 0;
      for (const p of this.particles.list) {
        if ((p.type === 'sand' || p.type === 'water')
          && p.x > bin.x0 && p.x < bin.x1 && p.y > bin.y0 && p.y < bin.y1) count++;
      }
      data.counted = count;
      out.progress = Math.min(count / CHALLENGE.fillTarget, 1);
      out.detail = `${count} / ${CHALLENGE.fillTarget} grains in the bin`;
      if (count >= CHALLENGE.fillTarget) {
        out.won = true;
        out.stars = data.elapsed <= 30 ? 3 : data.elapsed <= 45 ? 2 : 1;
      } else if (s.timeLeft <= 0) {
        out.lost = true;
        out.lostKind = 'time';
        out.detail = 'Time up — the bin is not full';
      }
    } else if (s.id === 'siege') {
      const flag = this.engine.bodies.find((x) => x.id === data.flagId);
      const start = data.starts.get(data.flagId);
      if (flag && start) {
        const gap = GROUND - (flag.y + flag.r);
        const dropTotal = Math.max(1, (GROUND - flag.r) - start.y);
        out.progress = Math.min(1, Math.max(0, (start.y - flag.y) / dropTotal + (flag.x !== start.x ? 0.15 : 0)));
        out.detail = gap <= 80
          ? 'The golden ball is off the castle!'
          : `The golden ball is still up there · ${data.ballsLeft} ball${data.ballsLeft === 1 ? '' : 's'} left`;
        if (gap <= 80) {
          out.won = true;
          out.stars = data.ballsUsed <= 1 ? 3 : data.ballsUsed <= 2 ? 2 : 1;
        } else if (s.timeLeft <= 0) {
          out.lost = true;
          out.lostKind = 'time';
          out.detail = 'Time up — the golden ball still crowns the castle';
        } else if (data.ballsLeft === 0 && !this.engine.bodies.some((b) => b.kind === 'ball' && !b.resting && !b.dead)) {
          out.lost = true;
          out.lostKind = 'ammo';
          out.detail = 'Out of balls — the golden ball still crowns the castle';
        }
      }
    } else if (s.id === 'rescue') {
      const ball = this.engine.bodies.find((x) => x.id === data.ballId);
      const start = data.starts.get(data.ballId);
      const height = ball && start ? Math.max(0, ball.y - start.y) : 0;
      const dropTotal = ball ? (GROUND - ball.r) - (start ? start.y : 0) : 1;
      out.progress = dropTotal > 0 ? Math.min(1, Math.max(0, height / dropTotal)) : 0;
      out.detail = ball
        ? `The golden ball is ${Math.max(0, Math.round(GROUND - ball.r - ball.y))} px above the ground · ${data.bombsLeft} bomb${data.bombsLeft === 1 ? '' : 's'} left`
        : 'The golden ball is gone!';
      // "Rescued" means down on the ground or resting on low wreckage
      // (within 110 px of the ground) and settled — a ball merely falling
      // past that height at speed does not count.
      const gap = ball ? GROUND - (ball.y + ball.r) : Infinity;
      const settled = ball && (ball.resting || Math.hypot(ball.vx, ball.vy) < 90);
      if (ball && gap <= 110 && settled) {
        out.won = true;
        out.stars = gap <= 50 ? 3 : data.bombsUsed <= 2 ? 2 : 1;
        out.detail = 'The golden ball is safely down';
      } else if (!ball) {
        out.lost = true;
        out.lostKind = 'gone';
        out.detail = 'The golden ball vanished — rescue failed';
      } else if (s.timeLeft <= 0) {
        out.lost = true;
        out.lostKind = 'time';
        out.detail = 'Time up — the ball is still up there';
      } else if (data.bombsLeft === 0 && !this.engine.bodies.some((b) => b.kind === 'bomb')) {
        out.lost = true;
        out.lostKind = 'ammo';
        out.detail = 'Out of bombs — the ball is still up there';
      }
    } else if (s.id === 'basket') {
      const bin = data.bin;
      let scored = 0;
      for (const b of this.engine.bodies) {
        if (b.kind !== 'ball' || b.dead) continue;
        const inside = b.x > bin.x0 && b.x < bin.x1 && b.y > bin.y0 && b.y < bin.y1;
        const settled = Math.hypot(b.vx, b.vy) < 60 || b.resting;
        if (inside && settled) scored++;
      }
      data.scored = scored;
      out.progress = Math.min(scored / 3, 1);
      out.detail = `${scored} / 3 balls in the bin · ${data.ballsLeft} ball${data.ballsLeft === 1 ? '' : 's'} left`;
      if (scored >= 3) {
        out.won = true;
        out.stars = data.ballsUsed <= 3 ? 3 : data.ballsUsed <= 5 ? 2 : 1;
      } else if (s.timeLeft <= 0) {
        out.lost = true;
        out.lostKind = 'time';
        out.detail = 'Time up — the bin is still short';
      } else if (data.ballsLeft === 0 && !this.engine.bodies.some((b) => b.kind === 'ball' && !b.resting && !b.dead)) {
        out.lost = true;
        out.lostKind = 'ammo';
        out.detail = 'Out of balls — the bin is still short';
      }
    }
    return out;
  }

  /** Advance timers and check the win/lose conditions (called each step). */
  update(dt, now) {
    const s = this.state;
    if (!s || s.status !== 'playing') return;
    this._now = now;
    s.data.elapsed += dt;
    if (s.timeLeft > 0) s.timeLeft -= dt;
    if (s.id === 'bridge' && s.data.tested && s.data.testTimer > 0) {
      s.data.testTimer -= dt;
    }
    // Evaluate at most every 0.25 s: the scans are cheap but need not run
    // sixty times a second.
    s._evalTimer = (s._evalTimer || 0) + dt;
    if (s._evalTimer < 0.25) return;
    s._evalTimer = 0;
    const result = this.evaluate();
    if (!result) return;
    s.detail = result.detail;
    if (result.won) {
      s.status = 'won';
      s.stars = result.stars;
      this.score.noteChallengeComplete(result.stars, now);
      if (this.hooks.onWin) this.hooks.onWin(this._result(result));
      return;
    }
    if (result.lost) {
      // Ammo losses wait out a grace period: the last blast may still be
      // bringing the tower down, the last ball may still be rolling.
      if (result.lostKind === 'ammo') {
        s.data.loseGrace += 0.25;
        if (s.data.loseGrace < 1.5) return;
      }
      s.status = 'lost';
      s.detail = result.detail;
      if (this.hooks.onLose) this.hooks.onLose(this._result(result));
    } else {
      s.data.loseGrace = 0;
    }
  }

  _result(evaluated) {
    const s = this.state;
    return {
      id: s.id,
      name: s.def.name,
      icon: s.def.icon,
      won: evaluated.won,
      stars: evaluated.stars,
      score: this.score.points,
      progress: evaluated.progress,
      detail: evaluated.detail || s.detail,
    };
  }

  /** Plain data for the HUD: objective, progress, inventory, timer. */
  hud() {
    const s = this.state;
    if (!s) return null;
    const data = s.data;
    let meta = '';
    if (s.id === 'demolition') meta = `💣 ${data.bombsLeft} left`;
    else if (s.id === 'targets') meta = `● ${data.ballsLeft} balls left`;
    else if (s.id === 'bridge') meta = data.tested ? 'Testing…' : `▬ ${data.planksLeft} planks left`;
    else if (s.id === 'fill') meta = `${data.counted || 0} / ${CHALLENGE.fillTarget}`;
    else if (s.id === 'siege') meta = `● ${data.ballsLeft} balls left`;
    else if (s.id === 'rescue') meta = `💣 ${data.bombsLeft} left`;
    else if (s.id === 'basket') meta = `● ${data.ballsLeft} balls left · ${data.scored || 0}/3 in`;
    return {
      id: s.id,
      name: s.def.name,
      icon: s.def.icon,
      objective: s.def.objective,
      hint: s.def.hint,
      progress: this.evaluate()?.progress ?? 0,
      meta,
      timeLeft: s.timeLeft > 0 ? Math.ceil(s.timeLeft) : null,
      status: s.status,
      stars: s.stars,
      detail: s.detail,
      canTest: s.id === 'bridge' && !data.tested && data.planksUsed > 0,
    };
  }
}
