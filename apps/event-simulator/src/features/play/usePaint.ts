import { useMemo } from "react";

/** Colours of the theme for a canvas, which does not know its variables. */
export function usePaint() {
  // Emptied when the theme changes, which is when `dark` comes or goes.
  return useMemo(() => {
    const paints = new Map<string, string>();
    let theme = "";
    return (element: Element) => {
      const { className } = document.documentElement;
      if (className !== theme) paints.clear();
      theme = className;
      const style = getComputedStyle(element);
      return (color: string) => {
        const known = paints.get(color);
        if (known) return known;
        const plain = color.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
          style.getPropertyValue(name).trim(),
        );
        paints.set(color, plain);
        return plain;
      };
    };
  }, []);
}
