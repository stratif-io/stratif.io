import { staysStill } from "./use-tween";

/**
 * The lines that have just left a list fold under it, as they were, for `long` milliseconds. React
 * has finished with them: it is their last picture.
 */
export function foldAway(list: Element, gone: Element[], long: number) {
  if (!gone.length || staysStill()) return;
  const lines = document.createElement("div");
  // In another place, their own movements would start again.
  lines.className =
    "grid min-h-0 gap-3.5 overflow-hidden *:first:mt-3.5 **:animate-none! **:transition-none!";
  lines.append(...gone);
  const drawer = document.createElement("div");
  drawer.className = "grid grid-rows-[1fr] animate-fold";
  drawer.inert = true;
  drawer.append(lines);
  list.after(drawer);
  setTimeout(() => drawer.remove(), long);
}
