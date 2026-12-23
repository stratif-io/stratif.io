import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Door } from "../door";

const door = (answer: string | null) => {
  const onOpen = vi.fn();
  render(
    <Door
      question="Where do they stop?"
      answer={answer}
      href="/funnel"
      onOpen={onOpen}
    >
      <p>A small figure</p>
    </Door>,
  );
  return { onOpen, link: screen.getByRole("link") };
};

it("is a link that asks, answers and shows", () => {
  const { link } = door("2,521 people stop before “Invited teammate”");
  expect(link).toHaveAttribute("href", "/funnel");
  expect(link).toHaveTextContent(
    "Where do they stop?2,521 people stop before “Invited teammate”A small figure",
  );
});

it("opens in this page, unless somebody wants a new tab", async () => {
  const { link, onOpen } = door("Everybody goes all the way");
  await userEvent.click(link);
  fireEvent.click(link, { metaKey: true });
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("waits for its answer without a figure", () => {
  const { link } = door(null);
  expect(link).toHaveTextContent("Where do they stop?Asking your warehouse");
  expect(link).not.toHaveTextContent("A small figure");
});
