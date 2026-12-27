import { describe, expect, it } from "vitest";
import {
  middleOf,
  nameAt,
  partPath,
  planRings,
  pushOf,
  wayPath,
  waysOf,
  type Direction,
  type Ring,
} from "../ring-flow";

const CART = [
  { name: "Added to cart" },
  { name: "Opened checkout" },
  { name: "Paid" },
];
const REFUSED = [
  ...CART.slice(0, 2),
  { name: "Payment refused", optional: true },
  CART[2],
];
const USERS = [1600, 900, 500];
const numbers = (path: string) => (path.match(/-?[\d.]+/g) ?? []).map(Number);
/** The middle of the circle of each arc, as a browser finds it. */
function centresOf(path: string) {
  let [x, y] = [0, 0];
  return [...path.matchAll(/([MLA])([^MLAZ]+)/g)].flatMap(([, letter, all]) => {
    const [from, given] = [[x, y], numbers(all)];
    [x, y] = given.slice(-2);
    if (letter !== "A") return [];
    const [radius, , , isLong, turn] = given;
    const [right, down] = [(x - from[0]) / 2, (y - from[1]) / 2];
    const half = Math.hypot(right, down);
    const far = Math.sqrt(Math.max(0, radius ** 2 - half ** 2)) / half;
    const side = isLong === turn ? far : -far;
    return [[x - right + side * down, y - down - side * right]];
  });
}

describe("the ways from ring to ring", () => {
  it("go from each step to the next one", () => {
    expect(waysOf(CART, { users: [1000, 600, 300] })).toEqual([
      { from: 0, to: 1, users: 600, share: 0.6 },
      { from: 1, to: 2, users: 300, share: 0.5 },
    ]);
  });

  it("go through a step that people can skip, or around it", () => {
    const users = [1000, 600, 150, 300];
    expect(waysOf(REFUSED, { users, onward: { 2: 30 } })).toEqual([
      { from: 0, to: 1, users: 600, share: 0.6 },
      { from: 1, to: 2, users: 150, share: 0.25 },
      { from: 2, to: 3, users: 30, share: 0.2 },
      { from: 1, to: 3, users: 270, share: 0.45 },
    ]);
  });

  it("have nobody when nobody was there", () => {
    expect(waysOf(CART, { users: [10, 0, 0] })[1].share).toBe(0);
  });
});

