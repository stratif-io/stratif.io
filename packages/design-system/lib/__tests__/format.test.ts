import { describe, expect, it } from "vitest";
import { average, inPeople, percent, short } from "../format";

it("knows one person from several", () => {
  expect([1, 2014, 0].map(inPeople)).toEqual([
    "1 person",
    "2,014 people",
    "0 people",
  ]);
});

it("has a short number for a small place", () => {
  expect([950, 90_010, 890_010, 6_455_700].map(short)).toEqual([
    "950",
    "90K",
    "890K",
    "6.5M",
  ]);
});

describe("average", () => {
  it("has a decimal when it is small, and says when there is hardly anybody", () => {
    const said = [1234.4, 41.2, 9.96, 2.44, 2, 0.24, 0.01, 0].map(average);
    expect(said).toEqual([
      "1,234",
      "41",
      "10",
      "2.4",
      "2",
      "0.2",
      "under 0.1",
      "0",
    ]);
  });
});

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
