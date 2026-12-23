import { describe, expect, it } from "vitest";
import { newUsers } from "@/model/audience";
import {
  readLink,
  scenarioOf,
  settingsFor,
  STORIES,
  writeLink,
} from "../scenario";

describe("the link of a page", () => {
  it.each(STORIES.map((story) => story.id))("tells the story of %s", (id) => {
    const read = readLink(`?story=${id}`);
    expect(read.story.id).toBe(id);
    expect(writeLink(read)).toBe(`?story=${id}&people=1`);
  });

  it("only holds what differs from the story", () => {
    const link =
      "?story=netflix&people=100&leave=0.2&moments=activity:3:2:0&journey=Open:0.5:0,Look:0.5:0.2,Buy:0:0:0.4";
    expect(writeLink(readLink(link))).toBe(link);
  });

  it("brings one person, unless it asks for a crowd that exists", () => {
    expect(readLink("?story=netflix").people).toBe(1);
    expect(readLink("?story=netflix&people=1000").people).toBe(1000);
    expect(readLink("?story=netflix&people=7").people).toBe(1);
  });

  it("can remove every moment of a story", () => {
    expect(readLink("?story=netflix&moments=").scenario.moments).toEqual([]);
  });

  it.each([
    "leave=7",
    "days=3",
    "leave=x",
    "moments=war:1:2:3",
    "moments=arrivals:1",
    "journey=Bad name:0.5:0",
    "journey=Open:1:0,Look:1:0,Buy:0.8:0:0.4",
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

describe("the arrivals of a story", () => {
  const total = (settings: ReturnType<typeof settingsFor>, days: number) =>
    newUsers(settings, days - 1).reduce((sum, users) => sum + users, 0);

  it.each(STORIES.map((story) => [story.id, story] as const))(
    "bring as many people as asked in %s",
    (_, story) => {
      const usual = scenarioOf(story);
      const settings = settingsFor({ story, people: 100 }, usual);
      expect(total(settings, usual.days)).toBeCloseTo(100);
    },
  );

  it("bring more of them when each invites more", () => {
    const [story] = STORIES;
    const viral = { ...scenarioOf(story), invites: 0.5 };
    const settings = settingsFor({ story, people: 100 }, viral);
    expect(total(settings, viral.days)).toBeGreaterThan(150);
  });
});