describe("where the rings are", () => {
  const plan = (width: number, chosen?: Direction, steps = CART) =>
    planRings(steps, [...USERS, 400], width, chosen);

  it("is side by side, in the middle of the page", () => {
    const { direction, rings, width } = plan(1100);
    const [first, , last] = rings;
    expect([direction, width]).toEqual(["across", 1100]);
    expect(new Set(rings.map(({ y }) => y)).size).toBe(1);
    expect(first.x - first.radius).toBeCloseTo(1100 - last.x - last.radius);
  });

  it("keeps the rings together, in the middle of a very large page", () => {
    const [first, second, last] = plan(3000).rings;
    expect(second.x - second.radius - first.x - first.radius).toBeCloseTo(230);
    expect(first.x - first.radius).toBeCloseTo(3000 - last.x - last.radius);
  });

  it("is one under the other when they have no room side by side", () => {
    const { direction, rings, width } = plan(340);
    const tops = rings.map(({ y, radius }) => y - radius);
    const feet = rings.map(({ y, radius }) => y + radius);
    expect([direction, width]).toEqual(["down", 340]);
    expect(new Set(rings.map(({ x }) => x)).size).toBe(1);
    expect(tops[1] - feet[0]).toBeGreaterThan(60);
    expect(tops[2] - feet[1]).toBeGreaterThan(60);
  });

  it("is as people chose, on a page that they scroll if they have to", () => {
    const { direction, rings, width } = plan(340, "across");
    const [first, second, last] = rings;
    expect(direction).toBe("across");
    expect(second.x - second.radius - first.x - first.radius).toBeGreaterThan(
      60,
    );
    expect(width).toBeGreaterThan(last.x + last.radius);
    expect(width).toBeGreaterThan(340);
  });

  it("goes down in the middle of a large page, with the names", () => {
    const { rings, names } = plan(1100, "down");
    const left = rings[0].x - rings[0].radius;
    const right = nameAt(rings[0], names[0]).x + names[0].wide;
    // As wide as "Opened checkout", the longest one.
    expect(names[0].wide).toBe(150);
    expect(left).toBeGreaterThan(300);
    expect(left).toBeCloseTo(1100 - right);
  });

  it("and with a step that people can skip, when it is further", () => {
    const [first, , skipped] = plan(1100, "down", REFUSED).rings;
    expect(first.x - first.radius).toBeCloseTo(
      1100 - skipped.x - skipped.radius,
    );
  });

  it.each<[Direction, number]>([
    ["across", 1100],
    ["across", 340],
    ["down", 1100],
    ["down", 340],
    ["down", 280],
  ])("has room for a part that comes out of its ring: %s, %d", (way, room) => {
    const { rings, width, height } = plan(room, way, REFUSED);
    for (const { x, y, radius } of rings) {
      const far = radius + pushOf(radius);
      expect(Math.min(x, y) - far).toBeGreaterThanOrEqual(0);
      expect(width - x - far).toBeGreaterThanOrEqual(0);
      expect(height - y - far).toBeGreaterThanOrEqual(0);
    }
  });

  it("has room for the names on the smallest phone", () => {
    const { rings, names } = plan(280, "down", REFUSED);
    expect(rings[0].x - rings[0].radius).toBeGreaterThanOrEqual(8);
    for (const k of [0, 1, 3]) {
      expect(names[k].wide).toBeGreaterThan(110);
      expect(nameAt(rings[k], names[k]).x + names[k].wide).toBeLessThanOrEqual(
        280,
      );
    }
  });

  it("makes a ring half as wide for sixteen times fewer people", () => {
    const [many, few] = planRings(CART, [1600, 100, 100], 1100).rings;
    expect(few.radius).toBeCloseTo(many.radius / 2);
  });

  it.each<Direction>(["across", "down"])(
    "leaves room for a number in the smallest ring: %s",
    (direction) => {
      const { rings } = planRings(CART, [1e6, 1, 0], 1100, direction);
      for (const { radius } of rings.slice(1))
        expect(radius).toBeGreaterThanOrEqual(40);
    },
  );

  it("has the same rings before anybody comes", () => {
    const { rings } = planRings(CART, [0, 0, 0], 1100);
    expect(rings.every(({ radius }) => radius >= 40)).toBe(true);
  });

  it("puts a step that people can skip under the others, between two", () => {
    const { rings, names, height } = plan(1100, "across", REFUSED);
    const [first, before, skipped, after] = rings;
    expect(skipped.x).toBeGreaterThan(before.x + before.radius);
    expect(skipped.x).toBeLessThan(after.x - after.radius);
    expect(skipped.y - skipped.radius).toBeGreaterThan(before.y + 60);
    // Its name is under it, and these two are further from each other.
    expect(names.map(({ turn }) => turn)).toEqual([0, 0, 0.5, 0]);
    expect(height).toBeGreaterThan(nameAt(skipped, names[2]).y + 20);
    const gap = (from: Ring, to: Ring) =>
      to.x - to.radius - from.x - from.radius;
    expect(gap(before, after)).toBeGreaterThan(1.5 * gap(first, before));
  });

  it("or beside them", () => {
    const { rings, names, width } = plan(340, "down", REFUSED);
    const [, before, skipped, after] = rings;
    expect(names.map(({ turn }) => turn)).toEqual([0.25, 0.25, 0, 0.25]);
    // There is room for its name, that is over it.
    const [top, foot] = [
      skipped.y - skipped.radius,
      skipped.y + skipped.radius,
    ];
    expect(top - before.y - before.radius).toBeGreaterThan(40);
    expect(after.y - after.radius - foot).toBeGreaterThan(40);
    expect(skipped.x - skipped.radius).toBeGreaterThan(before.x + 60);
    expect(skipped.x + skipped.radius).toBeLessThan(width);
  });

  it("keeps the name of this step away from the number of its way", () => {
    const { rings, names } = plan(340, "down", REFUSED);
    const [number] = middleOf(rings[1], rings[2]);
    expect(rings[2].x - names[2].wide / 2 - number).toBeGreaterThan(24);
  });

  // "checkout_" takes 80 pixels, and "subscription_" 103.
  it.each([
    ["checkout_started", 88, true],
    ["subscription_started", 110, false],
  ])(
    "has room for the longest word of %s, on a small phone",
    (name, least, isOver) => {
      const steps = [{ name: "a" }, { name, optional: true }, { name: "b" }];
      const { rings, names, width } = planRings(steps, [1200, 680, 540], 328);
      const [{ wide, turn }, [number]] = [
        names[1],
        middleOf(rings[0], rings[1]),
      ];
      expect(wide).toBeGreaterThan(least);
      // It leaves the top of its ring for that, and never the page.
      expect(turn === 0).toBe(isOver);
      const { x, side } = nameAt(rings[1], names[1]);
      expect(x - side * wide - number).toBeGreaterThan(24);
      expect(x + (1 - side) * wide).toBeLessThanOrEqual(width + 0.1);
    },
  );

  it("has two lines for a name wider than what is left of the page", () => {
    // "Added to cart" takes 105 pixels, and its ring is 52 pixels from the side.
    const [one, two] = ["Cart", "Added to cart"].map((name) => {
      const steps = [{ name }, { name: "Paid" }, { name: "Sent" }];
      return planRings(steps, USERS, 340, "across").rings[0].y;
    });
    expect(two - one).toBe(20);
  });

  it("keeps two names away from each other", () => {
    const steps = ["Cart", "Address", "Delivery", "Payment", "Order"];
    const { rings, names } = planRings(
      steps.map((name) => ({ name })),
      [1000, 500, 400, 300, 200],
      800,
    );
    const [first, second] = rings;
    expect(second.x - names[1].wide / 2).toBeGreaterThan(
      first.x + names[0].wide / 2,
    );
  });

  it("leaves above the rings the lines of the longest name, three at most", () => {
    const top = (words: number) => {
      const steps = [{ name: "word ".repeat(words) }, ...CART.slice(1)];
      const [first] = plan(1100, "across", steps).rings;
      return first.y - first.radius;
    };
    expect([top(4), top(8), top(12), top(50)]).toEqual([34, 54, 74, 74]);
  });

  it("is lower when the names above the rings are longer", () => {
    const long = "Asked for a demonstration of the product with the whole team";
    const steps = [{ name: long }, ...CART.slice(1)];
    const [low, high] = [CART, steps].map((all) => plan(1100, "across", all));
    expect(high.rings[0].y - low.rings[0].y).toBeGreaterThan(18);
    expect(high.height - low.height).toBeCloseTo(
      high.rings[0].y - low.rings[0].y,
    );
  });
});

