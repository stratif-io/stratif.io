import { describe, expect, it } from "vitest";
import { readLink, STORIES, writeLink } from "../scenario";

describe("the link of a page", () => {
  it.each(STORIES.map((story) => story.id))("tells the story of %s", (id) => {
    const read = readLink(`?story=${id}`);
    expect(read.story.id).toBe(id);
    expect(writeLink(read)).toBe(`?story=${id}`);
  });

  it("only holds what differs from the story", () => {
    const link =
      "?story=netflix&leave=0.2&moments=activity:3:2:0&journey=Open:0.5:0,Buy:0:0";
    expect(writeLink(readLink(link))).toBe(link);
  });

  it("can remove every moment of a story", () => {
    expect(readLink("?story=netflix&moments=").scenario.moments).toEqual([]);
  });

  it.each([
    "leave=7",
    "leave=x",
    "moments=war:1:2:3",
    "moments=arrivals:1",
    "journey=Bad name:0.5:0",
    "journey=",
  ])("ignores what it cannot read: %s", (setting) => {
    expect(readLink(`?story=netflix&${setting}`)).toEqual(
      readLink("?story=netflix"),
    );
  });

  it("starts with a story when it names none, or an unknown one", () => {
    expect(readLink("").story.id).toBe("online_store");
    expect(readLink("?story=atlantis").story.id).toBe("online_store");
  });
});
