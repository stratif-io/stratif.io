import { describe, expect, it } from "vitest";
import { deal, gather, layOut } from "../beads";

const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
const byKind = (packs: number[][]) =>
  packs[0].map((_, kind) => sum(packs.map((pack) => pack[kind])));

/** Always the same tables: a few packs of three kinds, some of them empty. */
function tables(count: number) {
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  return Array.from({ length: count }, () =>
    Array.from({ length: 2 + next(9) }, () => {
      const size = 10 ** next(5);
      return [0, 1, 2].map(() => (next(4) ? next(size) + 1 : 0));
    }),
  ).filter((packs) => sum(packs.flat()) > 0);
}
const TABLES = tables(600);

describe("a hundred people, one bead each", () => {
  it("gives each pack the beads of its people", () => {
    const packs = [
      [300, 300, 100],
      [100, 60, 20],
      [50, 50, 20],
    ];
    expect(deal(packs)).toEqual([
      [30, 30, 10],
      [10, 6, 2],
      [5, 5, 2],
    ]);
  });

  it("has the same beads of each kind, however they are put together", () => {
    for (const packs of TABLES) {
      const [everybody] = deal([byKind(packs)]);
      expect(byKind(deal(packs))).toEqual(everybody);
      expect(sum(everybody)).toBe(Math.min(100, sum(packs.flat())));
    }
  });

  it("puts nobody where there is nobody", () => {
    for (const packs of TABLES) {
      const wrong = deal(packs).flatMap((pack, i) =>
        pack.filter((beads, kind) => beads > 0 && packs[i][kind] === 0),
      );
      expect(wrong).toEqual([]);
    }
  });

  it("is never a whole bead away from the share of a pack", () => {
    for (const packs of TABLES) {
      const all = sum(packs.flat());
      const seats = Math.min(100, all);
      const away = deal(packs).map((pack, i) =>
        Math.abs(sum(pack) - (sum(packs[i]) * seats) / all),
      );
      expect(Math.max(...away)).toBeLessThan(1);
    }
  });

  it("puts the rarest ones where they are", () => {
    const packs = [
      [155, 10, 1],
      [74, 98, 4],
    ];
    expect(deal(packs)).toEqual([
      [46, 3, 0],
      [21, 29, 1],
    ]);
  });

  it("is one person for a bead, when they are fewer than a hundred", () => {
    const packs = [
      [9, 3, 1],
      [0, 2, 0],
    ];
    expect(deal(packs)).toEqual(packs);
  });

  it("has no bead for nobody", () => {
    expect(deal([[0, 0, 0]])).toEqual([[0, 0, 0]]);
  });
});

describe("the packs that are too small to be seen", () => {
  const pack = (name: string, ...counts: number[]) => ({ name, counts });

  it("are put together, with those who have no pack at all", () => {
    const packs = [
      pack("France", 40, 20, 5),
      pack("Spain", 12, 6, 2),
      pack("Italy", 5, 2, 0),
      pack("Peru", 1, 1, 0),
      pack("Chile", 0, 1, 0),
    ];
    const { shown, others } = gather(packs, [2, 2, 1]);
    expect(shown.map(({ name }) => name)).toEqual(["France", "Spain", "Italy"]);
    expect(others).toEqual([3, 4, 1]);
  });

  it("keep their name when there is only one of them, and no others", () => {
    const packs = [
      pack("France", 60, 20, 5),
      pack("Spain", 5, 3, 0),
      pack("Italy", 3, 2, 0),
      pack("Peru", 1, 1, 0),
    ];
    expect(gather(packs).shown).toEqual(packs);
    expect(gather(packs).others).toEqual([0, 0, 0]);
    expect(gather(packs, [1, 0, 0]).others).toEqual([2, 1, 0]);
  });

  it("are still there when nobody is common", () => {
    const packs = ["a", "b", "c", "d", "e"].map((name) => pack(name, 20, 0, 0));
    const few = packs.map(({ name }) => pack(name, 1, 0, 0));
    expect(gather(packs).shown).toHaveLength(5);
    expect(gather(few).shown).toHaveLength(3);
  });

  it("are the ones after a dozen", () => {
    const packs = Array.from({ length: 20 }, (_, i) => pack(`${i}`, 50, 0, 0));
    expect(gather(packs).shown).toHaveLength(11);
    expect(gather(packs).others).toEqual([450, 0, 0]);
  });
});

