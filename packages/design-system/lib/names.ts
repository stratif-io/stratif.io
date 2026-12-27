/** Names that can go to the line, where nobody can measure them: no DOM, no React. */

/** The parts of a name that has no space: "CheckoutStarted", "checkout_started". */
export const partsOf = (name: string) =>
  name.replace(/[a-z\d](?=[A-Z])|[_./:-]/g, "$&\n").split("\n");

const SPACE = 4;

/** How many lines some words take, from how wide each one is. */
export function linesOf(words: number[], wide: number): number {
  let [lines, taken] = [1, 0];
  for (const word of words) {
    if (taken && taken + SPACE + word > wide) [lines, taken] = [lines + 1, 0];
    taken += word + (taken && SPACE);
  }
  return lines;
}
