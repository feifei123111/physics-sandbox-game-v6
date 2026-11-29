// Boom Blocks — pointer and keyboard input.
// Click to spawn, hold to pour sand or spray water, grab a body to drag it
// and fling it, erase with the eraser, place a fan (click a fan to flip it).
// Space sets off every bomb; C clears the field; keys 1–9 and 0 switch
// tools (0 is the wrecking ball), T toggles slow motion, M toggles sound.
// Spawns go through the challenge manager first, so a challenge's inventory
// (bombs, balls, planks) is real.
// v6: input is unchanged — the feel pass listens to the engine's impact
// reports downstream of everything this file does.

import { WORLD } from './config.js';
import { Rng } from './random.js';
import { makeBox, makeBall, makePlank, makeWheel, makeBomb, makeFan, fanZone } from './body-factory.js';
import { buildWreckingBall } from './scene-builder.js';

const TOOL_KEYS = ['box', 'ball', 'plank', 'wheel', 'bomb', 'sand', 'water', 'eraser', 'fan', 'wreck'];

export class InputHandler {
  constructor(canvas, engine, particles, toolbar, actions) {
    this.canvas = canvas;
    this.engine = engine;
    this.particles = particles;
    this.toolbar = toolbar;
    this.actions = actions;
    this.rng = new Rng((Math.random() * 1e9) >>> 0);
    this.pointer = { x: 0, y: 0, down: false };
    this.dragged = null;
    this.dragOffset = { x: 0, y: 0 };
    this.lastPointer = { x: 0, y: 0 };
    this.pointerVel = { x: 0, y: 0 };
    this.bind();
  }

