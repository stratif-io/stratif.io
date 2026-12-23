import { describe, expect, it } from "vitest";
import { sqlParts } from "../sql-parts";

describe("sqlParts", () => {
  it("sets the grammar apart from the rest", () => {
    expect(sqlParts("SELECT user_id FROM events")).toEqual([
      { text: "SELECT", kind: "grammar" },
      { text: " user_id " },
      { text: "FROM", kind: "grammar" },
      { text: " events" },
    ]);
  });

  it("finds the words of the question", () => {
    expect(
      sqlParts("WHERE country = 'France'", { country: ["'France'"] }),
    ).toEqual([
      { text: "WHERE", kind: "grammar" },
      { text: " country = " },
      { text: "'France'", kind: "word", word: "country" },
    ]);
  });

  it("does not look for grammar inside a text", () => {
    expect(sqlParts("'Select a plan'")).toEqual([{ text: "'Select a plan'" }]);
  });

  it("prefers the longest of two words", () => {
    expect(
      sqlParts("COUNT(DISTINCT user_id)", {
        split: ["user_id"],
        measure: ["COUNT(DISTINCT user_id)"],
      }),
    ).toEqual([
      { text: "COUNT(DISTINCT user_id)", kind: "word", word: "measure" },
    ]);
  });
});
