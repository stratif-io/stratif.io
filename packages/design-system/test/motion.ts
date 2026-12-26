import { act } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

/** What people asked their computer for. */
export const allowMotion = (yes: boolean) =>
  vi
    .spyOn(window, "matchMedia")
    .mockReturnValue({ matches: !yes } as MediaQueryList);

/**
 * Figures move in these tests, which they do not in the others. Time only goes
 * on with `wait`: a slow machine changes nothing.
 */
export function withMotion() {
  beforeEach(() => {
    vi.useFakeTimers();
    allowMotion(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
}

export const wait = (time: number) =>
  act(() => void vi.advanceTimersByTime(time));
