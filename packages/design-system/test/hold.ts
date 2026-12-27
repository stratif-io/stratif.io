import { fireEvent } from "@testing-library/react";

/** The pointer is held down from one place to another. Gives what releases it. */
export function hold(element: Element, from: number, to: number) {
  fireEvent.pointerDown(element, { clientX: from, button: 0 });
  fireEvent.pointerMove(element, { clientX: to, buttons: 1 });
  return () => {
    fireEvent.pointerUp(element, { clientX: to });
    fireEvent.click(element, { clientX: to });
  };
}
