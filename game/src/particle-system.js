// Boom Blocks — particles: sand, water, dust, flame and debris.
// Particles are cheap points with gravity, life and colour. Sand piles up
// (it rests on the ground and on bodies), water splashes and flows, flames
// rise and fade. The whole system is capped so the sandbox never slows down.
// Fans blow the light ones around: each particle asks the engine for the
// wind at its position and drifts with it.
// The cap below is the performance contract the v4 backdrop pass relies
// on too: ridges and dressing are a handful of paths per frame, and the
// particle budget stays exactly where v3 proved it smooth.
// v6: a blast also throws two shockwave rings (a fast white front and a
// slower orange one behind it). Rings are pure presentation — they live
// here with the other effects, expand and fade in update(), and the
// renderer strokes them; no body ever feels them.

import { WORLD } from './config.js';

const MAX_PARTICLES = 1500;

export class ParticleSystem {
  constructor(engine) {
    this.engine = engine;
    this.list = [];
    this.flash = 0;
    this.flashX = 0;
    this.flashY = 0;
    // Shockwave rings: {x, y, r, speed, life, maxLife, delay, hue}.
    // `delay` holds a ring back a beat so the two fronts read as a
    // one-two punch instead of a single circle.
    this.rings = [];
  }

  get count() {
    return this.list.length;
  }

  /** Add one particle; drops the oldest when the cap is hit. */
  spawn(type, x, y, vx, vy, opts = {}) {
    if (this.list.length >= MAX_PARTICLES) this.list.shift();
    // Default lifetimes by type: flames are a flash, water a splash, sand
    // nearly permanent (it has to pile up), everything else a few seconds.
    const life = opts.life ?? (type === 'flame' ? 0.5 : type === 'water' ? 1.6 : type === 'sand' ? 9 : 3);
    this.list.push({
      type, x, y, vx, vy,
      life, maxLife: life,
      size: opts.size ?? (type === 'sand' ? 3 : type === 'water' ? 3.5 : 4),
      color: opts.color ?? '#f2c14e',
      gravity: opts.gravity ?? (type === 'flame' ? -260 : type === 'water' ? 1100 : 900),
    });
  }

