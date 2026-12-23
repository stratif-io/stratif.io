import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTween } from "../use-tween";

const allowMotion = (yes: boolean) =>
  vi
    .spyOn(window, "matchMedia")
    .mockReturnValue({ matches: !yes } as MediaQueryList);

const show = (first: number[][]) =>
  renderHook(({ target }) => useTween(target), {
    initialProps: { target: first },
  });

describe("useTween", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
    });
    allowMotion(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows the first numbers at once", () => {
    expect(show([[10, 20]]).result.current).toEqual([[10, 20]]);
  });

  it("goes from the last numbers to the new ones", () => {
    const { result, rerender } = show([[0]]);
    rerender({ target: [[100]] });
    act(() => void vi.advanceTimersByTime(100));
    const [[onTheWay]] = result.current;
    act(() => void vi.advanceTimersByTime(1000));
    expect([onTheWay > 0 && onTheWay < 100, result.current]).toEqual([
      true,
      [[100]],
    ]);
  });

  it("does not try to turn a figure into one of another shape", () => {
    const { result, rerender } = show([[0, 0]]);
    rerender({ target: [[100, 100, 100]] });
    expect(result.current).toEqual([[100, 100, 100]]);
  });

  it("stays still for people who asked for less motion", () => {
    allowMotion(false);
    const { result, rerender } = show([[0]]);
    rerender({ target: [[100]] });
    expect(result.current).toEqual([[100]]);
  });
});
