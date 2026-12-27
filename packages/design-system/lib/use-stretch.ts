import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";

/** From one period to another, both included. */
export type Stretch = [first: number, last: number];

/** What the figures say of it, except where there is only a finger. */
export const ZOOM = "drag to zoom in";
export const RELEASE = "release to zoom in";

/**
 * The periods that the pointer goes over while it is held down. `onStretch` has them when it is
 * released, and there is no click then. A finger holds nothing: it reads the figure, and moves the
 * page.
 */
export function useStretch(
  periodAt: (event: MouseEvent) => number,
  onStretch?: (first: number, last: number) => void,
) {
  const [held, setHeld] = useState<{ from: number; to: number } | null>(null);
  // The click that ends a stretch, or one that was left, is not for the figure.
  const isSpent = useRef(false);
  const stretch: Stretch | null =
    held && held.from !== held.to
      ? [Math.min(held.from, held.to), Math.max(held.from, held.to)]
      : null;

  const isHeld = held !== null;
  useEffect(() => {
    if (!isHeld) return;
    const leave = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setHeld(null);
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [isHeld]);

  const hold = onStretch && {
    onPointerDown: (event: PointerEvent) => {
      isSpent.current = false;
      if (event.button !== 0 || event.pointerType === "touch") return;
      const at = periodAt(event);
      setHeld({ from: at, to: at });
    },
    onPointerMoveCapture: (event: PointerEvent) => {
      if (!held) return;
      // It was released where we could not see it.
      if (event.buttons % 2 === 0) return setHeld(null);
      const to = periodAt(event);
      if (to === held.to) return;
      setHeld({ ...held, to });
      isSpent.current = true;
      // Not before: a click would lose the part of the figure that it is on.
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: () => {
      if (stretch) onStretch(...stretch);
      setHeld(null);
    },
    onPointerCancel: () => setHeld(null),
    onClickCapture: (event: MouseEvent) => {
      if (isSpent.current) event.stopPropagation();
      isSpent.current = false;
    },
  };
  return { stretch, hold };
}
