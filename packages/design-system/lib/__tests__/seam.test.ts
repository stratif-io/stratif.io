import { describe, expect, it } from "vitest";
import { seamPath } from "../seam";

describe("seamPath", () => {
  it("goes through every hole, flat", () => {
    expect(
      seamPath([
        [0, 0],
        [0, 40],
        [100, 90],
      ]),
    ).toBe("M0 0L0 40C95 40 5 90 100 90");
  });

  it("comes back the other way", () => {
    expect(
      seamPath([
        [100, 0],
        [0, 50],
      ]),
    ).toBe("M100 0C5 0 95 50 0 50");
  });

  it("is nothing without a hole", () => {
    expect(seamPath([])).toBe("");
  });
});
