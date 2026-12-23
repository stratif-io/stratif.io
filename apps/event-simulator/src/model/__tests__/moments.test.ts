import { describe, expect, it } from "vitest";
import { expectAudience, newUsers, type AudienceSettings } from "../audience";
import { activityOn, type Moment } from "../moments";
import { countPeople, drawPeople } from "../people";

const calm: AudienceSettings = {
  arrivals: 20,
  invites: 0,
  leaveFirstDay: 0.3,
  difference: 0.5,
  activity: 0.6,
  weekend: 1,
  moments: [],
};
const during = (moment: Moment, settings = calm) => ({
  ...settings,
  moments: [moment],
});
const campaign: Moment = { effect: "arrivals", day: 40, days: 5, strength: 5 };
const outage: Moment = { effect: "activity", day: 40, days: 1, strength: 0 };
const exodus: Moment = { effect: "leaving", day: 40, days: 1, strength: 0.5 };
const onboarding: Moment = {
  effect: "newcomers",
  day: 40,
  days: 50,
  strength: 0,
};

describe("activityOn", () => {
  it("changes on weekends, day 0 being a Monday", () => {
    const week = [0, 1, 2, 3, 4, 5, 6, 7].map((day) =>
      activityOn({ ...calm, weekend: 0.5 }, day),
    );
    expect(week).toEqual([0.6, 0.6, 0.6, 0.6, 0.6, 0.3, 0.3, 0.6]);
  });

  it("never exceeds every day", () => {
    expect(activityOn({ ...calm, weekend: 2 }, 5)).toBe(1);
  });
});

describe("a campaign", () => {
  it("multiplies new users while it lasts", () => {
    const users = newUsers(during(campaign), 50);
    expect(users.slice(39, 46)).toEqual([20, 100, 100, 100, 100, 100, 20]);
  });

  it("leaves MAU for good after 30 days, but for those who stayed", () => {
    const extra = (day: number) =>
      expectAudience(during(campaign), 90).monthly[day] -
      expectAudience(calm, 90).monthly[day];
    expect(extra(60)).toBeCloseTo(400);
    expect(extra(80)).toBeLessThan(200);
  });
});

describe("an outage", () => {
  it("empties DAU of all but the new users, and hardly moves MAU", () => {
    const { daily, monthly } = expectAudience(during(outage), 90);
    expect(daily[40]).toBeCloseTo(20);
    expect(daily[41]).toBeCloseTo(expectAudience(calm, 90).daily[41]);
    expect(monthly[40] / expectAudience(calm, 90).monthly[40]).toBeGreaterThan(
      0.97,
    );
  });
});

describe("an exodus", () => {
  it("halves the retained users that day, and MAU only a month later", () => {
    const { daily, monthly } = expectAudience(during(exodus), 90);
    const before = expectAudience(calm, 90);
    expect(daily[40] - 20).toBeCloseTo((before.daily[40] - 20) / 2);
    expect(monthly[40] / before.monthly[40]).toBeGreaterThan(0.95);
    expect(monthly[70] / before.monthly[70]).toBeLessThan(0.95);
  });
});

describe("a better onboarding", () => {
  it("only helps those who sign up from then on", () => {
    const { daily } = expectAudience(during(onboarding), 90);
    const before = expectAudience(calm, 90).daily;
    expect(daily[40]).toBeCloseTo(before[40]);
    expect(daily[60] - before[60]).toBeGreaterThan(50);
  });
});

describe("a large audience follows the formulas through its moments", () => {
  const settings: AudienceSettings = {
    ...calm,
    arrivals: 250,
    weekend: 0.5,
    moments: [campaign, exodus, onboarding, { ...outage, day: 59 }],
  };
  const expected = expectAudience(settings, 62);
  const { byDate } = countPeople(drawPeople(settings, expected, 1));

  it.each([39, 40, 45, 59, 62])("day %i", (day) => {
    expect(byDate[day].daily / expected.daily[day]).toBeCloseTo(1, 0.8);
    expect(byDate[day].monthly / expected.monthly[day]).toBeCloseTo(1, 0.8);
  });
});
