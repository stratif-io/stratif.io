import { describe, expect, it } from "vitest";
import {
  bandPath,
  bridged,
  dodge,
  flagOn,
  linePath,
  scaleFor,
  smooth,
  spacedIndexes,
  type Point,
} from "../geometry";

describe("smooth", () => {
  it("joins each point to the next one with two handles in between", () => {
    const [first] = smooth([
      [0, 0],
      [30, 30],
    ]);
    expect(first).toEqual([
      [0, 0],
      [10, 10],
      [20, 20],
      [30, 30],
    ]);
  });

  it("never goes past the numbers it joins", () => {
    const heights = smooth([
      [0, 0],
      [1, 0],
      [2, 100],
      [3, 100],
      [4, 20],
    ]).flatMap((segment) => segment.map(([, y]) => y));
    expect([Math.min(...heights), Math.max(...heights)]).toEqual([0, 100]);
  });

  it("stays flat between two equal numbers", () => {
    const [, second] = smooth([
      [0, 50],
      [1, 10],
      [2, 10],
      [3, 50],
    ]);
    expect(second.map(([, y]) => y)).toEqual([10, 10, 10, 10]);
  });
});

describe("linePath", () => {
  it("writes a curve", () => {
    expect(
      linePath([
        [0, 0],
        [30, 30],
      ]),
    ).toBe("M0 0C10 10 20 20 30 30");
  });

  it("draws nothing without points", () => {
    expect(linePath([])).toBe("");
  });
});

describe("bandPath", () => {
  it("follows the top, then comes back along the bottom", () => {
    const top: [number, number][] = [
      [0, 0],
      [30, 0],
    ];
    const bottom: [number, number][] = [
      [0, 9],
      [30, 9],
    ];
    expect(bandPath(top, bottom)).toBe(
      "M0 0C10 0 20 0 30 0L30 9C20 9 10 9 0 9Z",
    );
  });
});

describe("scaleFor", () => {
  it("goes up in round steps", () => {
    expect(scaleFor(3900)).toEqual({
      top: 4000,
      at: [0, 1000, 2000, 3000, 4000],
    });
  });

  it("does not waste height above the highest number", () => {
    expect(scaleFor(2100)).toEqual({ top: 2205, at: [0, 1000, 2000] });
  });

  it("counts in whole numbers when there are only a few", () => {
    expect(scaleFor(9).at).toEqual([0, 5, 10]);
  });

  it("keeps small shares readable", () => {
    expect(scaleFor(0.21, 3).at).toEqual([0, 0.1, 0.2]);
  });

  it("goes under zero with the numbers", () => {
    expect(scaleFor(300, 3, false, -250)).toEqual({
      top: 315,
      at: [-200, 0, 200],
    });
  });

  it("stops at zero when all of them are under it", () => {
    const { top, at } = scaleFor(0, 3, false, -700);
    expect([at, top > 0 && top < 100]).toEqual([[-500, -250, 0], true]);
  });

  it("can have only its ends", () => {
    expect(scaleFor(300, 3, true).at).toEqual([0, 300]);
    expect(scaleFor(300, 3, true, -250).at).toEqual([-200, 0, 400]);
  });

  it("still has a scale when there is nothing", () => {
    expect(scaleFor(0)).toEqual({ top: 1, at: [0, 1] });
  });
});

describe("dodge", () => {
  it("leaves labels where they are when there is room", () => {
    expect(dodge([10, 50, 90], 20, 0, 100)).toEqual([10, 50, 90]);
  });

  it("moves labels apart and keeps their order", () => {
    expect(dodge([10, 12, 14], 20, 0, 100)).toEqual([10, 30, 50]);
  });

  it("pushes them back up when the last one would go out", () => {
    expect(dodge([80, 90, 100], 20, 0, 100)).toEqual([60, 80, 100]);
  });
});

describe("spacedIndexes", () => {
  it("names every point when there is room", () => {
    expect(spacedIndexes(4, 300, 80)).toEqual([0, 1, 2, 3]);
  });

  it("skips some when there is not", () => {
    expect(spacedIndexes(13, 400, 80)).toEqual([0, 3, 6, 9, 12]);
  });

  it("copes with a long period", () => {
    expect(spacedIndexes(365, 400, 80)).toHaveLength(5);
  });
});

describe("flagOn", () => {
  const frame = { left: 0, top: 30, width: 400, height: 300, count: 5, max: 1 };
  const line = (...heights: number[]) =>
    heights.map((y, i): Point => [i * 100, y]);

  it("has its words on the right of the point, above it", () => {
    expect(flagOn(line(200, 200, 200, 200, 200), 1, 120, frame)).toEqual({
      flip: false,
      y: 154,
    });
  });

  it("turns them to the left at the end of the figure", () => {
    expect(flagOn(line(200, 200, 200, 200, 200), 3, 120, frame)).toEqual({
      flip: true,
      y: 154,
    });
  });

  it("turns them away from a line that climbs into them", () => {
    expect(flagOn(line(300, 300, 280, 200, 100), 2, 120, frame)).toEqual({
      flip: true,
      y: 234,
    });
  });

  it("rises above that line when there is no room on the left", () => {
    expect(flagOn(line(300, 280, 200, 100, 50), 1, 120, frame)).toEqual({
      flip: false,
      y: 88,
    });
  });

  it("never leaves the figure", () => {
    expect(flagOn(line(200, 40, 200, 200, 200), 1, 120, frame)).toEqual({
      flip: false,
      y: 18,
    });
  });
});

describe("bridged", () => {
  it("goes straight over the places without a number", () => {
    expect(bridged([10, null, null, 40, 20])).toEqual({
      numbers: [10, 20, 30, 40, 20],
      known: [0, 4],
    });
  });

  it("knows where the numbers start and stop, and stays level around them", () => {
    expect(bridged([null, 10, 20, null, null])).toEqual({
      numbers: [10, 10, 20, 20, 20],
      known: [1, 2],
    });
  });

  it("can have none at all", () => {
    expect(bridged([null, null])).toEqual({ numbers: [0, 0], known: null });
  });
});
