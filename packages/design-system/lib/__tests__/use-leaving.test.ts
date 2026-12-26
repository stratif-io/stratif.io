import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowMotion } from "../../test/motion";
import { useLeaving } from "../use-leaving";

const [MAC, LINUX, PAGE] = ["Mac", "Linux", "/"].map((name) => ({ name }));
const show = (...first: { name: string }[]) => {
  const { result, rerender, unmount } = renderHook(
    (items) => useLeaving(items),
    { initialProps: first },
  );
  return {
    unmount,
    now: () => result.current,
    change: (...items: { name: string }[]) => rerender(items),
  };
};
const wait = (time: number) => act(() => void vi.advanceTimersByTime(time));

describe("useLeaving", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    allowMotion();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps what is not there any more, as it was", () => {
    const { now, change } = show({ ...MAC, colour: "gold" } as typeof MAC);
    change(PAGE);
    expect(now()).toEqual([
      PAGE,
      { name: "Mac", colour: "gold", isGone: true },
    ]);
  });

  it("but only for a moment", () => {
    const { now, change } = show(MAC);
    change(PAGE);
    wait(1000);
    expect(now()).toEqual([PAGE]);
  });

  it("does not have twice what comes back", () => {
    const { now, change } = show(MAC, LINUX);
    change(LINUX);
    change(MAC, LINUX);
    expect(now()).toEqual([MAC, LINUX]);
  });

  it("nor what goes away twice", () => {
    const { now, change } = show(MAC);
    change(PAGE);
    change(MAC, PAGE);
    change(PAGE);
    expect(now()).toEqual([PAGE, { ...MAC, isGone: true }]);
  });

  it("keeps nothing for people who asked for less motion", () => {
    allowMotion(false);
    const { now, change } = show(MAC);
    change(PAGE);
    expect(now()).toEqual([PAGE]);
  });

  it("forgets them when the figure itself is gone", () => {
    const { change, unmount } = show(MAC);
    change(PAGE);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
