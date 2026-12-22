import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RetentionPage } from "../RetentionPage";

const open = (query = "?leave=0.5&difference=0.5&activity=0.4") => {
  window.history.replaceState(null, "", `/${query}`);
  render(<RetentionPage />);
};
const slider = (name: string) => screen.getByRole("slider", { name });
const step = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });
const crowd = () => screen.getByRole("img", { name: /^Day/ });
const move = async (name: string, keys: string) => {
  slider(name).focus();
  await userEvent.keyboard(keys);
};

afterEach(() => vi.useRealTimers());

it("opens on day 7, with the maths already there", () => {
  open("");
  expect(step("Churn")).toHaveTextContent("4.3%");
  expect(step("Survival")).toHaveTextContent("42.3%");
  expect(step("Retention")).toHaveTextContent("25.4%");
});

it("reads the settings of a shared link", async () => {
  open("?leave=0.2&difference=0&activity=1");
  await move("Day", "{Home}");
  expect(step("Retention")).toHaveTextContent("80.0%");
});

it("ignores a link with impossible settings", () => {
  open("?leave=7&difference=x&activity=0.6");
  expect(step("Retention")).toHaveTextContent("25.4%");
});

it("keeps the settings in the link", async () => {
  open();
  await move("Usage frequency", "{End}");
  expect(window.location.search).toContain("activity=1");
});

it("counts the same people in the crowd and beside the formula", () => {
  open("");
  const active = /(\d+) active/.exec(crowd().getAttribute("aria-label")!)![1];
  expect(step("Retention")).toHaveTextContent(`${active} active today`);
});

it("shows no change before a setting moves", () => {
  open();
  expect(screen.queryByText(/pts/)).not.toBeInTheDocument();
});

it("shows that frequency changes retention, not survival", async () => {
  open();
  await move("Day", "{Home}{ArrowRight}");
  await move("Usage frequency", "{End}");
  expect(step("Survival")).toHaveTextContent("no change");
  expect(step("Retention")).toHaveTextContent("+22.5 pts");
});

it("compares with the settings before the last concept that moved", async () => {
  open();
  await move("Day", "{Home}{ArrowRight}");
  await move("Usage frequency", "{End}");
  await move("Day-1 churn", "{Home}");
  expect(step("Retention")).toHaveTextContent("+62.5 pts");
});

it("keeps the group of a formula lit when it is clicked, until clicked again", async () => {
  open();
  await userEvent.click(step("Churn"));
  expect(step("Churn")).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(step("Churn"));
  expect(step("Churn")).toHaveAttribute("aria-pressed", "false");
});

it("plays the days from the first one", () => {
  vi.useFakeTimers();
  open();
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(slider("Day")).toHaveAttribute("aria-valuetext", "1");
  act(() => vi.advanceTimersByTime(260));
  act(() => vi.advanceTimersByTime(260));
  expect(slider("Day")).toHaveAttribute("aria-valuetext", "3");
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  act(() => vi.advanceTimersByTime(520));
  expect(slider("Day")).toHaveAttribute("aria-valuetext", "3");
});

it("draws other people on demand", async () => {
  open();
  const before = crowd().getAttribute("aria-label");
  await userEvent.click(screen.getByRole("button", { name: "Other people" }));
  expect(crowd()).not.toHaveAttribute("aria-label", before);
});

it("lists every day, and explains the one that is clicked", async () => {
  open();
  await userEvent.click(screen.getByText("Every day in numbers"));
  const rows = screen.getAllByRole("row");
  expect(rows).toHaveLength(92);
  await userEvent.click(rows[31]);
  expect(slider("Day")).toHaveAttribute("aria-valuetext", "30");
});