  /** A burst of flame + sparks + smoke + dust + debris: what a bomb looks
   * like going off. Sparks are the fast bright streaks, smoke the slow
   * grey billow that keeps rising after the flash is gone. The 1500 cap
   * in spawn() still bounds the total, however big the chain reaction.
   * v6: a few more flames per burst (radius/5, was /6) and the two
   * shockwave rings — the visible shock front a still frame can catch. */
  burst(x, y, radius) {
    this.flash = 1;
    this.flashX = x;
    this.flashY = y;
    this.rings.push({ x, y, r: 14, speed: 780, life: 0.42, maxLife: 0.42, delay: 0, hue: '255, 255, 255' });
    this.rings.push({ x, y, r: 8, speed: 520, life: 0.55, maxLife: 0.55, delay: 0.07, hue: '255, 146, 43' });
    const n = Math.round(radius / 5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 420;
      this.spawn('flame', x, y, Math.cos(a) * speed, Math.sin(a) * speed - 120, {
        color: ['#ffd43b', '#ff922b', '#ff6b6b'][i % 3],
        size: 4 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.35,
      });
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 480 + Math.random() * 460;
      this.spawn('spark', x, y, Math.cos(a) * speed, Math.sin(a) * speed - 80, {
        color: ['#fff3bf', '#ffd43b', '#ffe066'][i % 3],
        size: 2 + Math.random() * 2,
        life: 0.3 + Math.random() * 0.4,
        gravity: 500,
      });
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 24 + Math.random() * 70;
      this.spawn('smoke', x + (Math.random() - 0.5) * 30, y - 6, Math.cos(a) * speed, -50 - Math.random() * 70, {
        color: ['#868e96', '#adb5bd', '#6c757d'][i % 3],
        size: 9 + Math.random() * 10,
        life: 1.1 + Math.random() * 0.9,
        gravity: -140,
      });
    }
    for (let i = 0; i < n / 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 200;
      this.spawn('dust', x, y, Math.cos(a) * speed, Math.sin(a) * speed - 60, {
        color: '#adb5bd',
        size: 5 + Math.random() * 6,
        life: 0.8 + Math.random() * 0.7,
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 200 + Math.random() * 320;
      this.spawn('debris', x, y, Math.cos(a) * speed, Math.sin(a) * speed - 150, {
        color: '#495057',
        size: 3 + Math.random() * 3,
        life: 0.9 + Math.random() * 0.5,
      });
    }
  }

  /** Pour sand from a point: a small fan of grains, slightly scattered. */
  pourSand(x, y, amount = 3) {
    for (let i = 0; i < amount; i++) {
      this.spawn('sand', x + (Math.random() - 0.5) * 14, y, (Math.random() - 0.5) * 40, 30 + Math.random() * 40, {
        color: ['#f2c14e', '#e9b949', '#f7d774'][i % 3],
      });
    }
  }

  /** A gentle rain of sand from above, for the sand demo scene. */
  rainSand(x, spread, amount = 5) {
    for (let i = 0; i < amount; i++) {
      this.spawn('sand', x + (Math.random() - 0.5) * spread, 8, (Math.random() - 0.5) * 20, 20, {
        color: ['#f2c14e', '#e9b949', '#f7d774'][i % 3],
      });
    }
  }

  /** A gentle rain of water from above, for the sand demo scene. */
  rainWater(x, spread, amount = 5) {
    for (let i = 0; i < amount; i++) {
      this.spawn('water', x + (Math.random() - 0.5) * spread, 8, (Math.random() - 0.5) * 30, 30, {
        color: ['#4dabf7', '#74c0fc', '#339af0'][i % 3],
      });
    }
  }

  /** Spray water: fast droplets that arc and splash. */
  sprayWater(x, y, amount = 4) {
    for (let i = 0; i < amount; i++) {
      this.spawn('water', x + (Math.random() - 0.5) * 10, y, (Math.random() - 0.5) * 120, 40 + Math.random() * 90, {
        color: ['#4dabf7', '#74c0fc', '#339af0'][i % 3],
      });
    }
  }

  update(dt) {
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3.2);
    // Shockwave rings expand at their own speed once their delay runs
    // out, and fade with their life; a ring that has not started yet
    // just waits, invisible.
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (ring.delay > 0) {
        ring.delay -= dt;
        continue;
      }
      ring.life -= dt;
      ring.r += ring.speed * dt;
      if (ring.life <= 0) this.rings.splice(i, 1);
    }
    const ground = WORLD.groundTop;
    const bodies = this.engine ? this.engine.bodies : [];
    const windy = this.engine && this.engine.windZones && this.engine.windZones.length > 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      // Fans push light particles sideways: sand drifts, water sprays bend.
      if (windy) {
        const w = this.engine.windAt(p.x, p.y);
        const k = p.type === 'flame' || p.type === 'dust' || p.type === 'smoke' ? 1.1 : 0.7;
        p.vx += w.x * dt * k;
        p.vy += w.y * dt * k * 0.5;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // Safety net: even a fan at point-blank range must not fling a grain
      // through a wall in a single step.
      const pSpeed = Math.hypot(p.vx, p.vy);
      if (pSpeed > 1200) {
        p.vx *= 1200 / pSpeed;
        p.vy *= 1200 / pSpeed;
      }
      // Sand and debris settle into piles that linger; water keeps sliding.
      if (p.y + p.size >= ground) {
        p.y = ground - p.size;
        if (p.type === 'sand' || p.type === 'debris') {
          p.vy = 0;
          p.vx *= 0.6;
        } else if (p.type === 'water') {
          p.vy = -p.vy * 0.25;
          p.vx *= 0.85;
          if (Math.abs(p.vy) < 30) p.vy = 0;
        } else {
          p.vy = 0;
        }
      }
      // Resting sand grains nudge sideways off each other into little piles.
      if ((p.type === 'sand' || p.type === 'debris') && p.vy === 0) {
        p.vx *= 0.9;
      }
      // Cheap collision with bodies: bounce off circles, land on boxes.
      for (const b of bodies) {
        if (b.dead) continue;
        if (b.shape === 'circle') {
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d > 0 && d < b.r + p.size) {
            const nx = dx / d;
            const ny = dy / d;
            p.x = b.x + nx * (b.r + p.size);
            p.y = b.y + ny * (b.r + p.size);
            if (p.type === 'sand' || p.type === 'debris') {
              p.vx *= 0.5;
              p.vy = 0;
            } else {
              const dot = p.vx * nx + p.vy * ny;
              p.vx -= 2 * dot * nx;
              p.vy -= 2 * dot * ny;
              p.vx *= 0.7;
              p.vy *= 0.7;
            }
          }
        } else if (Math.abs(p.x - b.x) < b.w / 2 + p.size) {
          // Landing on a box top (ignoring rotation, good enough for grains).
          // Swept test: a fast grain falls ~18 px a step, wider than the
          // window a plain position test leaves open, so a plain test lets
          // grains tunnel through thin tops and pile up on the ground
          // instead. Catch a grain if it crossed the top surface this frame.
          const top = b.y - b.h / 2;
          const prevBottom = p.y - p.vy * dt + p.size;
          if (p.vy > 0 && prevBottom <= top + 1 && p.y + p.size >= top && p.y < b.y + b.h / 2) {
            p.y = top - p.size;
            if (p.type === 'sand' || p.type === 'debris') {
              p.vy = 0;
              p.vx *= 0.6;
            } else {
              p.vy = -p.vy * 0.3;
              p.vx += (Math.random() - 0.5) * 60;
            }
          }
        }
      }
      if (p.x < 0) { p.x = 0; p.vx = Math.abs(p.vx) * 0.5; }
      if (p.x > WORLD.width) { p.x = WORLD.width; p.vx = -Math.abs(p.vx) * 0.5; }
    }
  }
}
