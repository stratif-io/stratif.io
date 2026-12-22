import { useEffect, useState } from "react";
import { CONCEPTS, type Concept } from "./concepts";

type Settings<K extends Concept> = Record<K, number>;

interface State<K extends Concept> {
  settings: Settings<K>;
  /** The settings before the last concept moved, to show its impact. */
  before: Settings<K> | null;
  moved: K | null;
}

function readLink<K extends Concept>(concepts: readonly K[]): State<K> {
  const link = new URLSearchParams(window.location.search);
  const read = (concept: K) => {
    const { inLink, initial, min, max } = CONCEPTS[concept];
    const value = parseFloat(link.get(inLink) ?? "");
    return value >= min && value <= max ? value : initial;
  };
  const settings = Object.fromEntries(
    concepts.map((concept) => [concept, read(concept)]),
  ) as Settings<K>;
  return { settings, before: null, moved: null };
}

/** The settings of a page. The address always leads back to them. */
export function useLinkSettings<K extends Concept>(concepts: readonly K[]) {
  const [{ settings, before }, setState] = useState(() => readLink(concepts));

  // What belongs to the other pages stays in the link.
  const link = new URLSearchParams(window.location.search);
  for (const concept of concepts) {
    link.set(CONCEPTS[concept].inLink, String(settings[concept]));
  }
  const search = `?${link}`;

  useEffect(() => {
    window.history.replaceState(null, "", search);
  }, [search]);

  /** Moving the same concept again keeps the same point of comparison. */
  const move = (concept: K, value: number) =>
    setState((current) => ({
      settings: { ...current.settings, [concept]: value },
      before: current.moved === concept ? current.before : current.settings,
      moved: concept,
    }));

  return { settings, before, move, search };
}
