import { afterEach, describe, expect, it, vi } from "vitest";
import { allowMotion, withMotion } from "../../test/motion";
import { goAlong } from "../go-along";

/** A page 600 pixels high, and something in it that can grow. */
function page(at: { top: number; height: number }) {
  const box = document.createElement("div");
  const one = document.createElement("p");
  box.style.overflowY = "auto";
  box.append(one);
  document.body.append(box);
  const place = (top: number, height: number) =>
    ({ top, height, bottom: top + height }) as DOMRect;
  box.getBoundingClientRect = () => place(0, 600);
  one.getBoundingClientRect = () => place(at.top - box.scrollTop, at.height);
  return { box, one };
}
const wait = (time: number) => vi.advanceTimersByTime(time);

describe("goAlong", () => {
  withMotion();
  afterEach(() => document.body.replaceChildren());

  it("shows what grows to its end, and arrives with it", () => {
    const at = { top: 500, height: 50 };
    const { box, one } = page(at);
    goAlong(one, 400);
    wait(200);
    const half = box.scrollTop;
    at.height = 300;
    wait(250);
    expect(half).toBeLessThan(100);
    expect(box.scrollTop).toBeCloseTo(224); // 24 pixels under it
  });

  it("never hides the start of what is higher than the page", () => {
    const { box, one } = page({ top: 500, height: 2000 });
    goAlong(one, 400);
    wait(450);
    expect(box.scrollTop).toBe(476);
  });

  it("stays where it is when all of it can be seen", () => {
    const { box, one } = page({ top: 100, height: 200 });
    goAlong(one, 400);
    wait(450);
    expect(box.scrollTop).toBe(0);
  });

  it("starts from where it was seen, when something above it has pushed it", () => {
    const { box, one } = page({ top: 530, height: 300 });
    goAlong(one, 400, 30);
    expect(box.scrollTop).toBe(30);
    wait(450);
    expect(box.scrollTop).toBeCloseTo(254);
  });

  it("goes there at once for people who asked for less motion, as soon as it has its height", () => {
    allowMotion(false);
    const at = { top: 500, height: 100 };
    const { box, one } = page(at);
    goAlong(one, 400);
    expect(box.scrollTop).toBe(24);
    at.height = 300;
    wait(20);
    expect(box.scrollTop).toBe(224);
  });

  it("leaves the page to somebody who scrolls it", () => {
    const { box, one } = page({ top: 500, height: 300 });
    goAlong(one, 400);
    wait(100);
    box.dispatchEvent(new Event("wheel"));
    const here = box.scrollTop;
    wait(400);
    expect(box.scrollTop).toBe(here);
  });
});
