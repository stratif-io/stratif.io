import type { KeyboardEvent } from "react";

const SIDES: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
const ALL: Record<string, number> = { ...SIDES, ArrowDown: 1, ArrowUp: -1 };

/**
 * The arrows open the next tab of a `tablist`, or take the next choice of a `radiogroup`, as in
 * a form. With another key they are for the browser: it goes back.
 */
export function takeNext(event: KeyboardEvent<HTMLElement>) {
  const { currentTarget: row, target } = event;
  const isTabs = row.getAttribute("role") === "tablist";
  const step = (isTabs ? SIDES : ALL)[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault(); // the page does not scroll
  const all = [
    ...row.querySelectorAll<HTMLElement>(
      isTabs ? "[role=tab]" : "[role=radio]",
    ),
  ];
  const at = all.indexOf(target as HTMLElement);
  const next = all[(at + step + all.length) % all.length];
  next.focus();
  next.click();
}
