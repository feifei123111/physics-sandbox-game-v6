// Boom Blocks — a tiny hand-rolled 2D rigid-body engine.
// Boxes (with rotation) and circles, semi-implicit Euler integration, fixed
// steps, SAT for box-box, and rod constraints for car axles. No library:
// every line below is the game's own physics, written for this sandbox.
// The engine also owns the wind: fans register wind zones here, and each
// step blows every loose body a little sideways — plus an onImpact hook so
// the game can play a thud when two bodies really smack into each other.
// v4: the engine is untouched. The rescue probes ran against this exact
// solver, so any change here would have invalidated their measurements.
// v6: still untouched, same reason. The feel pass hangs off the onImpact
// and onBlast hooks this engine already reports; it changes nothing the
// solver computes.

import { WORLD, PHYSICS } from './config.js';

let nextId = 1;

/** Create a body. `shape` is 'box' or 'circle'; boxes use w/h, circles use r. */
export function makeBody(options) {
  const {
    shape, x, y, w = 0, h = 0, r = 0, angle = 0,
    density = 1, restitution = PHYSICS.restitution, friction = PHYSICS.friction,
    color = '#ff6b6b', kind = 'box', isStatic = false,
  } = options;
  const area = shape === 'circle' ? Math.PI * r * r : w * h;
  const mass = isStatic ? Infinity : Math.max(1, area * density * 0.001);
  // Moment of inertia: disc for circles, plate for boxes.
  const inertia = shape === 'circle'
    ? 0.5 * mass * r * r
    : (mass * (w * w + h * h)) / 12;
  return {
    id: nextId++,
    shape, x, y, vx: 0, vy: 0, angle, angVel: 0,
    w, h, r, mass,
    invMass: isStatic ? 0 : 1 / mass,
    inertia,
    invInertia: isStatic ? 0 : 1 / inertia,
    restitution, friction, color, kind,
    isStatic, dead: false, grounded: false,
    touching: false, resting: false, restTimer: 0,
  };
}

/** The four corners of a rotated box, in world space. */
export function boxCorners(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Apply an impulse at a world point (adds spin when off-centre). */
function applyImpulse(body, jx, jy, px, py) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += (rx * jy - ry * jx) * body.invInertia;
}

export class Engine {
  constructor() {
    this.bodies = [];
    this.constraints = [];
    /** Wind zones registered by fans: {x, y, dir, strength, radius, fanId}. */
    this.windZones = [];
    /** Called when a blast goes off: (x, y, radius) — the game spawns particles. */
    this.onBlast = null;
    /** Called on a hard hit: (strength 0..1, x, y) — the game plays a thud. */
    this.onImpact = null;
  }

  add(body) {
    if (this.bodies.length >= WORLD.maxBodies) return null;
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    body.dead = true;
    // A constraint tied to a dead body is meaningless — and harmful: the
    // solver would keep dragging the survivor toward the corpse's last
    // position. Drop every constraint the removed body took part in.
    this.constraints = this.constraints.filter((c) => c.a !== body && c.b !== body);
    // Erasing a fan takes its wind with it.
    if (body.kind === 'fan') {
      this.windZones = this.windZones.filter((z) => z.fanId !== body.id);
    }
    // Pulling a block out from under a frozen stack must wake its neighbours.
    for (const other of this.bodies) {
      if (other !== body && Math.hypot(other.x - body.x, other.y - body.y) < 160) {
        this.wake(other);
      }
    }
  }

  /** Empty the world (Clear button / C key) without touching statics. */
  clear() {
    this.bodies = [];
    this.constraints = [];
    this.windZones = [];
  }

  /** How many live bodies are in the world right now. */
  get count() {
    return this.bodies.length;
  }

  /** Register a fan's wind: a cone of moving air blowing along dir (+1/-1). */
  addWindZone(zone) {
    this.windZones.push(zone);
    return zone;
  }

  /** Flip a fan's wind direction (clicking a placed fan). */
  flipWindZone(fanId) {
    const zone = this.windZones.find((z) => z.fanId === fanId);
    if (zone) zone.dir *= -1;
    return zone;
  }

  /** The wind vector at a point, summed over every zone that reaches it. */
  windAt(x, y) {
    let wx = 0;
    let wy = 0;
    for (const z of this.windZones) {
      const dx = x - z.x;
      const dy = y - z.y;
      const dist = Math.hypot(dx, dy);
      if (dist > z.radius) continue;
      // The wind blows sideways from the fan and fades with distance; it
      // also pushes a little upward, so light things lift and drift.
      const falloff = 1 - dist / z.radius;
      wx += z.dir * z.strength * falloff;
      wy -= z.strength * 0.22 * falloff;
    }
    return { x: wx, y: wy };
  }

