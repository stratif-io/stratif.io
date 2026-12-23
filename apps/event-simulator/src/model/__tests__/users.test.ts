import { expect, it } from "vitest";
import { staying } from "../retention";
import { drawUser, userSeed } from "../users";

const mixed = { leaveFirstDay: 0.3, difference: 0.5, activity: 0.6 };
const SIZE = 100_000;
const lifetimes = (settings: typeof mixed, size = SIZE) =>
  Array.from(
    { length: size },
    (_, i) => drawUser(settings, userSeed(1, i)).lifetime,
  );

it("keeps everyone when nobody leaves", () => {
  expect(new Set(lifetimes({ ...mixed, leaveFirstDay: 0 }, 50))).toEqual(
    new Set([Infinity]),
  );
});

it.each([0, 0.5, 0.9])(
  "follows the survival formula when users differ by %d",
  (difference) => {
    const settings = { ...mixed, difference };
    const here = lifetimes(settings).filter((lifetime) => lifetime > 7).length;
    expect(here / SIZE).toBeCloseTo(staying(settings, 7)[7], 2);
  },
);
