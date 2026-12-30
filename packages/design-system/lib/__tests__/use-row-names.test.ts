import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useRowNames } from "../use-row-names";

/** A list, then what each other one is called. */
const show = (...first: string[]) => {
  const { result, rerender } = renderHook((ids) => useRowNames(ids), {
    initialProps: first,
  });
  const change = (...ids: string[]) => {
    rerender(ids);
    return result.current;
  };
  return { first: result.current, change };
};

describe("useRowNames", () => {
  it("gives the rows of another list the names of those they replace", () => {
    const { first, change } = show("Iceland", "France", "Japan");
    expect(change("Mac", "Linux")).toEqual(first.slice(0, 2));
  });

  it("leaves its name to a row that others come around", () => {
    const { first, change } = show("Japan");
    expect(change("Iceland", "France", "Japan")[2]).toBe(first[0]);
  });

  it("leaves each name in its place, when the rows go to another one", () => {
    const { first, change } = show("Iceland", "France", "Japan");
    expect(change("Japan", "Iceland", "France")).toEqual(first);
    expect(change("Japan", "France")).toEqual(first.slice(0, 2));
  });

  it("never gives a name twice, even to rows that come back", () => {
    const { change } = show("Iceland", "France");
    change("Mac", "Linux");
    change("Japan", "Iceland");
    const names = change("Japan", "Iceland", "France", "Mac");
    expect(new Set(names).size).toBe(4);
  });
});
