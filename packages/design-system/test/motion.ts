import { vi } from "vitest";

/** The tests have no motion, unless they ask for it. */
export const allowMotion = (yes = true) =>
  vi
    .spyOn(window, "matchMedia")
    .mockReturnValue({ matches: !yes } as MediaQueryList);
