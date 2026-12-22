import { afterEach, describe, expect, it, vi } from "vitest";
import { randomId } from "../random-id";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("randomId", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("works over plain HTTP, where browsers hide crypto.randomUUID", () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal("crypto", { getRandomValues });
    expect(randomId()).toMatch(UUID_V4);
  });

  it("never repeats itself", () => {
    expect(randomId()).not.toBe(randomId());
  });
});
