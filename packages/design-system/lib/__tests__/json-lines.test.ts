import { describe, expect, it } from "vitest";
import { jsonLines } from "../json-lines";

const written = (...asked: Parameters<typeof jsonLines>) =>
  jsonLines(...asked).map(
    ({ depth, name, text }) =>
      " ".repeat(depth) + (name ? `${name}: ` : "") + text,
  );

describe("jsonLines", () => {
  it("writes each field on its line, and a short list on one", () => {
    const answer = { name: "Shop", days: [1, 2, 3], none: [], nobody: null };
    expect(written(answer)).toEqual([
      "{",
      ' name: "Shop",',
      " days: [1, 2, 3],",
      " none: [],",
      " nobody: null",
      "}",
    ]);
  });

  it("shows the first rows of a long table, and counts the others", () => {
    const rows = Array.from({ length: 100 }, (_, i) => [`day ${i}`, i]);
    expect(written({ rows })).toEqual([
      "{",
      " rows: [",
      '  ["day 0", 0],',
      '  ["day 1", 1],',
      '  ["day 2", 2],',
      "  … 97 more",
      " ]",
      "}",
    ]);
  });

  it("opens the first object of a list, the others are the same", () => {
    const data = [
      { date: "2026-12-01", value: 12 },
      { date: "2026-12-02", value: 9 },
    ];
    expect(written(data)).toEqual([
      "[",
      " {",
      '  date: "2026-12-01",',
      "  value: 12",
      " },",
      ' { "date": "2026-12-02", "value": 9 }',
      "]",
    ]);
  });

  it("cuts a long list of numbers where its line ends", () => {
    const [line] = written(Array.from({ length: 400 }, (_, i) => 1000 + i));
    expect(line).toMatch(/^\[1000, 1001, .*, … 3\d\d more\]$/);
    expect(line.length).toBeLessThan(90);
  });

  it("says what each field is, once", () => {
    const notes: Record<string, string> = {
      data: "One for each day",
      "data.[].date": "The day",
    };
    const data = [{ date: "2026-12-01" }, { date: "2026-12-02" }];
    const lines = jsonLines({ data }, (path) => notes[path.join(".")]);
    expect(lines.filter(({ note }) => note)).toEqual([
      { depth: 1, name: "data", text: "[", note: "One for each day" },
      { depth: 3, name: "date", text: '"2026-12-01"', note: "The day" },
    ]);
  });
});
