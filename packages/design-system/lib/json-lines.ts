/** One line of a JSON that somebody reads. */
export interface JsonLine {
  depth: number;
  /** The field that it starts, if any. */
  name?: string;
  text: string;
  /** What this field is. */
  note?: string;
}

/** What a field is, by the way to it: `["data", "[]", "date"]`. */
export type NoteOf = (path: string[]) => string | undefined;

const WIDTH = 72; // characters, for what stays on one line
const ROWS = 3; // of a list, the others are counted

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isPlain = (value: unknown) => typeof value !== "object" || value === null;
const more = (left: number) => `… ${left} more`;

/** The same, on a single line: `{ "date": "2026-12-01", "value": 12 }`. */
function inOne(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inOne).join(", ")}]`;
  if (!isObject(value)) return JSON.stringify(value) ?? "null";
  const fields = Object.entries(value).map(
    ([name, one]) => `"${name}": ${inOne(one)}`,
  );
  return fields.length ? `{ ${fields.join(", ")} }` : "{}";
}

/** A list of numbers or of names, up to where its line ends. */
function cut(values: unknown[]): string {
  let shown = 0;
  for (let width = 0; shown < values.length; shown++) {
    width += inOne(values[shown]).length + 2;
    if (width > WIDTH && shown > 0) break;
  }
  const left = values.length - shown;
  const said = values.slice(0, shown).map(inOne);
  return `[${[...said, ...(left ? [more(left)] : [])].join(", ")}]`;
}

/**
 * A JSON as somebody reads it: a field on each line, the first rows of a list, and how many come
 * after them. `noteOf` says what a field is: a list says it for its first object only.
 */
export function jsonLines(
  value: unknown,
  noteOf: NoteOf = () => undefined,
): JsonLine[] {
  const read = (
    value: unknown,
    path: string[],
    depth: number,
    name: string | undefined,
    end: string,
  ): JsonLine[] => {
    const note = noteOf(path);
    const line = (text: string): JsonLine => ({
      depth,
      text,
      ...(name !== undefined && { name }),
      ...(note && name !== undefined && { note }),
    });
    if (Array.isArray(value)) {
      if (value.every(isPlain)) return [line(cut(value) + end)];
      const rows = value.slice(0, ROWS);
      const said = rows.filter(
        (row, i) => i === 0 || inOne(row).length <= WIDTH,
      );
      const left = value.length - said.length;
      const inside = said.flatMap((row, i): JsonLine[] => {
        const comma = i < said.length - 1 || left ? "," : "";
        // The others have the same fields as the first one.
        return i && isObject(row)
          ? [{ depth: depth + 1, text: inOne(row) + comma }]
          : read(row, [...path, "[]"], depth + 1, undefined, comma);
      });
      if (left) inside.push({ depth: depth + 1, text: more(left) });
      return [line("["), ...inside, { depth, text: `]${end}` }];
    }
    if (isObject(value) && Object.keys(value).length) {
      const fields = Object.entries(value);
      const inside = fields.flatMap(([name, one], i) =>
        read(
          one,
          [...path, name],
          depth + 1,
          name,
          i < fields.length - 1 ? "," : "",
        ),
      );
      return [line("{"), ...inside, { depth, text: `}${end}` }];
    }
    return [line(inOne(value) + end)];
  };
  return read(value, [], 0, undefined, "");
}