describe("where the beads are", () => {
  const named = (counts: number[][], names: string[] = []) =>
    counts.map((counts, i) => ({ counts, name: names[i] ?? "France" }));
  const PACKS = named([
    [30, 30, 10],
    [10, 6, 2],
    [5, 5, 2],
  ]);
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  it.each([330, 700, 1100])("none hides another one, on %i pixels", (width) => {
    const { beads, radius } = layOut(PACKS, width);
    expect(beads).toHaveLength(100);
    const nearest = beads.map((bead, i) =>
      Math.min(...beads.slice(i + 1).map((other) => distance(bead, other))),
    );
    expect(Math.min(...nearest)).toBeGreaterThan(2 * radius);
  });

  it.each([330, 700, 1100])("nothing goes out of %i pixels", (width) => {
    const { beads, packs, radius, height } = layOut(PACKS, width);
    for (const { x, y } of beads) {
      expect(x).toBeGreaterThanOrEqual(radius);
      expect(x).toBeLessThanOrEqual(width - radius);
      expect(y).toBeGreaterThanOrEqual(radius);
      expect(y).toBeLessThanOrEqual(height - radius);
    }
    for (const { x, wide } of packs) {
      expect(x - wide / 2).toBeGreaterThanOrEqual(0);
      expect(x + wide / 2).toBeLessThanOrEqual(width);
    }
  });

  it.each([
    [700, 8],
    [936, 9],
    [1600, 11],
  ])("on %i pixels, their radius is %i", (width, radius) => {
    expect(layOut(PACKS, width).radius).toBe(radius);
  });

  it("they are smaller on a phone, when it keeps everybody in a line", () => {
    const many = Array.from({ length: 8 }, () => [8, 4, 0]);
    expect(layOut(PACKS, 330).radius).toBe(5.4);
    expect(layOut(named(many), 330).radius).toBe(6.2);
  });

  it("a line alone takes the whole width", () => {
    const [first, second, third] = layOut(PACKS, 900).packs;
    const between = second.left - first.left - first.wide;
    expect(between).toBeGreaterThan(100);
    expect(2 * first.left).toBeCloseTo(between, -1);
    expect(2 * (900 - third.left - third.wide)).toBeCloseTo(between, -1);
  });

  it("several lines start together", () => {
    const packs = named(Array.from({ length: 9 }, () => [8, 4, 0]));
    const lefts = layOut(packs, 900).packs.map(({ left }) => left);
    expect(lefts).toEqual([0, 142, 284, 426, 568, 710, 0, 142, 284]);
  });

  it("the last kind is in the middle of its pack", () => {
    const { beads, packs } = layOut(named([[30, 30, 10]]), 700);
    const far = (kind: number) =>
      Math.max(
        ...beads
          .filter((bead) => bead.kind === kind)
          .map((bead) => distance(bead, packs[0])),
      );
    expect(far(2)).toBeLessThan(far(1));
    expect(far(1)).toBeLessThan(far(0));
  });

  it("a bead stays the same when the packs change", () => {
    const names = (packs: typeof PACKS) =>
      layOut(packs, 700).beads.map(({ id, kind }) => `${id} ${kind}`);
    const apart = named([
      [45, 0, 0],
      [0, 41, 0],
      [0, 0, 14],
    ]);
    expect(names(apart)).toEqual(names(PACKS));
  });

  it.each([
    [328, [44, 44, 12]],
    [358, [34, 33, 33]],
    [358, [80, 20, 0]],
  ])(
    "everybody is in a single line on a phone of %i pixels: %j",
    (width, all) => {
      const { packs } = layOut(
        named(
          all.map((count, i) => all.map((_, k) => (i === k ? count : 0))),
          ["did a single thing", "did more on one day", "came back on a day"],
        ),
        width,
      );
      expect(new Set(packs.map(({ foot }) => foot)).size).toBe(1);
    },
  );

  it.each([
    [1, "South Korea", false], // a bit wider than its pack
    [2, "South Korea", true],
    [2, "United Kingdom", false],
    [2, "a b c d e f g h", false],
    [3, "United States of America", false],
    [3, "United Kingdom of Great Britain and Northern Ireland", false],
  ])(
    "has room for %i lines under a pack: %s, with an icon: %s",
    (lines, name, icon) => {
      const small = Array.from({ length: 6 }, () => [3, 0, 0]);
      const under = (first: { name: string; icon?: boolean }) => {
        const [pack, ...others] = named(small);
        const { packs } = layOut([{ ...pack, ...first }, ...others], 330);
        return packs[5].top - packs[0].foot;
      };
      expect(under({ name, icon }) - under({ name: "Peru" })).toBe(
        18 * (lines - 1),
      );
    },
  );

  it("the longest word of a name is not cut in two, unless it is very long", () => {
    const wideOf = (name: string) =>
      layOut(named([[1, 0, 0]], [name]), 330).packs[0].wide;
    expect(wideOf("Peru")).toBe(80);
    expect(wideOf("Netherlands")).toBe(88);
    expect(wideOf("Llanfairpwllgwyngyll")).toBe(112);
  });
});
