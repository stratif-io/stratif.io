import { expect, it } from "vitest";
import { readLog } from "../log";
import { stopAt, stopsOf } from "../stops";

const AWAY = 4;

const at = (step: number, time: number) => ({ step, time });

it("writes one line per event, and one per silence", () => {
  // They come on day 2, twice, then again on day 5. Day 6 is silent.
  const twice = [[at(0, 10), at(1, 20)], [at(0, 90)]];
  const life = [[], [], twice, [], [], [[at(0, 40)]], []];
  expect(readLog(life, 6)).toEqual([
    { day: 2, session: 1, step: 0, time: 10 },
    { day: 2, session: 1, step: 1, time: 20 },
    { day: 2, session: 2, step: 0, time: 90 },
    { day: 3, silent: 2 },
    { day: 5, session: 3, step: 0, time: 40 },
    { day: 6, silent: 1 },
  ]);
});

it("knows nothing of someone before their first event", () => {
  expect(readLog([[], [], [[at(0, 10)]]], 1)).toEqual([]);
});

it("counts the events done at each stop, even those not shown", () => {
  // Five swipes are walked as three.
  expect(stopsOf([[0, 1, 1, 1, 1, 1], [0]], AWAY)).toEqual([
    { state: AWAY, done: 0 },
    { state: 1, done: 1 },
    { state: 2, done: 2 },
    { state: 2, done: 3 },
    { state: 2, done: 6 },
    { state: AWAY, done: 6 },
    { state: 1, done: 7 },
  ]);
});

it("starts the day at home, and ends it there", () => {
  expect(stopAt(0, 5, 0)).toBeLessThanOrEqual(0);
  expect(stopAt(1, 5, 0)).toBeGreaterThanOrEqual(5);
});
