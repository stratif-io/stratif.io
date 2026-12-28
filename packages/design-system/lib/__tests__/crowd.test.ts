import { describe, expect, it } from "vitest";
import { layOut, placesOf, readCrowd, visitsOf } from "../crowd";

const PEOPLE = [
  { id: "ada", days: [0, 7, 14, 21, 28, 35, 42, 89] },
  { id: "bob", days: [2] },
  { id: "cleo", days: [31, 78] },
  { id: "dan", days: [89] },
];
const STAGES = [1, 2, 7];
const on = (day: number) => readCrowd(PEOPLE, STAGES, 30, day);

describe("a crowd on a day", () => {
  it("counts people by how often they came, and since when they are away", () => {
    expect(on(89).counts).toEqual([
      { here: 1, away: 0, gone: 1 }, // dan, bob
      { here: 0, away: 1, gone: 0 }, // cleo
      { here: 1, away: 0, gone: 0 }, // ada, back after 47 days
    ]);
  });

  it("only knows what happened until then", () => {
    expect(on(40).counts).toEqual([
      { here: 0, away: 1, gone: 1 }, // cleo came once, bob is gone
      { here: 0, away: 1, gone: 0 }, // ada came on six days
      { here: 0, away: 0, gone: 0 },
    ]);
    expect([...on(40).stages]).toEqual([1, 0, 0, -1]);
  });

  it("is gone after so many days without coming, and not before", () => {
    expect(on(31).counts[0]).toEqual({ here: 1, away: 1, gone: 0 });
    expect(on(32).counts[0]).toEqual({ here: 0, away: 1, gone: 1 });
  });

  it("counts who came on each day", () => {
    expect(visitsOf(PEOPLE, 90).filter(Boolean)).toHaveLength(11);
    expect(visitsOf(PEOPLE, 90)[89]).toBe(2);
  });
});

describe("their places", () => {
  const layout = layOut({ width: 800, gutter: 100, size: 4, hasGone: true });
  const places = (day: number) =>
    placesOf(on(day), { ...layout, stages: STAGES, window: 30, length: 90 });
  const zoneOf = (y: number) =>
    (["band", "away", "pile"] as const).find(
      (zone) => y >= layout[zone].top && y <= layout[zone].bottom,
    );

  it("are lower when they are away, and at the bottom when they are gone", () => {
    const { y } = places(89);
    expect([...y].map(zoneOf)).toEqual(["band", "pile", "away", "band"]);
  });

  it("are further to the right when they came more often", () => {
    const { x } = places(89);
    const columns = [...x].map((at) => Math.floor((at - 100) / (700 / 3)));
    expect(columns).toEqual([2, 0, 1, 0]);
  });

  it("take all the room that a short period has", () => {
    const week = [
      { id: "ada", days: [0, 1, 2, 3, 4, 5, 6] },
      { id: "bob", days: [0] },
    ];
    const { x, y } = placesOf(readCrowd(week, STAGES, 30, 6), {
      ...layout,
      stages: STAGES,
      window: 30,
      length: 7,
    });
    const { top, bottom } = layout.away;
    expect(y[1]).toBeGreaterThan(top + 0.8 * (bottom - top));
    // Seven days is the most there can be: she is anywhere in this column.
    expect(x[0]).toBeGreaterThan(100 + (2 * 700) / 3);
    expect(x[0]).toBeLessThan(800);
  });

  it("do not change from one drawing to the next", () => {
    expect(places(40)).toEqual(places(40));
  });
});
