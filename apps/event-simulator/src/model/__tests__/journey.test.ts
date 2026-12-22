import { describe, expect, it } from "vitest";
import { drawSessions, readJourney, type JourneyStep } from "../journey";

const step = (event: string, next: number, again = 0): JourneyStep => ({
  event,
  next,
  again,
});
const store = [
  step("PageView", 0.5, 0.5),
  step("AddToCart", 0.4),
  step("Purchase", 0),
];

describe("readJourney", () => {
  it("multiplies the chances of going on", () => {
    expect(readJourney(store).reach).toEqual([1, 0.5, 0.2]);
  });

  it("counts each event as often as it is repeated", () => {
    // Half of the page views lead to another one: two of them per session.
    expect(readJourney(store).events).toEqual([2, 0.5, 0.2]);
  });
});

describe("drawSessions", () => {
  it("draws the same sessions from the same seed", () => {
    expect(drawSessions(store, 20, 1)).toEqual(drawSessions(store, 20, 1));
  });

  it("repeats a step, then goes on or leaves", () => {
    const always = [step("A", 1), step("B", 0)];
    expect(drawSessions(always, 2, 1)).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });

  it("follows the formulas when there are many", () => {
    const sessions = drawSessions(store, 100_000, 1);
    const share = (i: number) =>
      sessions.filter((session) => session.length > i).length / 100_000;
    const views = sessions.reduce((sum, session) => sum + session[0], 0);
    expect(share(1)).toBeCloseTo(0.5, 2);
    expect(share(2)).toBeCloseTo(0.2, 2);
    expect(views / 100_000).toBeCloseTo(2, 1);
  });
});
