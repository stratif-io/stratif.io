import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Value, ValueIcon, type IconName } from "../value";

const drawn = (name: IconName) =>
  render(<ValueIcon name={name} />).container.firstElementChild!;

it.each([
  ["flags/fr", /fr\.svg/],
  ["logos/firefox", /firefox\.svg/],
] as const)("shows the file of %s", (name, file) => {
  expect(drawn(name).getAttribute("src")).toMatch(file);
});

it("draws what has no colour of its own in that of the text", () => {
  expect(drawn("phone").tagName).toBe("svg");
});

it("says nothing: the name is written beside it", () => {
  expect(drawn("flags/fr").getAttribute("alt")).toBe("");
});

it("turns a black logo white on a dark page", () => {
  expect(drawn("logos/apple").className).toContain("dark:invert");
  expect(drawn("logos/firefox").className).not.toContain("dark:invert");
});

it("shows nothing rather than a broken picture", () => {
  const { container } = render(<ValueIcon name="flags/zz" />);
  expect(container.innerHTML).toBe("");
});

it("puts the icon of a value before its name", () => {
  const { container } = render(<Value icon="flags/fr">France</Value>);
  expect(container).toHaveTextContent("France");
  expect(container.querySelector("img + *")).toHaveTextContent("France");
});

it("leaves a value that has no icon as it is", () => {
  const { container } = render(<Value>Team</Value>);
  expect(container.innerHTML).toBe("Team");
});

it("gives the whole of a long name under the pointer", () => {
  render(<Value icon="site">a-very-long-address.example.com</Value>);
  expect(
    screen.getByTitle("a-very-long-address.example.com"),
  ).toBeInTheDocument();
});