  /** Canvas coordinates from a pointer event (the canvas is scaled by CSS). */
  toWorld(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((event.clientY - rect.top) / rect.height) * WORLD.height,
    };
  }

  /** The fan under the pointer, if any (fans are static, bodyAt skips them). */
  fanAt(x, y) {
    for (let i = this.engine.bodies.length - 1; i >= 0; i--) {
      const b = this.engine.bodies[i];
      if (b.kind === 'fan' && !b.dead && Math.abs(x - b.x) <= 30 && Math.abs(y - b.y) <= 30) return b;
    }
    return null;
  }

  /** A wrecking-rig part under the pointer (anchors are static, so bodyAt
   * skips them just like fans). */
  rigAt(x, y) {
    for (let i = this.engine.bodies.length - 1; i >= 0; i--) {
      const b = this.engine.bodies[i];
      if ((b.kind === 'anchor' || b.kind === 'wreck') && !b.dead
        && Math.abs(x - b.x) <= 30 && Math.abs(y - b.y) <= 30) return b;
    }
    return null;
  }

  /** Remove a body; a wrecking rig (anchor + ball) is removed as a set,
   * so no half a chain is left dangling. */
  removeBody(hit) {
    if (hit.kind === 'anchor' || hit.kind === 'wreck') {
      const partners = new Set([hit]);
      for (const c of this.engine.constraints) {
        if (c.a === hit) partners.add(c.b);
        if (c.b === hit) partners.add(c.a);
      }
      for (const b of partners) this.engine.remove(b);
      return;
    }
    this.engine.remove(hit);
  }

  bind() {
    this.canvas.addEventListener('pointerdown', (event) => {
      const pos = this.toWorld(event);
      this.pointer = { ...pos, down: true };
      this.lastPointer = pos;
      this.canvas.setPointerCapture(event.pointerId);
      const tool = this.toolbar.tool;
      if (tool === 'sand' || tool === 'water') return; // handled per-frame
      if (tool === 'fan') {
        const fan = this.fanAt(pos.x, pos.y);
        if (fan) {
          // Clicking a fan flips which way it blows.
          fan.dir = -(fan.dir || 1);
          this.engine.flipWindZone(fan.id);
          if (this.actions.onFlipFan) this.actions.onFlipFan(fan);
        } else {
          const fresh = makeFan(pos.x, pos.y, 1);
          if (this.engine.add(fresh)) {
            this.engine.addWindZone(fanZone(fresh));
            if (this.actions.onPlaceFan) this.actions.onPlaceFan(fresh);
          }
        }
        return;
      }
      if (tool === 'wreck') {
        // A whole rig in one click: anchor, ball and the chain between.
        // The anchor goes 130 px above the click so the ball itself hangs
        // where the player pointed, ready to be grabbed and pulled back.
        const [anchor, ball] = buildWreckingBall(this.engine, pos.x, Math.max(40, pos.y - 130));
        if (this.actions.onPlaced) this.actions.onPlaced(ball);
        return;
      }
      if (tool === 'eraser') {
        // Fans are static, so bodyAt skips them: check them first, or a
        // misplaced fan could never be removed.
        const fan = this.fanAt(pos.x, pos.y);
        if (fan) {
          this.engine.remove(fan);
          return;
        }
        const hit = this.engine.bodyAt(pos.x, pos.y) || this.rigAt(pos.x, pos.y);
        if (hit) this.removeBody(hit);
        return;
      }
      // Clicking a bomb sets it off — the fastest way to make a mess.
      const hitBomb = this.engine.bodyAt(pos.x, pos.y);
      if (hitBomb && hitBomb.kind === 'bomb') {
        this.engine.explode(hitBomb.x, hitBomb.y);
        this.engine.remove(hitBomb);
        return;
      }
      // Grab a body first if the pointer lands on one; otherwise spawn.
      const hit = hitBomb;
      if (hit && tool !== 'bomb') {
        this.engine.wake(hit);
        this.dragged = hit;
        this.dragOffset = { x: hit.x - pos.x, y: hit.y - pos.y };
        hit.vx = 0;
        hit.vy = 0;
        hit.angVel = 0;
        return;
      }
      this.spawnAt(tool, pos.x, pos.y);
    });

    this.canvas.addEventListener('pointermove', (event) => {
      const pos = this.toWorld(event);
      this.pointerVel = { x: pos.x - this.lastPointer.x, y: pos.y - this.lastPointer.y };
      this.lastPointer = pos;
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;
      if (!this.pointer.down) return;
      const tool = this.toolbar.tool;
      if (this.dragged) {
        // Drag the body with the pointer; velocity comes from the fling.
        this.dragged.x = pos.x + this.dragOffset.x;
        this.dragged.y = pos.y + this.dragOffset.y;
        this.dragged.vx = this.pointerVel.x * 55;
        this.dragged.vy = this.pointerVel.y * 55;
        this.dragged.angVel *= 0.8;
        return;
      }
      if (tool === 'sand') this.particles.pourSand(pos.x, pos.y, 4);
      else if (tool === 'water') this.particles.sprayWater(pos.x, pos.y, 5);
      else if (tool === 'eraser') {
        const fan = this.fanAt(pos.x, pos.y);
        if (fan) {
          this.engine.remove(fan);
          return;
        }
        const hit = this.engine.bodyAt(pos.x, pos.y) || this.rigAt(pos.x, pos.y);
        if (hit) this.removeBody(hit);
      }
    });

    const release = () => {
      if (this.dragged) {
        // Fling: keep the pointer velocity so a throw actually throws.
        this.dragged.vx = this.pointerVel.x * 55;
        this.dragged.vy = this.pointerVel.y * 55;
        this.dragged = null;
      }
      this.pointer.down = false;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      if (key >= '1' && key <= '9') {
        this.toolbar.select(TOOL_KEYS[Number(key) - 1]);
      } else if (key === '0') {
        this.toolbar.select('wreck');
      } else if (key === ' ') {
        event.preventDefault();
        this.actions.boom();
      } else if (key === 'c') {
        this.actions.clear();
      } else if (key === 't') {
        if (this.actions.toggleSlowmo) this.actions.toggleSlowmo();
      } else if (key === 'm') {
        if (this.actions.toggleMute) this.actions.toggleMute();
      }
    });
  }

  spawnAt(tool, x, y) {
    const rng = this.rng;
    let body = null;
    let kind = tool;
    if (tool === 'box') body = makeBox(x, y, rng);
    else if (tool === 'ball') body = makeBall(x, y, rng);
    else if (tool === 'plank') body = makePlank(x, y, rng.range(-0.5, 0.5), rng);
    else if (tool === 'wheel') body = makeWheel(x, y, rng);
    else if (tool === 'bomb') body = makeBomb(x, y, rng);
    if (!body) return null;
    // Challenges may refuse the spawn (inventory spent): nothing is added.
    if (this.actions.onSpawn && this.actions.onSpawn(kind, body) === false) {
      if (this.actions.onDenied) this.actions.onDenied(kind);
      return null;
    }
    if (this.engine.add(body) && this.actions.onPlaced) this.actions.onPlaced(body);
    return body;
  }

  /** Called every frame while the pointer is held, for continuous tools. */
  tick() {
    if (!this.pointer.down || this.dragged) return;
    const tool = this.toolbar.tool;
    if (tool === 'sand') this.particles.pourSand(this.pointer.x, this.pointer.y, 3);
    else if (tool === 'water') this.particles.sprayWater(this.pointer.x, this.pointer.y, 4);
  }

  /** Detonate the bomb under the pointer, if there is one. */
  detonateAt(x, y) {
    const hit = this.engine.bodyAt(x, y);
    if (hit && hit.kind === 'bomb') {
      this.engine.explode(hit.x, hit.y);
      this.engine.remove(hit);
      return true;
    }
    return false;
  }
}