  /** A stiff rod between two anchor points on two bodies (car axles). */
  addConstraint(a, b, ax, ay, bx, by) {
    const pa = this.anchorWorld(a, ax, ay);
    const pb = this.anchorWorld(b, bx, by);
    const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    this.constraints.push({ a, b, ax, ay, bx, by, rest });
    return this.constraints[this.constraints.length - 1];
  }

  anchorWorld(body, lx, ly) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
  }

  /** Bodies whose shape contains the point (topmost first). */
  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic || b.dead) continue;
      if (b.shape === 'circle') {
        if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
      } else {
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        const dx = x - b.x;
        const dy = y - b.y;
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
      }
    }
    return null;
  }

  step(dt) {
    const g = WORLD.gravity;
    for (const b of this.bodies) {
      if (b.dead || b.isStatic) continue;
      b.touching = false;
      b.grounded = false;
      // A resting body stays frozen until something wakes it: this is what
      // keeps a tall stack standing instead of slowly sagging apart. But a
      // strong wind is something: a resting body in a fan's path wakes up
      // instead of sitting in the breeze forever.
      if (b.resting) {
        if (this.windZones.length > 0) {
          const w = this.windAt(b.x, b.y);
          if (Math.hypot(w.x, w.y) > 60) this.wake(b);
        }
        if (b.resting) continue;
      }
      b.vy += g * dt;
      // Wind: fans blow loose bodies sideways (and a little upward).
      if (this.windZones.length > 0) {
        const w = this.windAt(b.x, b.y);
        b.vx += w.x * dt;
        b.vy += w.y * dt;
        if (Math.abs(w.x) > 40) this.wake(b);
      }
      // Mild drag keeps stacks from jittering forever.
      const drag = 1 - PHYSICS.linearDamping * dt;
      b.vx *= drag;
      b.vy *= drag;
      b.angVel *= 1 - PHYSICS.angularDamping * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      // Safety net: nothing in a toy sandbox should ever move this fast.
      // (A single bad contact used to spin a box up without limit.)
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 1600) {
        b.vx *= 1600 / speed;
        b.vy *= 1600 / speed;
      }
      b.angVel = clamp(b.angVel, -25, 25);
    }

    for (let i = 0; i < PHYSICS.constraintIterations; i++) this.solveConstraints();
    this.solveConstraintVelocities();
    // Bounds and pairs interleaved: the ground must zero a body's falling
    // speed BEFORE pairs trade impulses with it, or half of every impulse
    // is spent speeding the support downward (and the ground then throws
    // that momentum away) — a stack then sinks a little every frame.
    for (let i = 0; i < 6; i++) {
      this.collideBounds();
      this.collidePairs();
    }
    this.collideBounds();
    this.updateRest();
    this.bodies = this.bodies.filter((b) => !b.dead);
    this.constraints = this.constraints.filter((c) => !c.a.dead && !c.b.dead);
  }

  /** Freeze slow, supported bodies; wake them when disturbed. */
  updateRest() {
    this.frame = (this.frame || 0) + 1;
    for (const b of this.bodies) {
      if (b.dead || b.isStatic) continue;
      if (b.resting) {
        // A frozen body whose support vanished must fall, not float.
        if (this.frame % 30 === 0 && !this.hasSupport(b)) this.wake(b);
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy);
      // 40 px/s is 0.7 px a frame: visually still. A stack that only ever
      // micro-jitters must be allowed to freeze, or tall towers sag forever.
      if ((b.touching || b.grounded) && speed < 40 && Math.abs(b.angVel) < 0.3) {
        b.restTimer++;
        if (b.restTimer > 15) {
          b.resting = true;
          b.vx = 0;
          b.vy = 0;
          b.angVel = 0;
        }
      } else {
        b.restTimer = 0;
      }
    }
  }

  /** Is there ground or another body just below this one? */
  hasSupport(b) {
    const half = b.shape === 'circle' ? b.r : Math.max(b.w, b.h) / 2;
    if (b.y + half >= WORLD.groundTop - 2) return true;
    const probeX = b.x;
    const probeY = b.y + half + 4;
    for (const other of this.bodies) {
      if (other === b || other.dead) continue;
      if (other.shape === 'circle') {
        if (Math.hypot(probeX - other.x, probeY - other.y) <= other.r + 2) return true;
      } else if (Math.abs(probeX - other.x) <= other.w / 2 + 2 && Math.abs(probeY - other.y) <= other.h / 2 + 2) {
        return true;
      }
    }
    return false;
  }

  /** Wake a body (a hit, a blast, or a player's hand). */
  wake(body) {
    if (!body) return;
    body.resting = false;
    body.restTimer = 0;
  }

  solveConstraints() {
    for (const c of this.constraints) {
      const pa = this.anchorWorld(c.a, c.ax, c.ay);
      const pb = this.anchorWorld(c.b, c.bx, c.by);
      let dx = pb.x - pa.x;
      let dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - c.rest) / dist;
      const sum = c.a.invMass + c.b.invMass;
      if (sum === 0) continue;
      dx *= diff;
      dy *= diff;
      const move = Math.hypot(dx, dy);
      // A constraint yanking a frozen body means the structure moved: wake it.
      if (move > 1) {
        this.wake(c.a);
        this.wake(c.b);
      }
      c.a.x += dx * (c.a.invMass / sum);
      c.a.y += dy * (c.a.invMass / sum);
      c.b.x -= dx * (c.b.invMass / sum);
      c.b.y -= dy * (c.b.invMass / sum);
    }
  }

  /** Velocity-level constraint pass: remove the radial (along-the-rod)
   * component of the two bodies' relative velocity. The positional pass
   * alone leaves a pendulum's velocity pointing straight down the chain —
   * gravity keeps feeding it, the position solver keeps cancelling it,
   * and the ball ends up vibrating at the bottom of its arc at the speed
   * cap instead of swinging. Projecting the velocity onto the tangent is
   * what makes a rod a rod. Linear terms only: the anchors in this game
   * sit at or near body centres, so the angular coupling is negligible. */
  solveConstraintVelocities() {
    for (const c of this.constraints) {
      if (c.a.dead || c.b.dead) continue;
      const sum = c.a.invMass + c.b.invMass;
      if (sum === 0) continue;
      const pa = this.anchorWorld(c.a, c.ax, c.ay);
      const pb = this.anchorWorld(c.b, c.bx, c.by);
      let nx = pb.x - pa.x;
      let ny = pb.y - pa.y;
      const dist = Math.hypot(nx, ny);
      if (dist < 0.0001) continue;
      nx /= dist;
      ny /= dist;
      const rvx = c.b.vx - c.a.vx;
      const rvy = c.b.vy - c.a.vy;
      const radial = rvx * nx + rvy * ny;
      if (Math.abs(radial) < 0.001) continue;
      c.a.vx += nx * radial * (c.a.invMass / sum);
      c.a.vy += ny * radial * (c.a.invMass / sum);
      c.b.vx -= nx * radial * (c.b.invMass / sum);
      c.b.vy -= ny * radial * (c.b.invMass / sum);
    }
  }

  collidePairs() {
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || (a.isStatic && b.isStatic)) continue;
        // Cheap broad phase: bounding circles.
        const ra = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
        const rb = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        if (Math.abs(a.x - b.x) > ra + rb || Math.abs(a.y - b.y) > ra + rb) continue;
        if (a.shape === 'circle' && b.shape === 'circle') this.circleCircle(a, b);
        else if (a.shape === 'circle') this.circleBox(a, b);
        else if (b.shape === 'circle') this.circleBox(b, a);
        else this.boxBox(a, b);
      }
    }
  }

  circleCircle(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const overlap = a.r + b.r - dist;
    if (overlap <= 0) return;
    const nx = dist === 0 ? 1 : dx / dist;
    const ny = dist === 0 ? 0 : dy / dist;
    this.separate(a, b, nx, ny, overlap, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  circleBox(circle, box) {
    const c = Math.cos(-box.angle);
    const s = Math.sin(-box.angle);
    const dx = circle.x - box.x;
    const dy = circle.y - box.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const cx = clamp(lx, -box.w / 2, box.w / 2);
    const cy = clamp(ly, -box.h / 2, box.h / 2);
    let nx;
    let ny;
    let depth;
    if (cx === lx && cy === ly) {
      // Centre inside the box: push out along the smallest penetration axis.
      const px = box.w / 2 - Math.abs(lx);
      const py = box.h / 2 - Math.abs(ly);
      if (px < py) {
        nx = lx >= 0 ? 1 : -1;
        ny = 0;
        depth = px + circle.r;
      } else {
        nx = 0;
        ny = ly >= 0 ? 1 : -1;
        depth = py + circle.r;
      }
    } else {
      const ddx = lx - cx;
      const ddy = ly - cy;
      const dist = Math.hypot(ddx, ddy);
      if (dist >= circle.r) return;
      nx = ddx / dist;
      ny = ddy / dist;
      depth = circle.r - dist;
    }
    // Rotate the local normal back to world space. It points from the box
    // toward the circle, so the pair is resolved as (circle, box) with the
    // normal negated: separate() expects its normal to run from its first
    // body to its second. (Getting this backwards pushes the circle into
    // the box instead of out of it.)
    const cw = Math.cos(box.angle);
    const sw = Math.sin(box.angle);
    const wx = nx * cw - ny * sw;
    const wy = nx * sw + ny * cw;
    const px = circle.x - wx * circle.r;
    const py = circle.y - wy * circle.r;
    this.separate(circle, box, -wx, -wy, depth, px, py);
  }

  boxBox(a, b) {
    const axes = [];
    for (const body of [a, b]) {
      const c = Math.cos(body.angle);
      const s = Math.sin(body.angle);
      axes.push({ x: c, y: s });
      axes.push({ x: -s, y: c });
    }
    const cornersA = boxCorners(a);
    const cornersB = boxCorners(b);
    let minOverlap = Infinity;
    let bestAxis = null;
    for (const axis of axes) {
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of cornersA) {
        const v = p.x * axis.x + p.y * axis.y;
        minA = Math.min(minA, v);
        maxA = Math.max(maxA, v);
      }
      for (const p of cornersB) {
        const v = p.x * axis.x + p.y * axis.y;
        minB = Math.min(minB, v);
        maxB = Math.max(maxB, v);
      }
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        bestAxis = axis;
      }
    }
    // Face the normal from a toward b.
    let nx = bestAxis.x;
    let ny = bestAxis.y;
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    // The contact point is the average of the corners each box has inside the
    // other — the real touch points. (The midpoint between centres is wrong
    // here: a block resting on a wide beam would get its push 25 px off
    // centre, inventing torque and slowly toppling the stack.)
    const inside = (p, body) => {
      const c = Math.cos(-body.angle);
      const s = Math.sin(-body.angle);
      const dx = p.x - body.x;
      const dy = p.y - body.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      return Math.abs(lx) <= body.w / 2 + 1 && Math.abs(ly) <= body.h / 2 + 1;
    };
    const points = [];
    for (const p of cornersA) if (inside(p, b)) points.push(p);
    for (const p of cornersB) if (inside(p, a)) points.push(p);
    let px;
    let py;
    if (points.length > 0) {
      px = points.reduce((sum, p) => sum + p.x, 0) / points.length;
      py = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    } else {
      px = (a.x + b.x) / 2;
      py = (a.y + b.y) / 2;
    }
    this.separate(a, b, nx, ny, minOverlap, px, py);
  }

  /** Push two bodies apart and trade an impulse at the contact point. */
  separate(a, b, nx, ny, overlap, px, py) {
    const total = a.invMass + b.invMass;
    if (total === 0) return;
    a.touching = true;
    b.touching = true;
    // A hard hit wakes a frozen body; a gentle touch lets it keep sleeping.
    const hitSpeed = Math.hypot(b.vx - a.vx, b.vy - a.vy);
    if (hitSpeed > 60) {
      this.wake(a);
      this.wake(b);
    }
    const correction = Math.max(overlap - PHYSICS.slop, 0) / total;
    a.x -= nx * correction * a.invMass;
    a.y -= ny * correction * a.invMass;
    b.x += nx * correction * b.invMass;
    b.y += ny * correction * b.invMass;

    // Contact offsets, for the spin each impulse causes.
    const rax = px - a.x;
    const ray = py - a.y;
    const rbx = px - b.x;
    const rby = py - b.y;
    const pointVel = (body, rx, ry) => ({
      x: body.vx - body.angVel * ry,
      y: body.vy + body.angVel * rx,
    });
    const va = pointVel(a, rax, ray);
    const vb = pointVel(b, rbx, rby);
    const velAlong = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (velAlong > 0) return;
    // Effective mass along the normal, rotation included: without the
    // rotational terms an off-centre hit invents energy and the stack explodes.
    const rnA = rax * ny - ray * nx;
    const rnB = rbx * ny - rby * nx;
    const kn = total + rnA * rnA * a.invInertia + rnB * rnB * b.invInertia;
    const restitution = Math.min(a.restitution, b.restitution);
    const j = (-(1 + restitution) * velAlong) / kn;
    const jx = j * nx;
    const jy = j * ny;
    applyImpulse(a, -jx, -jy, px, py);
    applyImpulse(b, jx, jy, px, py);
    // A hard impact reports to the game (sound); the listener throttles.
    if (this.onImpact && Math.abs(velAlong) > 200) {
      this.onImpact(Math.min(1, Math.abs(velAlong) / 700), px, py);
    }
    // A gentle touch should not leave bodies spinning: bleed off the small
    // residual spin contacts accumulate, or stacks slowly topple.
    if (Math.abs(velAlong) < 60) {
      a.angVel *= 0.6;
      b.angVel *= 0.6;
    }

    // Friction: kill some of the sliding along the contact tangent.
    const tx = -ny;
    const ty = nx;
    const va2 = pointVel(a, rax, ray);
    const vb2 = pointVel(b, rbx, rby);
    const tangentSpeed = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
    const rtA = rax * ty - ray * tx;
    const rtB = rbx * ty - rby * tx;
    const kt = total + rtA * rtA * a.invInertia + rtB * rtB * b.invInertia;
    const mu = Math.sqrt(a.friction * b.friction);
    const jt = clamp(-tangentSpeed / kt, -j * mu, j * mu);
    applyImpulse(a, -jt * tx, -jt * ty, px, py);
    applyImpulse(b, jt * tx, jt * ty, px, py);
  }

  collideBounds() {
    for (const b of this.bodies) {
      if (b.dead || b.isStatic) continue;
      const ground = WORLD.groundTop;
      if (b.shape === 'circle') {
        if (b.y + b.r > ground) {
          b.y = ground - b.r;
          this.bounceOffGround(b);
        }
        if (b.x - b.r < 0) {
          b.x = b.r;
          b.vx = Math.abs(b.vx) * b.restitution;
        } else if (b.x + b.r > WORLD.width) {
          b.x = WORLD.width - b.r;
          b.vx = -Math.abs(b.vx) * b.restitution;
        }
      } else {
        const corners = boxCorners(b);
        let lowest = -Infinity;
        for (const p of corners) lowest = Math.max(lowest, p.y);
        if (lowest > ground) {
          b.y -= lowest - ground;
          this.bounceOffGround(b);
        }
        let minX = Infinity;
        let maxX = -Infinity;
        for (const p of corners) {
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
        }
        if (minX < 0) b.x -= minX;
        if (maxX > WORLD.width) b.x -= maxX - WORLD.width;
      }
      // Resting bodies stop jittering: tiny speeds die on contact.
      if (b.grounded && Math.hypot(b.vx, b.vy) < 9 && Math.abs(b.angVel) < 0.2) {
        b.vx = 0;
        b.vy = 0;
        b.angVel = 0;
      }
    }
  }

  bounceOffGround(b) {
    if (b.vy > 0) {
      b.vy = b.vy < 40 ? 0 : -b.vy * b.restitution;
      // Rolling versus sliding: a wheel or ball in steady contact with the
      // ground loses only a little speed to rolling resistance, or no ball
      // would ever roll anywhere; a sliding box keeps the full friction cut.
      // (A real bounce still takes the friction cut on the way down.)
      if (b.shape === 'circle' && b.vy === 0) b.vx *= 0.995;
      else b.vx *= 1 - b.friction * 0.25;
      b.angVel *= 0.7;
    }
    b.grounded = true;
  }

  /** Blow up at (x, y): radial kick, bomb removed, particles via onBlast. */
  explode(x, y, radius = PHYSICS.blastRadius, power = PHYSICS.blastPower) {
    let hit = 0;
    // A blast wakes the whole field: frozen stacks must come down.
    for (const b of this.bodies) this.wake(b);
    for (const b of this.bodies) {
      if (b.dead || b.isStatic) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > radius + (b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2)) continue;
      const falloff = 1 - Math.min(dist / radius, 1);
      const kick = power * (0.35 + 0.65 * falloff);
      b.vx += (dx / dist) * kick;
      b.vy += (dy / dist) * kick - kick * 0.35;
      b.angVel += (dx >= 0 ? 1 : -1) * kick * 0.004;
      hit++;
    }
    // Bombs caught in the blast go off too (chain reactions are the fun part).
    for (const b of [...this.bodies]) {
      if (b.kind === 'bomb' && !b.dead && Math.hypot(b.x - x, b.y - y) < radius) {
        b.dead = true;
      }
    }
    // Remember the blast's size so the presentation layer can scale the
    // screen shake and rumble to how much actually got hit: main.js reads
    // lastBlast.hit in its onBlast hook, so a two-block pop and a tower
    // collapse never feel the same.
    this.lastBlast = { x, y, radius, hit };
    if (this.onBlast) this.onBlast(x, y, radius);
    return hit;
  }
}
