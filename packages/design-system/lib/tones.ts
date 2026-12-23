/**
 * The colours of the data: one hue, eight tones from the deepest to the
 * lightest, and a grey for whatever is put together as "others".
 */
export type Tone = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | "other";

/** A colour, and the ink that can be read on it. */
export interface Paint {
  fill: string;
  ink: string;
}

const TONES = 8;
const STEPS = 7;

/** The tone of the value at `rank` (0 for the most common) in a list of `count`. */
export function toneAt(rank: number, count: number): Tone {
  if (rank < 0) return "other";
  const last = TONES - 1;
  const step =
    count > TONES
      ? Math.min(rank, last)
      : Math.round((rank * last) / Math.max(1, count - 1));
  return (step + 1) as Tone;
}

export function tone(name: Tone): Paint {
  return {
    fill: `hsl(var(--tone-${name}))`,
    ink: `hsl(var(--on-tone-${name}))`,
  };
}

/** The colour of a share between 0 and 1: the higher, the further from the ground. */
export function heat(share: number): Paint {
  const at = Math.min(1, Math.max(0, share)) * STEPS;
  const step = Math.min(STEPS - 1, Math.floor(at));
  const mix = Math.round((at - step) * 100);
  return {
    fill: `color-mix(in oklab, hsl(var(--heat-${step + 1})) ${mix}%, hsl(var(--heat-${step})))`,
    ink: `hsl(var(--on-heat-${Math.round(at)}))`,
  };
}
