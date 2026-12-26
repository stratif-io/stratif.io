import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowMotion } from "../../test/motion";
import { useTween, type Tween } from "../use-tween";

const show = (first: number[][], tween?: Tween) => {
  const { result, rerender } = renderHook(
    ([target, more]: [number[][], Tween?]) => useTween(target, more),
    { initialProps: [first, tween] },
  );
  return {
    now: () => result.current,
    change: (target: number[][], tween?: Tween) => rerender([target, tween]),
  };
};
const wait = (time: number) => act(() => void vi.advanceTimersByTime(time));

describe("useTween", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
    });
    allowMotion();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows the first numbers at once", () => {
    expect(show([[10, 20]]).now()).toEqual([[10, 20]]);
  });

  it("goes from the last numbers to the new ones", () => {
    const { now, change } = show([[0]]);
    change([[100]]);
    wait(100);
    const [[onTheWay]] = now();
    wait(1000);
    expect([onTheWay > 0 && onTheWay < 100, now()]).toEqual([true, [[100]]]);
  });

  it("turns back from where it is", () => {
    const { now, change } = show([[0]]);
    change([[100]]);
    wait(100);
    const onTheWay = now();
    change([[0]]);
    expect(now()).toEqual(onTheWay);
  });

  it("does not try to turn a row into one of another length", () => {
    const { now, change } = show([[0, 0]]);
    change([[100, 100, 100]]);
    expect(now()).toEqual([[100, 100, 100]]);
  });

  it("follows a row by its name, wherever it goes", () => {
    const { now, change } = show([[10], [20]], { names: ["Mac", "Linux"] });
    change([[30], [40]], { names: ["Linux", "Mac"] });
    expect(now()).toEqual([[20], [10]]);
  });

  it("opens a row that was not there", () => {
    const start = () => [0];
    const { now, change } = show([[10]], { names: ["Mac"], start });
    change([[30], [40]], { names: ["Linux", "Mac"], start });
    expect(now()).toEqual([[0], [10]]);
  });

  it("does not move for a window of another size", () => {
    const { now, change } = show([[10]], { of: "events" });
    change([[20]], { of: "events" });
    expect(now()).toEqual([[20]]);
  });

  it("and goes on, when that happens on the way", () => {
    const { now, change } = show([[0]], { of: "events" });
    change([[100]], { of: "people" });
    wait(100);
    const [[before]] = now();
    change([[200]], { of: "people" });
    expect(now()).toEqual([[2 * before]]);
  });

  it("stays still for people who asked for less motion", () => {
    allowMotion(false);
    const { now, change } = show([[0]]);
    change([[100]]);
    expect(now()).toEqual([[100]]);
  });
});
