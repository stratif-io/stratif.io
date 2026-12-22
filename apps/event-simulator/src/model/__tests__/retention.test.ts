import { describe, expect, it } from "vitest";
import { leavingAfter, retention, staying } from "../retention";

const mixed = { leaveFirstDay: 0.5, difference: 0.5, activity: 0.4 };
const alike = { ...mixed, difference: 0 };

const round = (values: number[]) => values.map((v) => Number(v.toFixed(4)));

describe("staying", () => {
  it("halves every day when all users have one chance in two of leaving", () => {
    expect(round(staying(alike, 3))).toEqual([1, 0.5, 0.25, 0.125]);
  });

  it("flattens when users differ: 1/2, then 3/4, then 5/6 of them stay", () => {
    expect(round(staying(mixed, 3))).toEqual([1, 0.5, 0.375, 0.3125]);
  });

  it("starts with the same first day, however different users are", () => {
    expect(staying({ ...mixed, difference: 0.95 }, 1)[1]).toBeCloseTo(0.5);
  });
});

describe("leavingAfter", () => {
  it("never changes when users are alike", () => {
    expect(leavingAfter(alike, 30)).toBeCloseTo(0.5);
  });

  it("drops with time when users differ", () => {
    expect(leavingAfter(mixed, 2)).toBeCloseTo(1 / 6);
  });
});

describe("retention", () => {
  it("counts everyone on day 0, then those who stay and are active", () => {
    expect(round(retention(mixed, 2))).toEqual([1, 0.2, 0.15]);
  });
});
