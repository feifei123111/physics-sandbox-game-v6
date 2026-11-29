// Boom Blocks — a small seedable random number generator.
// Demo scenes run on a fixed seed so every screenshot is reproducible:
// same seed, same tower, same collapse, frame for frame.
// v4: the headless rescue probes also run on these streams (seed 41),
// which is what makes their star measurements exact, not sampled.
// v6: untouched — the new castle-blast scene runs on seed 67 of this
// same stream, so its money frame is just as reproducible.

/** mulberry32: a tiny, fast PRNG with a decent distribution for games. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A friendly wrapper around a seeded stream, with game-shaped helpers. */
export class Rng {
  constructor(seed = 20261129) {
    this.next = mulberry32(seed);
    this.seed = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  float() {
    return this.next();
  }

  /** Uniform float in [min, max). */
  range(min, max) {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  /** Pick one element of an array at random. */
  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }

  /** Pick with weights: heavier entries win more often. Used where a scene
   * wants a favourite colour with the odd surprise (castle flags). */
  weighted(list, weights) {
    let total = 0;
    for (const w of weights) total += w;
    let roll = this.next() * total;
    for (let i = 0; i < list.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /** True with the given probability (0..1). */
  chance(p) {
    return this.next() < p;
  }

  /** A random angle in radians, for scattering debris. */
  angle() {
    return this.next() * Math.PI * 2;
  }

  /** A small random nudge in [-amount, amount], for imperfect stacks. */
  jitter(amount) {
    return (this.next() * 2 - 1) * amount;
  }

  /** A shuffled copy of the list, so a scene can deal items in random order. */
  shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /** n distinct elements, drawn without replacement (fewer if the list is short). */
  sample(list, n) {
    return this.shuffle(list).slice(0, Math.min(n, list.length));
  }

  /** Fresh stream derived from this one, so sub-builders stay deterministic.
   * The salt mixes into the seed with the golden-ratio constant, so forks
   * of the same parent never fall into lockstep with each other. */
  fork(salt) {
    return new Rng((this.seed ^ Math.imul(salt + 1, 2654435761)) >>> 0);
  }
}
