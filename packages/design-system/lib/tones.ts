/**
 * The colours of the data. Teal is for the whole and for its parts: eight tones
 * from the deepest to the lightest. The values of a property have others.
 */
export type Tone = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** A colour, and the ink that can be read on it. */
export interface Paint {
  fill: string;
  ink: string;
}

const TONES = 8;
const VALUES = 3;
const STEPS = 7;

/** The tone of the part at `rank` (0 for the first) in a list of `count`. */
export function toneAt(rank: number, count: number): Tone {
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

/**
 * The colour of a value among others: the three most common have their own.
 * All the others are grey, and only their names tell them apart.
 */
export function colourAt(rank: number): string {
  const name = rank >= 0 && rank < VALUES ? rank + 1 : "other";
  return `hsl(var(--value-${name}))`;
}

/**
 * The logos by colour. It is near the real one, but can be read on a light and
 * on a dark page, and stays far from teal, which is everything. Red is the one
 * thing to look at: the logos that are red have the grey of the others.
 */
const LOGOS_IN: Record<string, string> = {
  "brand-ink": "apple github instagram medium notion openai tiktok x",
  "brand-blue": "bluesky chrome facebook google linkedin mastodon windows",
  "brand-sky": "bing perplexity safari telegram",
  "brand-orange":
    "brave claude duckduckgo firefox gitlab producthunt reddit stackoverflow ubuntu ycombinator",
  "brand-green": "android whatsapp",
  "value-1": "edge",
  "value-2": "linux slack",
  "value-3": "discord teams",
  "value-other": "gmail opera pinterest vivaldi youtube",
};
const COLOURS = new Map<string, string>(
  Object.entries(LOGOS_IN).flatMap(([name, logos]) =>
    logos
      .split(" ")
      .map((logo) => [`logos/${logo}`, `hsl(var(--${name}))`] as const),
  ),
);

/** The colour of a value that has a logo. A flag gives none: most are blue or red. */
export const colourOf = (icon = ""): string | undefined => COLOURS.get(icon);

/** How much is left of a colour each time it comes back, and at the very least. */
const [EACH, LAST] = [0.6, 0.3];

/**
 * The colours of some values side by side, where nothing else tells them apart: two phones of the
 * same brand, two values without a colour. One that comes back is lighter each time.
 */
export const distinct = (fills: string[]): string[] =>
  fills.map((fill, i) => {
    const before = fills.slice(0, i).filter((one) => one === fill).length;
    if (!before) return fill;
    const again = fills.filter((one) => one === fill).length - 1;
    const share = Math.max(EACH, LAST ** (1 / again)) ** before;
    return `color-mix(in oklab, ${fill} ${Math.round(100 * share)}%, hsl(var(--background)))`;
  });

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
