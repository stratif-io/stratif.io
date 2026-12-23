import { afterEach, beforeEach, vi } from "vitest";

/** jsdom has no layout: gives every element a size, so that figures draw. */
export function withBox(width: number, height: number) {
  beforeEach(() => {
    const size = { clientWidth: width, clientHeight: height };
    for (const [name, value] of Object.entries(size))
      vi.spyOn(
        HTMLElement.prototype,
        name as "clientWidth" | "clientHeight",
        "get",
      ).mockReturnValue(value);
  });
  afterEach(() => void vi.restoreAllMocks());
}
