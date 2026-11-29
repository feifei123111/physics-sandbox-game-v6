// Boom Blocks — the renderer: everything the player sees.
// A bright sky with sun and drifting clouds, a grassy ground strip, soft
// shadows under everything that can fall, and the bodies themselves: rounded
// boxes with a darker edge, wheels with hubs, bombs with a sparking fuse,
// fans with spinning blades and wind streaks, golden targets with a star.
// Nothing here loads a file; it is all canvas.
// v6: the renderer also owns the game feel. Impacts reported by the
// engine (through main.js) land here as three marks on the bodies near
// the hit: a white hit flash that lives for two frames, a squash stamp
// that springs back through a stretch, and — when the score moves — a
// floating points label that rises off the impact point. Blasts draw
// their shockwave rings here too. All of it is paint: the renderer reads
// body positions and writes nothing the physics can see.

import { WORLD, PALETTE, THEMES, JUICE } from './config.js';

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amount));
  return `rgb(${r},${g},${b})`;
}

/** A constraint anchor point in world space (mirrors the engine's math). */
function anchorPoint(body, lx, ly) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return { x: body.x + lx * cos - ly * sin, y: body.y + lx * sin + ly * cos };
}

/** A five-pointed star path, for the target faces. */
function starPath(ctx, cx, cy, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.time = 0;
    this.shakeMag = 0;
    // The active backdrop theme (v4): a name from THEMES in config.js.
    this.themeName = 'default';
    // Game feel (v6), all keyed by body id and all purely cosmetic:
    // flashMarks counts down the frames a hit body stays white;
    // squash holds a body's deformation spring ({s, v} — s is the
    // stamped squash, negative for a flatten, and the spring throws it
    // back through zero into a stretch before it settles);
    // floatTexts are the score labels rising off impact points.
    this.flashMarks = new Map();
    this.squash = new Map();
    this.floatTexts = [];
  }

  /** Switch the backdrop theme; unknown names fall back to the default. */
  setTheme(name) {
    this.themeName = THEMES[name] ? name : 'default';
  }

  get theme() {
    return THEMES[this.themeName] || THEMES.default;
  }

  /** Kick the camera: the world (not the sky) jumps by up to `mag` px and
   * settles over the next few frames. Big kicks win over small ones. */
  shake(mag) {
    this.shakeMag = Math.min(14, Math.max(this.shakeMag, mag));
  }

  /** An impact happened at (x, y) with this strength (0..1): stamp the
   * feel onto every loose body it touched. A flash for two frames and a
   * squash scaled by the strength — the harder the hit, the flatter the
   * body in the frame that catches it. Called from main.js's onImpact
   * hook, which the engine fires from inside its solver; this only
   * records marks, so it is safe mid-step, and in screenshot mode the
   * marks from a scene's last frames are still up for the single draw. */
  impact(x, y, strength, bodies) {
    const reach = JUICE.impactRadius;
    for (const b of bodies) {
      if (b.dead || b.isStatic) continue;
      const half = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      if (Math.hypot(b.x - x, b.y - y) > reach + half) continue;
      this.flashMarks.set(b.id, JUICE.flashFrames);
      const entry = this.squash.get(b.id) || { s: 0, v: 0 };
      entry.s = Math.min(entry.s, -JUICE.squashMax * strength);
      this.squash.set(b.id, entry);
    }
  }

  /** A score label to float up from (x, y): "+120" and its kin. The text
   * is whatever the score actually paid — main.js passes the real delta. */
  floatText(x, y, text) {
    this.floatTexts.push({ x, y, text, age: 0 });
    if (this.floatTexts.length > 12) this.floatTexts.shift();
  }

  /** Age the feel marks by one rendered frame. Runs at the END of draw,
   * so a mark stamped during a step is always painted once at full
   * strength before it starts to fade — that is what lets a single
   * screenshot frame catch a flash at its brightest. */
  ageJuice() {
    for (const [id, left] of this.flashMarks) {
      if (left <= 1) this.flashMarks.delete(id);
      else this.flashMarks.set(id, left - 1);
    }
    const dt = 1 / 60;
    for (const [id, entry] of this.squash) {
      // A stiff, under-damped spring: snap back fast, overshoot into a
      // stretch, wobble once, settle. K and D picked by eye, not physics.
      entry.v += (-entry.s * 260 - entry.v * 11) * dt;
      entry.s += entry.v * dt;
      if (Math.abs(entry.s) < 0.004 && Math.abs(entry.v) < 0.04) this.squash.delete(id);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      this.floatTexts[i].age += dt;
      if (this.floatTexts[i].age > JUICE.floatLife) this.floatTexts.splice(i, 1);
    }
  }

  draw(engine, particles) {
    const ctx = this.ctx;
    const { width, height } = WORLD;
    const theme = this.theme;
    this.time += 1 / 60;

    // Sky, in the theme's colours.
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.75, theme.skyBottom);
    sky.addColorStop(1, theme.horizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Sun with a soft halo.
    const sunX = 1120;
    const sunY = 96;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 120);
    halo.addColorStop(0, 'rgba(255, 217, 59, 0.55)');
    halo.addColorStop(1, 'rgba(255, 217, 59, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 120, sunY - 120, 240, 240);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 42, 0, Math.PI * 2);
    ctx.fill();

    // Slow-drifting clouds.
    ctx.fillStyle = PALETTE.cloud;
    for (const [baseX, y, scale] of [[180, 110, 1], [520, 70, 0.8], [860, 150, 1.15]]) {
      const x = ((baseX + this.time * 6) % (width + 320)) - 160;
      ctx.beginPath();
      ctx.arc(x, y, 30 * scale, 0, Math.PI * 2);
      ctx.arc(x + 34 * scale, y - 12 * scale, 26 * scale, 0, Math.PI * 2);
      ctx.arc(x + 68 * scale, y, 30 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layered ridges on the horizon (v4): two sine-built hill lines, far
    // one paler, so the flat sky gains depth. Fixed shapes — a screenshot
    // today matches one taken tomorrow.
    this.ridge(theme.ridgeFar, 96, 0.004, 1.7, 0.011, 23);
    this.ridge(theme.ridgeNear, 52, 0.006, 0.4, 0.017, 11);

    // Sky-level dressing, per theme: a builder's crane and skyline for
    // Demolition, fairground bunting for Bullseye and Basket Toss.
    if (theme.decor === 'crane') this.drawCrane();
    else if (theme.decor === 'bunting') this.drawBunting();

    // Screen shake: the world layer (ground, bodies, particles, flash)
    // is offset by a decaying random kick; the sky stays put so the
    // horizon judders against it, which reads as impact.
    ctx.save();
    if (this.shakeMag > 0.15) {
      const m = this.shakeMag;
      ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
      this.shakeMag *= 0.87;
    } else {
      this.shakeMag = 0;
    }

    // Ground: grass on top, dirt below.
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, WORLD.groundTop, width, 22);
    ctx.fillStyle = PALETTE.dirt;
    ctx.fillRect(0, WORLD.groundTop + 22, width, WORLD.groundHeight - 22);
    ctx.fillStyle = PALETTE.dirtDark;
    for (let x = 40; x < width; x += 110) {
      ctx.beginPath();
      ctx.ellipse(x, WORLD.groundTop + 42, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // A soft dotted path across the grass, for a lived-in look.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let x = 60; x < width; x += 90) {
      ctx.beginPath();
      ctx.arc(x, WORLD.groundTop + 10, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // The Bridge Test theme runs a river through the cliff gap (the gap
    // spans x 480–800 in the fixed challenge geometry; the centre pier
    // stands in it). Drawn over the ground strip, under the bodies.
    if (theme.decor === 'river') this.drawRiver();

    // Soft shadows: one ellipse on the grass under each loose body, fading
    // as the body climbs, so height reads at a glance.
    for (const body of engine.bodies) {
      if (body.dead || body.isStatic) continue;
      let lowest;
      let half;
      if (body.shape === 'circle') {
        lowest = body.y + body.r;
        half = body.r;
      } else {
        lowest = body.y + Math.max(body.w, body.h) / 2;
        half = body.w / 2;
      }
      const heightAbove = Math.max(0, WORLD.groundTop - lowest);
      const alpha = 0.2 * Math.max(0, 1 - heightAbove / 700);
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(20, 40, 20, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(body.x, WORLD.groundTop + 10, Math.max(10, half * 0.95), 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wrecking-ball chains: a dashed steel line from the anchor to the
    // ball, drawn under the bodies so the ball caps its end.
    for (const c of engine.constraints || []) {
      const kinds = [c.a.kind, c.b.kind];
      if (!kinds.includes('wreck') && !kinds.includes('anchor')) continue;
      if (c.a.dead || c.b.dead) continue;
      const pa = anchorPoint(c.a, c.ax, c.ay);
      const pb = anchorPoint(c.b, c.bx, c.by);
      ctx.strokeStyle = 'rgba(52, 58, 64, 0.85)';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Bodies. A squashed body is drawn scaled about its own centre —
    // wider and flatter under a hit (s < 0), taller and thinner in the
    // spring's overshoot (s > 0) — and a freshly hit body gets its white
    // flash silhouette over the top, same shape, no detail.
    for (const body of engine.bodies) {
      if (body.dead) continue;
      ctx.save();
      ctx.translate(body.x, body.y);
      ctx.rotate(body.angle);
      const sq = this.squash.get(body.id);
      if (sq) ctx.scale(1 - sq.s, 1 + sq.s);
      if (body.shape === 'circle') this.drawCircle(ctx, body);
      else this.drawBox(ctx, body);
      if (this.flashMarks.has(body.id)) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        if (body.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, body.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          roundedRect(ctx, -body.w / 2, -body.h / 2, body.w, body.h, Math.min(8, body.h / 2));
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Wind streaks: short dashes streaming out of each fan, so the wind
    // is visible even before it moves anything.
    for (const zone of engine.windZones || []) {
      ctx.strokeStyle = PALETTE.wind;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const travel = (this.time * 110 + k * 80) % 250;
        const x = zone.x + zone.dir * (40 + travel);
        const y = zone.y - 40 + k * 26;
        const fade = 0.55 * (1 - travel / 250);
        ctx.globalAlpha = Math.max(0, fade);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + zone.dir * 30, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Particles.
    for (const p of particles.list) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = p.type === 'flame' ? alpha : Math.min(1, alpha + 0.35);
      ctx.fillStyle = p.color;
      if (p.type === 'water') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;

    // Blast flash: a fading ring and glow at the last explosion.
    if (particles.flash > 0) {
      const f = particles.flash;
      const glow = ctx.createRadialGradient(
        particles.flashX, particles.flashY, 4,
        particles.flashX, particles.flashY, 190 * f + 40,
      );
      glow.addColorStop(0, `rgba(255, 214, 64, ${0.55 * f})`);
      glow.addColorStop(1, 'rgba(255, 146, 43, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(particles.flashX - 240, particles.flashY - 240, 480, 480);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * f})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(particles.flashX, particles.flashY, 60 + (1 - f) * 150, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shockwave rings (v6): the blast's pressure front, still expanding
    // after the flash has peaked. Each ring strokes in its own hue with
    // an alpha and weight that die with its life, so a frame caught
    // early shows a hard white circle and a frame caught late a soft
    // orange ghost. Rings that are still in their delay do not draw.
    for (const ring of particles.rings || []) {
      if (ring.delay > 0) continue;
      const a = Math.max(0, ring.life / ring.maxLife);
      ctx.strokeStyle = `rgba(${ring.hue}, ${(0.8 * a).toFixed(3)})`;
      ctx.lineWidth = 2 + 4 * a;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Floating score text (v6): the points an impact just earned, rising
    // off the spot and fading. Bold gold with a dark outline so it reads
    // over sky, blocks and blast glow alike.
    if (this.floatTexts.length > 0) {
      ctx.font = '900 22px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      for (const ft of this.floatTexts) {
        const t = ft.age / JUICE.floatLife;
        const alpha = Math.max(0, 1 - t * t);
        const y = ft.y - t * JUICE.floatRise;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(52, 58, 64, 0.9)';
        ctx.strokeText(ft.text, ft.x, y);
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(ft.text, ft.x, y);
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // The feel marks age only once everything has been painted with them.
    this.ageJuice();
  }

  /** One horizon ridge: a filled sine-sum silhouette sitting on the
   * ground line. Pure function of x — no time, no randomness. */
  ridge(color, amp, f1, p1, f2, a2) {
    const ctx = this.ctx;
    const base = WORLD.groundTop;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= WORLD.width; x += 16) {
      const y = base - (amp * 0.45 + amp * 0.35 * Math.sin(x * f1 + p1) + a2 * Math.sin(x * f2 + p1 * 2));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WORLD.width, base);
    ctx.closePath();
    ctx.fill();
  }

  /** Demolition dressing: a tower crane on the left, a low skyline on the
   * right, both flat silhouettes behind the playfield. */
  drawCrane() {
    const ctx = this.ctx;
    const base = WORLD.groundTop;
    ctx.fillStyle = this.theme.ridgeNear;
    ctx.globalAlpha = 0.5;
    for (const [x, w, h] of [[990, 70, 120], [1075, 54, 84], [1145, 84, 148], [1240, 40, 96]]) {
      ctx.fillRect(x, base - h, w, h);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PALETTE.crane;
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(150, base);
    ctx.lineTo(150, 208);
    ctx.moveTo(66, 208);
    ctx.lineTo(368, 208);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(150, 208);
    ctx.lineTo(330, 262);
    ctx.moveTo(150, 208);
    ctx.lineTo(84, 252);
    ctx.moveTo(322, 208);
    ctx.lineTo(322, 318);
    ctx.stroke();
    ctx.fillStyle = PALETTE.crane;
    ctx.fillRect(313, 318, 18, 22);
  }

  /** Fairground dressing: two strings of triangle bunting across the top. */
  drawBunting() {
    const ctx = this.ctx;
    const strings = [
      { x0: 24, y0: 46, cx: 330, cy: 128, x1: 646, y1: 52 },
      { x0: 634, y0: 52, cx: 950, cy: 128, x1: 1256, y1: 46 },
    ];
    ctx.strokeStyle = 'rgba(52, 58, 64, 0.45)';
    ctx.lineWidth = 2;
    for (const s of strings) {
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.quadraticCurveTo(s.cx, s.cy, s.x1, s.y1);
      ctx.stroke();
      const steps = 11;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const x = mt * mt * s.x0 + 2 * mt * t * s.cx + t * t * s.x1;
        const y = mt * mt * s.y0 + 2 * mt * t * s.cy + t * t * s.y1;
        // Tangent of the curve, so each flag hangs square to the string.
        const dx = 2 * mt * (s.cx - s.x0) + 2 * t * (s.x1 - s.cx);
        const dy = 2 * mt * (s.cy - s.y0) + 2 * t * (s.y1 - s.cy);
        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;
        ctx.fillStyle = PALETTE.box[i % PALETTE.box.length];
        ctx.beginPath();
        ctx.moveTo(x - nx * 10, y - ny * 10);
        ctx.lineTo(x + nx * 10, y + ny * 10);
        ctx.lineTo(x - ny * 26, y + nx * 26);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  /** Bridge dressing: the river in the cliff gap, wavy surface and a few
   * drifting sparkle dashes. */
  drawRiver() {
    const ctx = this.ctx;
    const x0 = 476;
    const x1 = 804;
    const top = WORLD.groundTop + 2;
    ctx.fillStyle = PALETTE.river;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(x0, top + 2 * Math.sin(x0 * 0.05 + this.time * 2));
    for (let x = x0; x <= x1; x += 14) {
      ctx.lineTo(x, top + 2 * Math.sin(x * 0.05 + this.time * 2));
    }
    ctx.lineTo(x1, WORLD.groundTop + 30);
    ctx.lineTo(x0, WORLD.groundTop + 30);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let k = 0; k < 5; k++) {
      const x = x0 + 24 + ((k * 67 + this.time * 26) % (x1 - x0 - 60));
      const y = top + 8 + (k % 3) * 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 16, y);
      ctx.stroke();
    }
  }

  drawBox(ctx, body) {
    const hw = body.w / 2;
    const hh = body.h / 2;
    roundedRect(ctx, -hw, -hh, body.w, body.h, Math.min(8, hh));
    ctx.fillStyle = body.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = shade(body.color, -48);
    ctx.stroke();
    // A lighter top edge, like sun hitting the block.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    roundedRect(ctx, -hw + 3, -hh + 3, body.w - 6, Math.max(4, body.h * 0.22), 5);
    ctx.fill();
    if (body.kind === 'plank') {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw + 8, 0);
      ctx.lineTo(hw - 8, 0);
      ctx.stroke();
    }
    if (body.kind === 'anchor') {
      // A bolt through the middle, so the anchor reads as fixed steel.
      ctx.fillStyle = '#ced4da';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-3.5, 0);
      ctx.lineTo(3.5, 0);
      ctx.stroke();
    }
    if (body.kind === 'car-body') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      roundedRect(ctx, -hw + 10, -hh + 6, body.w - 20, body.h * 0.4, 4);
      ctx.fill();
    }
    if (body.kind === 'fan') {
      // Housing ring and three spinning blades, plus a chevron showing
      // which way the wind blows.
      ctx.strokeStyle = PALETTE.fanAccent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, hw - 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.fanBlade;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = this.time * 7 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (hw - 10), Math.sin(a) * (hw - 10));
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.fanAccent;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      const dir = body.dir || 1;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(dir * (hw - 2), 0);
      ctx.lineTo(dir * (hw - 12), -6);
      ctx.lineTo(dir * (hw - 12), 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawCircle(ctx, body) {
    ctx.beginPath();
    ctx.arc(0, 0, body.r, 0, Math.PI * 2);
    ctx.fillStyle = body.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = shade(body.color, -48);
    ctx.stroke();
    if (body.kind === 'wheel') {
      // Hub and spokes so rolling is visible.
      ctx.fillStyle = PALETTE.wheelHub;
      ctx.beginPath();
      ctx.arc(0, 0, body.r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * body.r * 0.4, Math.sin(a) * body.r * 0.4);
        ctx.lineTo(Math.cos(a) * body.r * 0.85, Math.sin(a) * body.r * 0.85);
        ctx.stroke();
      }
    } else if (body.kind === 'bomb') {
      // Fuse sticking out of the top, with a spark that flickers.
      ctx.strokeStyle = PALETTE.fuse;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -body.r + 2);
      ctx.quadraticCurveTo(8, -body.r - 12, 16, -body.r - 10);
      ctx.stroke();
      const flicker = 3 + Math.random() * 4;
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(16, -body.r - 10, flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.3, -body.r * 0.3, body.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'ball') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.3, -body.r * 0.35, body.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'target') {
      // A dark star on the gold face, so targets read as targets.
      starPath(ctx, 0, 0, body.r - 4, body.r * 0.45);
      ctx.fillStyle = PALETTE.targetEdge;
      ctx.fill();
    } else if (body.kind === 'weight') {
      // A steel test weight: dark ring and a flat top highlight.
      ctx.strokeStyle = PALETTE.weightEdge;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, body.r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.3, -body.r * 0.35, body.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'wreck') {
      // The wrecking ball: scuffed steel with a welded ring on top where
      // the chain bites, and a hard specular spot so it reads as metal.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, body.r * 0.66, 0.35, Math.PI * 1.35);
      ctx.stroke();
      ctx.strokeStyle = '#868e96';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -body.r - 2, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.34, -body.r * 0.38, body.r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
