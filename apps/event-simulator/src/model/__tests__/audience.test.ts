import { describe, expect, it } from "vitest";
import { expectAudience, newUsers } from "../audience";
import { leavingAfter, staying } from "../retention";

const calm = { weekend: 1, moments: [] };
const loyal = { ...calm, leaveFirstDay: 0, difference: 0, activity: 1 };
const mixed = { ...calm, leaveFirstDay: 0.3, difference: 0.5, activity: 0.6 };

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

describe("expectAudience", () => {
  it("counts everyone when nobody leaves and all come every day", () => {
    const { daily, monthly } = expectAudience(
      { ...loyal, arrivals: 10, invites: 0 },
      40,
    );
    expect(daily[40]).toBeCloseTo(410);
    expect(monthly[40]).toBeCloseTo(410);
  });

  it("never has more daily than monthly users", () => {
    const { daily, monthly } = expectAudience(
      { ...mixed, arrivals: 20, invites: 1 },
      90,
    );
    expect(daily.filter((users, day) => users > monthly[day])).toEqual([]);
  });
});

describe("the same users, by age", () => {
  const settings = { ...mixed, arrivals: 20, invites: 0 };
  const { byAge } = expectAudience(settings, 60);

  it("follow the retention model", () => {
    const { known, before, here, active } = byAge[7];
    expect(here / known).toBeCloseTo(staying(mixed, 7)[7]);
    expect(active / here).toBeCloseTo(0.6);
    expect(1 - here / before).toBeCloseTo(leavingAfter(mixed, 6));
  });

  it("are fewer to have reached a greater age", () => {
    expect(byAge[0].known).toBeCloseTo(20 * 61);
    expect(byAge[60].known).toBeCloseTo(20);
  });
});

it("gives the chance of leaving on a day, whatever the age", () => {
  const alike = { ...mixed, difference: 0, arrivals: 20, invites: 0 };
  const { leaving } = expectAudience(alike, 30);
  expect(leaving[0]).toBe(0);
  expect(leaving[1]).toBeCloseTo(0.3);
  expect(leaving[30]).toBeCloseTo(0.3);
});
