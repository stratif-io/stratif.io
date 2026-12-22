import { useState } from "react";

/** The formula whose dots are lit: pointed at, or else kept by a click. */
export function useGroup<G extends string>() {
  const [pinned, setPinned] = useState<G | null>(null);
  const [pointed, setPointed] = useState<G | null>(null);

  const stepProps = (group: G) => ({
    pressed: pinned === group,
    onPress: () => setPinned(pinned === group ? null : group),
    onPoint: (inside: boolean) => setPointed(inside ? group : null),
  });

  return { group: pointed ?? pinned, stepProps };
}
