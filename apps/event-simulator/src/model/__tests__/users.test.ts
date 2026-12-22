import { describe, expect, it } from "vitest";
import { leavingAfter, retention, staying } from "../retention";
import { averageLeaving, countUsers, drawUsers, type User } from "../users";

const mixed = { leaveFirstDay: 0.3, difference: 0.5, activity: 0.6 };
const SIZE = 100_000;

const user = (lifetime: number): User => ({ leaving: 0.5, lifetime, seed: 1 });

describe("drawUsers", () => {
  it("draws the same users from the same seed, others from another", () => {
    expect(drawUsers(mixed, 50, 1)).toEqual(drawUsers(mixed, 50, 1));
    expect(drawUsers(mixed, 50, 1)).not.toEqual(drawUsers(mixed, 50, 2));
  });

  it("gives all users the same chance of leaving when they are alike", () => {
    const users = drawUsers({ ...mixed, difference: 0 }, 50, 1);
    expect(users.map((u) => u.leaving)).toEqual(Array(50).fill(0.3));
  });

  it("keeps everyone when nobody leaves", () => {
    const users = drawUsers({ ...mixed, leaveFirstDay: 0 }, 50, 1);
    expect(countUsers(users, 90, 1).here).toBe(50);
  });
});

describe("countUsers", () => {
  it("counts who left today, who is still here and who is active", () => {
    const users = [user(1), user(2), user(3), user(9)];
    expect(countUsers(users, 2, 1)).toEqual({
      before: 3,
      left: 1,
      here: 2,
      active: 2,
    });
  });
});

describe("a large crowd follows the formulas", () => {
  const users = drawUsers(mixed, SIZE, 1);
  const day7 = countUsers(users, 7, mixed.activity);

  it("survival", () => {
    expect(day7.here / SIZE).toBeCloseTo(staying(mixed, 7)[7], 2);
  });

  it("retention", () => {
    expect(day7.active / SIZE).toBeCloseTo(retention(mixed, 7)[7], 2);
  });

  it("churn is the average chance of leaving of those still here", () => {
    expect(averageLeaving(users, 7)).toBeCloseTo(leavingAfter(mixed, 7), 2);
  });
});
