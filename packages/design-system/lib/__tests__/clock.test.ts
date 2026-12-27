import { describe, expect, it } from "vitest";
import { hourAt, petalPath, pointOf, reachOf } from "../clock";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

describe("a clock of 24 hours", () => {
  it("has noon at the top, and turns like any clock", () => {
    const places = [12, 18, 0, 6].map((hour) =>
      pointOf(hour, 100, 200).map(Math.round),
    );
    expect(places).toEqual([
      [200, 100],
      [300, 200],
      [200, 300],
      [100, 200],
    ]);
  });

  it("knows which hour a point is on", () => {
    const found = HOURS.map((hour) =>
      hourAt(pointOf(hour + 0.5, 80, 200), 200),
    );
    expect(found).toEqual(HOURS);
  });

  it("draws a number as a surface, and not as a length", () => {
    const surface = (share: number) => reachOf(share, 30, 100) ** 2 - 30 ** 2;
    expect(surface(0)).toBeCloseTo(0);
    expect(surface(0.5)).toBeCloseTo(surface(1) / 2);
    expect(reachOf(1, 30, 100)).toBeCloseTo(100);
  });

  it("draws nothing for nobody", () => {
    expect(petalPath(9, 30, 30, 200, 3)).toBe("");
    expect(petalPath(9, 30, 90, 200, 3)).toMatch(/^M[\d. ]+L.*Z$/);
  });
});
