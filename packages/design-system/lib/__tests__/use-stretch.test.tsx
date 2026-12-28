import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStretch } from "../use-stretch";

const [take, click] = [vi.fn(), vi.fn()];

/** Ten periods, each of ten pixels. */
function Figure() {
  const { stretch, hold } = useStretch(
    ({ clientX }) => Math.floor(clientX / 10),
    take,
  );
  return (
    <div data-testid="figure" {...hold} onClick={click}>
      {stretch?.join(" to ")}
    </div>
  );
}

const figure = () => screen.getByTestId("figure");
const press = (clientX: number, more = {}) =>
  fireEvent.pointerDown(figure(), { clientX, button: 0, ...more });
const move = (clientX: number, more = {}) =>
  fireEvent.pointerMove(figure(), { clientX, buttons: 1, ...more });
/** A browser sends a click after it. */
const release = () => {
  fireEvent.pointerUp(figure());
  fireEvent.click(figure());
};

describe("the periods that the pointer goes over", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    render(<Figure />);
  });

  it("are taken when it is released, and it is no click", () => {
    press(22);
    move(58);
    expect(figure()).toHaveTextContent("2 to 5");
    release();
    expect(take.mock.calls).toEqual([[2, 5]]);
    expect(click).not.toHaveBeenCalled();
    expect(figure()).toBeEmptyDOMElement();
  });

  it("are in their order when it goes back in time", () => {
    press(58);
    move(22);
    release();
    expect(take.mock.calls).toEqual([[2, 5]]);
  });

  it("are not there for a click, even if it shakes", () => {
    press(22);
    move(24);
    expect(figure()).toBeEmptyDOMElement();
    release();
    expect(take).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledOnce();
  });

  it("are left with Escape, or by going back to the first one", () => {
    press(22);
    move(58);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(figure()).toBeEmptyDOMElement();
    release();
    press(22);
    move(58);
    move(22);
    release();
    expect([take.mock.calls, click.mock.calls]).toEqual([[], []]);
  });

  it("are forgotten when it was released elsewhere", () => {
    press(22);
    move(58, { buttons: 0 });
    expect(figure()).toBeEmptyDOMElement();
  });

  it.each([{ pointerType: "touch" }, { button: 2 }])(
    "are not for %j, which does something else",
    (pointer) => {
      press(22, pointer);
      move(58, pointer);
      expect(figure()).toBeEmptyDOMElement();
    },
  );

  it("let the next click go through", () => {
    press(22);
    move(58);
    fireEvent.pointerUp(figure());
    press(22);
    release();
    expect(click).toHaveBeenCalledOnce();
  });
});
