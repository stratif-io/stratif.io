import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionPage } from "../SessionPage";

const open = (query = "") => {
  window.history.replaceState(null, "", `/session${query}`);
  render(<SessionPage />);
};
const step = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });
const JOURNEY =
  "?arrivals=10&invites=0&leave=0&difference=0&activity=1&weekend=1&sessions=2&moments=&journey=Visit:0.5:0.5,Cart:0.4:0,Buy:0:0";

it("shows the funnel of the store, with the maths already there", () => {
  open();
  expect(step("Conversion")).toHaveTextContent("6.3%");
  expect(screen.getAllByRole("img", { name: /sessions/ })).toHaveLength(5);
});

it("goes from one session to a whole day", () => {
  open(JOURNEY);
  expect(step("Conversion")).toHaveTextContent("20.0%");
  // Two visits, half a cart, a fifth of a purchase.
  expect(step("Events per session")).toHaveTextContent("2.7");
  // 610 users on day 60, twice a day, a fifth of the time.
  expect(step("Buy per day")).toHaveTextContent("244");
});

it("counts the same sessions in the funnel and beside the formula", () => {
  open();
  const lane = screen.getByRole("img", { name: /PurchaseCompleted/ });
  const [, reached] = /(\d+) sessions/.exec(lane.getAttribute("aria-label")!)!;
  expect(step("Conversion")).toHaveTextContent(`${reached} of 1,000`);
});

it("shows the impact of one step on the whole", async () => {
  open(JOURNEY);
  screen.getByRole("slider", { name: "Visit to Cart" }).focus();
  await userEvent.keyboard("{End}");
  expect(step("Conversion")).toHaveTextContent("+20.0 pts");
  expect(window.location.search).toContain("journey=Visit:1:0.5");
});

it("says which step is worth fixing first", () => {
  open(JOURNEY);
  const [first] = screen.getAllByRole("listitem");
  expect(first).toHaveTextContent("Cart to Buy");
});
