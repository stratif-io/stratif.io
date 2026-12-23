import { expect, it } from "vitest";
import { timesOf } from "../times";

const atNoon = Array.from({ length: 24 }, (_, hour) => Number(hour === 12));
const NOON = 12 * 3600;

it("starts sessions at the hours when people come", () => {
  const starts = Array.from(
    { length: 200 },
    (_, seed) => timesOf([[0]], atNoon, seed)[0][0],
  );
  expect(Math.min(...starts)).toBeGreaterThanOrEqual(NOON);
  expect(Math.max(...starts)).toBeLessThan(NOON + 3600);
});

it("goes forward, from one event and one session to the next", () => {
  const times = timesOf([[0, 1, 2], [0, 1], [0]], atNoon, 7).flat();
  expect(times).toHaveLength(6);
  expect(times).toEqual([...times].sort((a, b) => a - b));
});

it("stays in the day, and says the same thing twice", () => {
  const late = Array.from({ length: 24 }, (_, hour) => Number(hour === 23));
  const evening = [Array<number>(500).fill(0)];
  const times = timesOf(evening, late, 3);
  expect(Math.max(...times[0])).toBeLessThan(86_400);
  expect(timesOf(evening, late, 3)).toEqual(times);
});
