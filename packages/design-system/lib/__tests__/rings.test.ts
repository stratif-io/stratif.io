import { describe, expect, it } from "vitest";
import { ringsIn, roundUnder, seatsFor } from "../rings";

const rows = (...totals: number[]) =>
  totals.map((total, i) => ({ name: "ABCDEFGHIJ"[i], total }));
const names = (seats: { name: string }[][]) =>
  seats.map((some) => some.map(({ name }) => name).join(""));

describe("seatsFor", () => {
  it("gives a place to every value when there are enough", () => {
    expect(names(seatsFor(rows(50, 30, 20, 10), 4))).toEqual(["ABCD", ""]);
  });

  it("keeps the last place for all the others", () => {
    expect(names(seatsFor(rows(30, 20, 20, 10, 10, 10), 4))).toEqual([
      "ABC",
      "DEF",
    ]);
  });

  it("gives no place to what is under one percent, after the third", () => {
    const small = rows(9900, 40, 30, 20, 10);
    expect(names(seatsFor(small, 9))).toEqual(["ABC", "DE"]);
  });

  it("never puts one value alone with the others", () => {
    expect(names(seatsFor(rows(9900, 40, 30, 20), 9))).toEqual(["ABCD", ""]);
  });

  it("always has a place for the one to look at", () => {
    const many = rows(30, 20, 20, 10, 10, 10);
    expect(names(seatsFor(many, 4, "E"))[0]).toBe("ABE");
  });
});

describe("ringsIn", () => {
  const sizes = { widest: 80, least: 30, pad: 10 };

  it("gives its full width to the biggest ring when there is room", () => {
    const { radius, heights } = ringsIn({
      ...sizes,
      rows: [
        [100, 25],
        [4, 0],
      ],
    });
    expect([[100, 25, 0].map(radius), heights]).toEqual([
      [40, 20, 0],
      [90, 30],
    ]);
  });

  it("makes a ribbon as thick as its number", () => {
    const { radius } = ringsIn({ ...sizes, rows: [[100, 25]], power: 1 });
    expect([radius(100), radius(25)]).toEqual([40, 10]);
  });

  it("shrinks every ring as much until the rows have room", () => {
    const { radius, heights } = ringsIn({
      ...sizes,
      rows: [[100], [100]],
      room: 120,
    });
    expect([Math.round(radius(100)), heights.map(Math.round)]).toEqual([
      25,
      [60, 60],
    ]);
  });

  it("spreads the rows a little when there is too much room", () => {
    const rows = [[100], [100]];
    const heightsIn = (room: number) =>
      ringsIn({ ...sizes, rows, room }).heights;
    expect([heightsIn(200), heightsIn(900)]).toEqual([
      [100, 100],
      [114, 114],
    ]);
  });

  it("never makes them too small to be read, even without any room", () => {
    const { radius } = ringsIn({ ...sizes, rows: [[100], [100]], room: 0 });
    expect(radius(100)).toBe(9);
  });

  it("never lets a number disappear", () => {
    const rows = [[1_000_000]];
    const ofOne = ({ radius }: ReturnType<typeof ringsIn>) => radius(1);
    expect([
      ofOne(ringsIn({ ...sizes, rows })),
      ofOne(ringsIn({ ...sizes, rows, power: 1 })),
    ]).toEqual([1.6, 0.5]);
  });

  it("does not make a big ring of one or two things", () => {
    const { radius } = ringsIn({ ...sizes, rows: [[2]] });
    expect(radius(2)).toBeLessThan(17);
  });

  it("but can for a small amount: it is no number of things", () => {
    const { radius } = ringsIn({ ...sizes, rows: [[0.5]] });
    expect(radius(0.5)).toBe(40);
  });
});

describe("roundUnder", () => {
  it("is the last round number before another one", () => {
    expect([1, 4.9, 7, 24, 199, 0.07].map(roundUnder)).toEqual([
      1, 2, 5, 20, 100, 0.05,
    ]);
  });
});
