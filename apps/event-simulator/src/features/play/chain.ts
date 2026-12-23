import { canStartOver, type JourneyStep } from "@/model/journey";

/**
 * People as a Markov chain. Its states are the door they come from, 0, then
 * the steps of the product, 1 to `steps`, then away, then left for good.
 */
export const DOOR = 0;
export const awayOf = (steps: number) => steps + 1;
export const leftOf = (steps: number) => steps + 2;

export interface Edge {
  from: number;
  to: number;
  chance: number;
}

interface Daily {
  /** Chance that a person who has not left comes on a day. */
  comes: number;
  /** Chance that a person leaves for good on a day. */
  leaves: number;
}

/** Every arrow after the door. Those that go out of a state add up to 1. */
export function chances(
  journey: JourneyStep[],
  { comes, leaves }: Daily,
): Edge[] {
  const steps = journey.length;
  const away = awayOf(steps);
  const edges: Edge[] = [
    { from: away, to: 1, chance: (1 - leaves) * comes },
    { from: away, to: away, chance: (1 - leaves) * (1 - comes) },
    { from: away, to: leftOf(steps), chance: leaves },
  ];
  journey.forEach(({ again, next, back }, i) => {
    const from = i + 1;
    // Nothing follows the last step.
    const goesOn = from < steps ? next : 0;
    const restarts = canStartOver(i) ? back : 0;
    edges.push({ from, to: from, chance: again });
    edges.push({
      from,
      to: away,
      chance: Math.max(0, (1 - again) * (1 - goesOn - restarts)),
    });
    if (canStartOver(i)) {
      edges.push({ from, to: 2, chance: (1 - again) * restarts });
    }
    if (from < steps) {
      edges.push({ from, to: from + 1, chance: (1 - again) * goesOn });
    }
  });
  return edges;
}

/**
 * The next state for who wants to go to `goal`, one arrow at a time.
 * `startsOver`: in the same session, back to the second step.
 */
export function nextOnTheWay(
  from: number,
  goal: number,
  steps: number,
  startsOver: boolean,
) {
  const away = awayOf(steps);
  if (startsOver && goal === 2 && from > 2 && from < away) return goal;
  if (from === goal) return goal;
  if (from === DOOR) return 1;
  if (from === away) return goal === leftOf(steps) ? goal : 1;
  if (from < away) return goal > from && goal < away ? from + 1 : away;
  // Only when the reader goes back in time.
  return away;
}

/** A place where people stand: a circle, or a wider one for the crowd. */
export interface State {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

/** A Bézier curve: where it starts, its two handles, where it ends. */
export type Curve = [number, number][];

export const HEIGHT = 326;
const STEP_Y = 118;
const HOME_Y = 250;

/** Where everything stands, for a scene of this width. */
export function layOut(width: number, steps: number) {
  const narrow = width < 600;
  const doorWidth = narrow ? 34 : 76;
  const radius = Math.min(
    38,
    (width - doorWidth) / (steps * (narrow ? 3 : 3.3)),
  );
  const first = doorWidth + radius;
  const gap =
    steps > 1 ? (width - radius - (narrow ? 2 : 24) - first) / (steps - 1) : 0;
  const circle = (x: number, y: number): State => ({
    x,
    y,
    halfWidth: radius,
    halfHeight: radius,
  });
  const exit = Math.max(26, radius);
  const homeEnd = width - 2 * exit - (narrow ? 56 : 110);
  const homeStart = first - radius;
  const states: State[] = [
    circle(-radius, STEP_Y),
    ...Array.from({ length: steps }, (_, i) => circle(first + i * gap, STEP_Y)),
    {
      x: (homeStart + homeEnd) / 2,
      y: HOME_Y,
      halfWidth: (homeEnd - homeStart) / 2,
      halfHeight: 32,
    },
    {
      x: width - exit - 2,
      y: HOME_Y,
      halfWidth: exit,
      halfHeight: exit,
    },
  ];
  return {
    states,
    curveOf: (from: number, to: number) => curve(states, from, to),
  };
}

function curve(states: State[], from: number, to: number): Curve {
  const a = states[from];
  const b = states[to];
  const away = states.length - 2;
  if (from === to) {
    // Above a step, below home.
    const side = from === away ? 1 : -1;
    // Aside, to leave room for those who start over.
    const aside = from === 2 ? -0.35 : 0.35;
    const x = a.x + a.halfWidth * (from === away ? 0.45 : aside);
    const spread = Math.min(12, a.halfWidth * 0.5);
    const y = from === away ? a.y + a.halfHeight : a.y - a.halfHeight * 0.92;
    return [
      [x - spread, y],
      [x - spread * 2.4, y + side * 40],
      [x + spread * 2.4, y + side * 40],
      [x + spread, y],
    ];
  }
  // Start over: above everything, higher when it comes from further.
  if (to === 2 && from > 2 && from < away) {
    const top = a.y - a.halfHeight * 0.9;
    const high = top - 44 - 20 * (from - 3);
    const start = a.x - a.halfWidth * 0.4;
    const end = b.x + b.halfWidth * 0.4;
    return [
      [start, top],
      [start - 14, high],
      [end + 14, high],
      [end, top],
    ];
  }
  const middle = (from: [number, number], to: [number, number]): Curve => [
    from,
    [from[0] + (to[0] - from[0]) / 3, from[1] + (to[1] - from[1]) / 3],
    [to[0] - (to[0] - from[0]) / 3, to[1] - (to[1] - from[1]) / 3],
    to,
  ];
  // Side by side: the door, the next step, the exit.
  if (a.y === b.y) {
    return middle([a.x + a.halfWidth, a.y], [b.x - b.halfWidth, b.y]);
  }
  // Up again, on the left of the way down.
  if (from === away) {
    const x = b.x - b.halfWidth * 0.6;
    return middle([x, a.y - a.halfHeight], [x, b.y + b.halfHeight * 0.85]);
  }
  // Down, straight when home is below, or bending towards its end.
  const start: [number, number] = [
    a.x + a.halfWidth * 0.35,
    a.y + a.halfHeight * 0.95,
  ];
  const landing = Math.min(start[0], b.x + b.halfWidth - 14);
  const end: [number, number] = [landing, b.y - b.halfHeight];
  return [
    start,
    [start[0], start[1] + (end[1] - start[1]) * 0.5],
    [end[0], start[1] + (end[1] - start[1]) * 0.6],
    end,
  ];
}

export function pointAt([a, b, c, d]: Curve, time: number): [number, number] {
  const left = 1 - time;
  const at = (axis: 0 | 1) =>
    left ** 3 * a[axis] +
    3 * left ** 2 * time * b[axis] +
    3 * left * time ** 2 * c[axis] +
    time ** 3 * d[axis];
  return [at(0), at(1)];
}

export const toPath = ([a, b, c, d]: Curve) => `M${a} C${b} ${c} ${d}`;
