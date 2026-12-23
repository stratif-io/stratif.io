import { describe, expect, it } from "vitest";
import {
  journeyOf,
  conversionOf,
  drawSessions,
  readJourney,
  sessionsOn,
  withBack,
  withNext,
  type JourneyStep,
} from "../journey";

const step = (
  event: string,
  next: number,
  again = 0,
  back = 0,
): JourneyStep => ({ event, next, again, back });
const store = [
  step("PageView", 0.5, 0.5),
  step("AddToCart", 0.4),
  step("Purchase", 0),
];
// Lose and play again, half of the time.
const game = [
  step("Open", 0.8),
  step("Play", 1),
  step("Lose", 0.1, 0, 0.5),
  step("Share", 0, 0, 0.5),
];

describe("readJourney", () => {
  it("multiplies the chances of going on", () => {
    expect(readJourney(store).reach).toEqual([1, 0.5, 0.2]);
  });

  it("counts each event as often as it is repeated", () => {
    // Half of the page views lead to another one: two of them per session.
    expect(readJourney(store).events).toEqual([2, 0.5, 0.2]);
  });

  it("gives another try to those who start over", () => {
    // 0.1 on the first try, 0.5 x 0.1 on the second: 0.1 / (1 - 0.5) in all.
    const { reach } = readJourney(game);
    expect(reach[2]).toBeCloseTo(0.8);
    expect(reach[3]).toBeCloseTo(0.16);
    expect(conversionOf(game)).toBeCloseTo(0.16);
  });
});

describe("drawSessions", () => {
  it("draws the same sessions from the same seed", () => {
    expect(drawSessions(store, 20, 1)).toEqual(drawSessions(store, 20, 1));
  });

  it("goes from step to step", () => {
    const always = [step("A", 1), step("B", 0)];
    expect(drawSessions(always, 2, 1)).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });

  it("starts over from the second step", () => {
    const [longest] = drawSessions(game, 200, 1).sort(
      (a, b) => b.length - a.length,
    );
    expect(longest.slice(0, 4)).toEqual([0, 1, 2, 1]);
  });

  it.each([store, game])(
    "follows the formulas when there are many",
    (...journey) => {
      const sessions = drawSessions(journey, 100_000, 1);
      const { reach, events } = readJourney(journey);
      journey.forEach((_, i) => {
        const share = sessions.filter((session) => session.includes(i)).length;
        const times = sessions.reduce(
          (sum, session) => sum + session.filter((s) => s === i).length,
          0,
        );
        expect(share / 100_000).toBeCloseTo(reach[i], 2);
        expect(times / 100_000).toBeCloseTo(events[i], 1);
      });
    },
  );
});

it("has at least one session on a day when people come", () => {
  const days = Array.from({ length: 200 }, (_, day) =>
    sessionsOn({ sessions: 1.5, whales: 0, journey: store }, 1, day),
  );
  expect(Math.min(...days.map(({ length }) => length))).toBe(1);
  const total = days.reduce((sum, { length }) => sum + length, 0);
  expect(total / 200).toBeCloseTo(1.5, 0);
});

it("never gives a step more than one future", () => {
  expect(withNext(step("A", 0.2, 0, 0.7), 0.6)).toEqual(step("A", 0.6, 0, 0.4));
  expect(withBack(step("A", 0.6, 0, 0.1), 0.7)).toEqual(step("A", 0.3, 0, 0.7));
});

describe("whales", () => {
  const people = Array.from({ length: 50_000 }, (_, i) =>
    journeyOf(game, 0.4, i * 7919),
  );
  const chances = people.map((journey) => journey[2].next);

  it("are nobody when all are alike", () => {
    expect(journeyOf(game, 0, 1)).toBe(game);
  });

  it("do not change what is expected of a crowd", () => {
    const mean = people.reduce((sum, own) => sum + conversionOf(own), 0);
    expect(mean / people.length).toBeCloseTo(conversionOf(game), 2);
  });

  it("only differ on the way to the last step", () => {
    expect(
      people[0].map((step, i) => ({ ...step, next: game[i].next })),
    ).toEqual(game);
    expect(people[0][0]).toEqual(game[0]);
  });

  it("still have one future", () => {
    expect(Math.max(...chances)).toBeLessThanOrEqual(1 - game[2].back);
    expect(Math.max(...chances)).toBeGreaterThan(3 * game[2].next);
  });
});
