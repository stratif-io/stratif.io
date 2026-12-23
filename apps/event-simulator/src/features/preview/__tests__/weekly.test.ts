import { describe, it, expect } from "vitest";
import { weeklyMean } from "../weekly";

describe("weeklyMean", () => {
  it("gives each day the mean of the seven days around it", () => {
    expect(weeklyMean([0, 7, 14, 21, 28, 35, 42, 49, 56])).toEqual([
      21, 21, 21, 21, 28, 35, 35, 35, 35,
    ]);
  });

  it("leaves out the days without a value", () => {
    expect(weeklyMean([null, 4, 8])).toEqual([6, 6, 6]);
    expect(weeklyMean([null, null])).toEqual([null, null]);
  });
});
