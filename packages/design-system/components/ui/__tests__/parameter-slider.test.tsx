import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ParameterSlider } from "../parameter-slider";

const setup = (onChange = vi.fn()) => {
  render(
    <ParameterSlider
      label="Activity"
      hint="Days with a visit"
      value={0.4}
      display="40%"
      min={0}
      max={1}
      step={0.1}
      onChange={onChange}
    />,
  );
  return { slider: screen.getByRole("slider", { name: "Activity" }), onChange };
};

it("reads its label, value and hint", () => {
  const { slider } = setup();
  expect(slider).toHaveAttribute("aria-valuetext", "40%");
  expect(slider).toHaveAccessibleDescription("Days with a visit");
});

it("moves one step with the keyboard", async () => {
  const { slider, onChange } = setup();
  slider.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(onChange).toHaveBeenCalledWith(0.5);
});