describe("a name", () => {
  const ring = { x: 100, y: 100, radius: 50 };

  it.each([
    [0, { x: 100, y: 40, side: 0.5, foot: 1 }],
    [0.25, { x: 160, y: 100, side: 0, foot: 0.5 }],
    [0.5, { x: 100, y: 160, side: 0.5, foot: 0 }],
  ])("is over its ring, on its right or under it: %d", (turn, place) => {
    const { x, y, side, foot } = nameAt(ring, { turn, apart: 10 });
    expect(x).toBeCloseTo(place.x);
    expect(y).toBeCloseTo(place.y);
    expect(side).toBeCloseTo(place.side);
    expect(foot).toBeCloseTo(place.foot);
  });
});

describe("the shapes", () => {
  const [left, right] = [
    { x: 100, y: 0, radius: 100 },
    { x: 500, y: 0, radius: 100 },
  ];

  it("hold both rings, with a thinner neck where fewer people go", () => {
    const neck = (share: number) =>
      numbers(wayPath(left, right, share)).filter(
        (_, i, all) => i % 2 === 1 && all[i - 1] === 300,
      );
    const [many, few] = [neck(1), neck(0.1)].map((all) => Math.max(...all));
    expect(many).toBeGreaterThan(3 * few);
    expect(few).toBeGreaterThan(10);
  });

  it("are still shapes while a new ring is growing from nothing", () => {
    const growing = { ...right, radius: 0 };
    expect(wayPath(left, growing, 0.5)).not.toMatch(/NaN|Infinity/);
    expect(wayPath(growing, growing, 0)).not.toMatch(/NaN|Infinity/);
  });

  it("say their number halfway between the two rings", () => {
    const small = { x: 500, y: 0, radius: 40 };
    expect(middleOf(left, small)).toEqual([330, 0]);
    expect(
      middleOf({ x: 0, y: 0, radius: 10 }, { x: 0, y: 100, radius: 30 }),
    ).toEqual([0, 40]);
  });

  it("are a quarter of a ring, from its top", () => {
    const at = numbers(partPath(left, 0, 0.25));
    expect(at.slice(0, 2)).toEqual([100, -100]);
    expect(partPath(left, 0, 0.25)).toContain("200 0");
  });

  it("or the whole of it, without a seam", () => {
    const whole = partPath(left, 0, 1);
    expect(whole.match(/M/g)).toHaveLength(2);
    expect(whole).not.toContain("L");
  });

  // The ends of an arc are rounded: near half of a circle, its middle would move a lot.
  it.each([0.1, 0.495, 0.5, 0.6, 1])("are round: %d", (share) => {
    const ring = { x: 123.37, y: 57.77, radius: 123.46 };
    const off = centresOf(partPath(ring, 0, share)).map(([x, y]) =>
      Math.hypot(x - ring.x, y - ring.y),
    );
    expect(Math.max(...off)).toBeLessThan(0.5);
  });
});
