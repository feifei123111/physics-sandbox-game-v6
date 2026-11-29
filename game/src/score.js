// Boom Blocks — destruction scoring with a combo multiplier.
// Points come from what the physics actually does: a body knocked far from
// where it started, a body destroyed, a target knocked off its post, and a
// finished challenge. Events landing within 1.5 s of each other chain into a
// combo (up to x8), so a tower coming down in one blast pays far more than
// the same blocks nudged one by one. Times are seconds; the game loop passes
// performance.now() / 1000, the deterministic scenes pass frame / 60.
// v4: scoring is deliberately untouched — the rescue star fix came from
// blast placement, never from paying out differently.
// v6: still untouched. The floating score text in the renderer only
// *displays* what this class pays; no payout changed by a single point.

export class Score {
  constructor() {
    // The session best survives reset(): it is the highest score reached
    // in any single round since the page loaded, shown in the HUD and on
    // the result card so a player always has a number to beat.
    this.sessionBest = 0;
    this.reset();
  }

  reset() {
    this.points = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.lastEventAt = -10;
    // Body ids already paid for (moved or destroyed), so nothing pays twice.
    this.counted = new Set();
    // Start positions, taken when a round begins.
    this.baseline = new Map();
  }

  /** Remember where every body starts; called when a round begins. */
  snapshot(bodies) {
    this.baseline.clear();
    for (const b of bodies) this.baseline.set(b.id, { x: b.x, y: b.y });
  }

  /** Pay for one event, applying the combo multiplier. Returns points gained.
   * The session best is updated here, at the single point every payout
   * flows through, so no scoring path can forget to raise it. */
  _bump(base, now) {
    const chained = now - this.lastEventAt < 1.5;
    this.combo = chained ? Math.min(this.combo + 1, 8) : 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.lastEventAt = now;
    const gained = base * this.combo;
    this.points += gained;
    if (this.points > this.sessionBest) this.sessionBest = this.points;
    return gained;
  }

  /** Scan for bodies knocked away from their start positions. */
  scan(bodies, now, moveDistance = 70) {
    const alive = new Set();
    for (const b of bodies) {
      if (b.dead || b.isStatic) continue;
      alive.add(b.id);
      const start = this.baseline.get(b.id);
      if (!start) {
        // Spawned after the snapshot: its start is wherever it appeared.
        this.baseline.set(b.id, { x: b.x, y: b.y });
        continue;
      }
      if (this.counted.has(b.id)) continue;
      if (Math.hypot(b.x - start.x, b.y - start.y) > moveDistance) {
        this.counted.add(b.id);
        this._bump(10, now);
      }
    }
    // A baseline body that vanished from the world was destroyed: pay once.
    for (const id of this.baseline.keys()) {
      if (!alive.has(id) && !this.counted.has(`d${id}`)) {
        this.counted.add(`d${id}`);
        this._bump(25, now);
      }
    }
  }

  /** A target knocked off its post pays the big prize. */
  noteTarget(now) {
    this._bump(100, now);
  }

  /** A finished challenge pays a bonus scaled by its stars. */
  noteChallengeComplete(stars, now) {
    this._bump(150 * stars, now);
  }

  /** The combo fades once the action stops for 1.5 s. */
  tick(now) {
    if (this.combo > 0 && now - this.lastEventAt > 1.5) this.combo = 0;
  }
}
