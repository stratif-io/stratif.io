import type { MouseEvent } from "react";

/** The browser opens this link itself: in a new tab, or in a new window. */
export const isForBrowser = (event: MouseEvent) =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
