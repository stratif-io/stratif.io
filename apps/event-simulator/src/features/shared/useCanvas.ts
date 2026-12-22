import { useEffect, useRef, useState } from "react";

/** A canvas as wide as its place, sharp, and that knows the theme. */
export function useCanvas(
  heightFor: (width: number) => number,
  draw: (
    context: CanvasRenderingContext2D,
    width: number,
    paint: (color: string) => string,
  ) => void,
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  const height = heightFor(width);

  useEffect(() => {
    const element = ref.current!;
    if (width === 0) return;
    const ratio = window.devicePixelRatio;
    element.width = width * ratio;
    element.height = height * ratio;
    const context = element.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);

    // A canvas does not know the variables of the theme.
    const style = getComputedStyle(element);
    const paints = new Map<string, string>();
    const paint = (color: string) => {
      const known = paints.get(color);
      if (known) return known;
      const plain = color.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
        style.getPropertyValue(name).trim(),
      );
      paints.set(color, plain);
      return plain;
    };
    draw(context, width, paint);
  });

  return { ref, height };
}
