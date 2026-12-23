export interface SqlPart {
  text: string;
  /** Grammar can be read past; a word comes from the question. */
  kind?: "grammar" | "word";
  /** Which word of the question. */
  word?: string;
}

/** What each word of the question looks like in the query. */
export type SqlWords = Record<string, string[]>;

const GRAMMAR =
  "SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL|GROUP BY|ORDER BY|PARTITION BY|OVER|DESC|ASC|AS|WITH|INNER JOIN|LEFT JOIN|CROSS JOIN|JOIN|LATERAL|ON|DISTINCT|LIMIT|OFFSET|UNION ALL|CASE|WHEN|THEN|ELSE|END|BETWEEN|HAVING";
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Cuts a query into what its reader looks for, and what they can skip. */
export function sqlParts(sql: string, words: SqlWords = {}): SqlPart[] {
  const wordOf = new Map(
    Object.entries(words).flatMap(([word, texts]) =>
      texts.map((text) => [text, word] as const),
    ),
  );
  const wanted = [...wordOf.keys()]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escape);
  const tokens = new RegExp(
    [...wanted, "'(?:[^']|'')*'", "--[^\\n]*", `\\b(?:${GRAMMAR})\\b`].join(
      "|",
    ),
    "g",
  );

  const parts: SqlPart[] = [];
  const add = (part: SqlPart) => {
    const last = parts[parts.length - 1];
    if (last && !last.kind && !part.kind) last.text += part.text;
    else if (part.text) parts.push(part);
  };
  let at = 0;
  for (const match of sql.matchAll(tokens)) {
    const text = match[0];
    const word = wordOf.get(text);
    add({ text: sql.slice(at, match.index) });
    if (word) add({ text, kind: "word", word });
    else if (text.startsWith("'")) add({ text });
    else add({ text, kind: "grammar" });
    at = match.index + text.length;
  }
  add({ text: sql.slice(at) });
  return parts;
}
