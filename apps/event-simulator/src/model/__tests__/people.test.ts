import { describe, expect, it } from "vitest";
import { expectAudience } from "../audience";
import { countPeople, drawPeople, type People } from "../people";

const LAST = 89;
const settings = {
  arrivals: 100,
  invites: 0.2,
  leaveFirstDay: 0.3,
  difference: 0.5,
  activity: 0.6,
  weekend: 0.5,
  moments: [
    { effect: "leaving" as const, day: 40, days: 5, strength: 0.05 },
    { effect: "arrivals" as const, day: 60, days: 5, strength: 3 },
  ],
};
const expected = expectAudience(settings, LAST);
const people = drawPeople(settings, expected, 1);
const life = ({ days, status }: People, i: number) =>
  Array.from(status.slice(i * days, (i + 1) * days)).join("");

describe("the people drawn", () => {
  it("are as many as the formula expects", () => {
    const total = expected.joined.reduce((a, b) => a + b, 0);
    expect(people.size).toBe(Math.round(total));
    expect(people.weight).toBe(1);
  });

  it("come on their first day, then come or not, then leave for good", () => {
    for (let i = 0; i < 200; i++)
      expect(life(people, i)).toMatch(/^0*2[12]*3*$/);
  });

  it("stay the same when others join them", () => {
    const few = expectAudience({ ...settings, arrivals: 1 }, LAST);
    const alone = drawPeople({ ...settings, arrivals: 1 }, few, 1);
    expect(life(alone, 0)).toBe(life(people, 0));
  });

  it("each stand for several when there are too many to draw", () => {
    const crowd = { ...settings, arrivals: 1000 };
    const drawn = drawPeople(crowd, expectAudience(crowd, LAST), 1);
    expect(drawn.size).toBe(20_000);
    expect(drawn.weight).toBeGreaterThan(5);
  });
});

describe("what is counted", () => {
  const { byDate, byAge } = countPeople(people);

  it.each([10, 45, 62, 89])("follows the formulas on day %i", (day) => {
    const { daily, monthly } = byDate[day];
    expect(daily / expected.daily[day]).toBeCloseTo(1, 0.8);
    expect(monthly / expected.monthly[day]).toBeCloseTo(1, 0.8);
  });

  it.each([1, 7, 30, 60])("follows retention %i days after sign-up", (age) => {
    const { known, here, active } = byAge[age];
    const formula = expected.byAge[age];
    expect(here / known).toBeCloseTo(formula.here / formula.known, 1.5);
    expect(active / known).toBeCloseTo(formula.active / formula.known, 1.5);
  });

  it("only knows the ages that people have reached", () => {
    expect(byAge[0].known).toBe(people.size);
    expect(byAge[LAST].known).toBe(byDate[0].joined);
  });
});
