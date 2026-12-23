import { describe, expect, it } from "vitest";
import { percent } from "../format";

describe("percent", () => {
  it("rounds", () => {
    expect([percent(0.374), percent(0.1786, 1), percent(1.56)]).toEqual([
      "37%",
      "17.9%",
      "156%",
    ]);
  });

  it("says 100% of all, and only of all", () => {
    expect([percent(1), percent(0.9998), percent(0.9998, 1)]).toEqual([
      "100%",
      "over 99%",
      "over 99.9%",
    ]);
  });

  it("says 0% of nothing, and only of nothing", () => {
    expect([percent(0), percent(0.0002), percent(0.0002, 1)]).toEqual([
      "0%",
      "under 1%",
      "under 0.1%",
    ]);
  });
});
