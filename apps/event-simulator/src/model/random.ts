export type Random = () => number;

/** One number between 0 and 1, always the same for a seed. */
export const chance = (seed: number) => seededRandom(seed)();

/** The same seed gives the same numbers between 0 and 1 (mulberry32). */
export function seededRandom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Marsaglia and Tsang's method. */
function gamma(shape: number, random: Random): number {
  if (shape < 1) {
    return gamma(shape + 1, random) * positive(random) ** (1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x =
      Math.sqrt(-2 * Math.log(positive(random))) *
      Math.cos(2 * Math.PI * random());
    const v = (1 + c * x) ** 3;
    if (
      v > 0 &&
      Math.log(positive(random)) < 0.5 * x * x + d - d * v + d * Math.log(v)
    ) {
      return d * v;
    }
  }
}

/** Never 0, so that its logarithm exists. */
export const positive = (random: Random) => 1 - random();

export function beta(a: number, b: number, random: Random): number {
  const x = gamma(a, random);
  const y = gamma(b, random);
  // Both vanish when a and b are tiny: the draw is then all or nothing.
  return x + y > 0 ? x / (x + y) : Number(random() < a / (a + b));
}

/** How many of many unlikely things happen, when `mean` are expected. */
export function poisson(mean: number, random: Random): number {
  // The time between two of them is exponential: count those before 1.
  let count = -1;
  for (let time = 0; time <= mean; count++) time -= Math.log(positive(random));
  return Math.max(0, count);
}
