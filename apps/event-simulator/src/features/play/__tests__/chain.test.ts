import { describe, expect, it } from "vitest";
import { chances, layOut, nextOnTheWay } from "../chain";

const journey = [
  { event: "Visit", again: 0.5, next: 0.6, back: 0 },
  { event: "Cart", again: 0, next: 0.4, back: 0 },
  { event: "Buy", again: 0.2, next: 0, back: 0.5 },
];
// Three steps: the door is 0, the steps 1 to 3, then away and left.
const AWAY = 4;
const LEFT = 5;

const walk = (from: number, to: number, startsOver = false) => {
  const path = [from];
  while (path[path.length - 1] !== to && path.length < 10) {
    path.push(
      nextOnTheWay(path[path.length - 1], to, journey.length, startsOver),
    );
  }
  return path;
};

describe("the chances of the chain", () => {
  const edges = chances(journey, { comes: 0.3, leaves: 0.1 });

  it.each([1, 2, 3, AWAY])("add up to one out of state %i", (state) => {
    const out = edges.filter(({ from }) => from === state);
    expect(out.reduce((sum, { chance }) => sum + chance, 0)).toBeCloseTo(1);
  });

  it("share what is left after doing a step again", () => {
    const chance = (from: number, to: number) =>
      edges.find((edge) => edge.from === from && edge.to === to)?.chance;
    expect(chance(1, 1)).toBeCloseTo(0.5);
    expect(chance(1, 2)).toBeCloseTo(0.3);
    expect(chance(1, AWAY)).toBeCloseTo(0.2);
  });

  it("let people start over from the second step", () => {
    const back = edges.find(({ from, to }) => from === 3 && to === 2);
    expect(back?.chance).toBeCloseTo(0.4);
  });

  it("only come back when they have not left", () => {
    const back = edges.find(({ from, to }) => from === AWAY && to === 1);
    expect(back?.chance).toBeCloseTo(0.9 * 0.3);
  });
});

describe("the way of a person", () => {
  it("only follows arrows", () => {
    const edges = chances(journey, { comes: 0.3, leaves: 0.1 });
    const paths = [walk(0, 3), walk(3, LEFT), walk(AWAY, 2), walk(3, 1)];
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const arrow = edges.some(
          ({ from, to }) => from === path[i - 1] && to === path[i],
        );
        expect(arrow || path[i - 1] === 0).toBe(true);
      }
    }
  });

  it("starts over without leaving the product", () => {
    expect(walk(3, 2, true)).toEqual([3, 2]);
    expect(walk(3, 2)).toEqual([3, AWAY, 1, 2]);
  });

  it("enters by the first step, and leaves from home", () => {
    expect(walk(0, LEFT)).toEqual([0, 1, AWAY, LEFT]);
  });
});

it.each([343, 715, 900])("keeps every state in %i pixels", (width) => {
  const { states } = layOut(width, 5);
  for (const { x, halfWidth } of states.slice(1)) {
    expect(x - halfWidth).toBeGreaterThanOrEqual(0);
    expect(x + halfWidth).toBeLessThanOrEqual(width);
  }
});
