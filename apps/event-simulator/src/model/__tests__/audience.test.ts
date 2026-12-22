import { describe, expect, it } from "vitest";
import {
  activeUsers,
  countAudience,
  drawAudience,
  newUsers,
  seenInMonth,
  type Member,
} from "../audience";

const loyal = { leaveFirstDay: 0, difference: 0, activity: 1 };
const mixed = { leaveFirstDay: 0.3, difference: 0.5, activity: 0.6 };

const member = (joined: number, lifetime: number): Member => ({
  joined,
  leaving: 0.5,
  lifetime,
  seed: 1,
});

describe("newUsers", () => {
  it("stays flat when nobody invites", () => {
    expect(newUsers({ ...mixed, arrivals: 20, invites: 0 }, 8)).toEqual(
      Array(9).fill(20),
    );
  });

  it("adds the users invited by those who came a week before", () => {
    const users = newUsers({ ...mixed, arrivals: 20, invites: 0.5 }, 14);
    expect([users[6], users[7], users[14]]).toEqual([20, 30, 35]);
  });
});

describe("seenInMonth", () => {
  it("is certain until day 29: sign-up is still in the month", () => {
    expect(seenInMonth(mixed, 29)).toEqual(Array(30).fill(1));
  });

  it("is certain for those who come every day, unlikely for one-day users", () => {
    expect(seenInMonth(loyal, 60)[60]).toBeCloseTo(1);
    expect(seenInMonth({ ...loyal, leaveFirstDay: 1 }, 30)[30]).toBe(0);
  });
});

describe("activeUsers", () => {
  it("counts everyone when nobody leaves and all come every day", () => {
    const { daily, monthly } = activeUsers(
      { ...loyal, arrivals: 10, invites: 0 },
      40,
    );
    expect(daily[40]).toBeCloseTo(410);
    expect(monthly[40]).toBeCloseTo(410);
  });

  it("never has more daily than monthly users", () => {
    const { daily, monthly } = activeUsers(
      { ...mixed, arrivals: 20, invites: 1 },
      90,
    );
    expect(daily.filter((users, day) => users > monthly[day])).toEqual([]);
  });
});

describe("countAudience", () => {
  it("counts who joined, who came today, who came this month and who has left since", () => {
    // Active every day of their life.
    const members = [member(0, 1), member(5, 1), member(5, 90), member(34, 90)];
    expect(countAudience(members, 34, 1)[34]).toEqual({
      joined: 1,
      daily: 2,
      monthly: 3,
      churned: 1,
    });
  });
});

describe("a large audience follows the formulas", () => {
  const settings = { ...mixed, arrivals: 2000, invites: 0.5 };
  const expected = activeUsers(settings, 60);
  const counted = countAudience(drawAudience(settings, 60, 1), 60, 0.6)[60];

  it("new users", () => {
    expect(counted.joined / newUsers(settings, 60)[60]).toBeCloseTo(1, 1);
  });

  it("DAU", () => {
    expect(counted.daily / expected.daily[60]).toBeCloseTo(1, 1);
  });

  it("MAU", () => {
    expect(counted.monthly / expected.monthly[60]).toBeCloseTo(1, 1);
  });
});
