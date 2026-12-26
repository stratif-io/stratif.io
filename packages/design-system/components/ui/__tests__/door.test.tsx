import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Door } from "../door";

const door = (answer: string | null) => {
  const onOpen = vi.fn();
  render(
    <Door about="Conversion" answer={answer} href="/funnel" onOpen={onOpen}>
      <p>A small figure</p>
    </Door>,
  );
  return { onOpen, link: screen.getByRole("link") };
};

it("is a link that says what it is about and answers, over its figure", () => {
  const { link } = door("2,521 people stop before “Invited teammate”");
  expect(link).toHaveAttribute("href", "/funnel");
  expect(link).toHaveTextContent(
    /^Conversion2,521 people stop before “Invited teammate”$/,
  );
  // The figure can have links of its own.
  expect(link).not.toContainElement(screen.getByText("A small figure"));
});

it("opens in this page, unless somebody wants a new tab", async () => {
  const { link, onOpen } = door("Everybody goes all the way");
  await userEvent.click(link);
  fireEvent.click(link, { metaKey: true });
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("waits for its answer without a figure", () => {
  const { link } = door(null);
  expect(link).toHaveTextContent("ConversionAsking your warehouse");
  expect(screen.queryByText("A small figure")).not.toBeInTheDocument();
});
