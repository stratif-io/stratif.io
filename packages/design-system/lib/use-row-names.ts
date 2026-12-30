import { useState } from "react";

/** Nothing has left the first list, and nothing has changed places: some rows came. */
function isMore(before: string[], now: string[]) {
  let found = 0;
  for (const id of now) if (id === before[found]) found++;
  return found === before.length;
}

/**
 * A name for each row of a list, to use as its key. When another list comes, its
 * rows take the names of those they replace: they change where they are, instead
 * of being drawn again. Those that others come around keep their own.
 */
export function useRowNames(ids: string[]): string[] {
  const [{ rows, lists }, setSeen] = useState(() => ({
    rows: ids.map((id) => ({ id, name: id })),
    lists: 1,
  }));
  if (rows.length === ids.length && rows.every(({ id }, i) => id === ids[i]))
    return rows.map(({ name }) => name);

  const known = new Map(rows.map(({ id, name }) => [id, name]));
  const stay = isMore([...known.keys()], ids);
  const named = ids.map((id, i) => ({
    id,
    // Another row may have the name of this one, from an older list.
    name: (stay ? known.get(id) : rows[i]?.name) ?? `${id} ${lists}`,
  }));
  setSeen({ rows: named, lists: lists + 1 });
  return named.map(({ name }) => name);
}
