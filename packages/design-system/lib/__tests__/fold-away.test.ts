import { afterEach, describe, expect, it } from "vitest";
import { allowMotion, wait, withMotion } from "../../test/motion";
import { foldAway } from "../fold-away";

/** A list of three lines, that the last two have just left. */
function cut() {
  document.body.innerHTML = "<ol><li>A</li><li>B</li><li>C</li></ol>";
  const list = document.querySelector("ol")!;
  const gone = [...list.children].slice(1);
  for (const line of gone) line.remove();
  foldAway(list, gone, 400);
  return list;
}

describe("foldAway", () => {
  withMotion();
  afterEach(() => document.body.replaceChildren());

  it("folds the lines that leave a list under those that stay", () => {
    const drawer = cut().nextElementSibling;
    expect(drawer).toHaveTextContent(/^BC$/);
    expect(drawer).toHaveProperty("inert", true);
    wait(400);
    expect(document.body).toHaveTextContent(/^A$/);
  });

  it("does nothing for people who asked for less motion", () => {
    allowMotion(false);
    expect(cut().nextElementSibling).toBeNull();
  });
});
