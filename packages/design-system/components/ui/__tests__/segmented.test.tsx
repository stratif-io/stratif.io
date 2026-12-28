import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Segmented } from "../segmented";

const options = [
  { value: "weak", label: "weak" },
  { value: "strong", label: "strong" },
  { value: "viral", label: "viral" },
];

describe("Segmented", () => {
  it("renders every option", () => {
    render(<Segmented options={options} value="weak" onChange={() => {}} />);
    options.forEach((o) =>
      expect(screen.getByText(o.label)).toBeInTheDocument(),
    );
  });

  it("marks the active option with data-active", () => {
    render(<Segmented options={options} value="strong" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "strong" })).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByRole("radio", { name: "weak" })).toHaveAttribute(
      "data-active",
      "false",
    );
  });

  it("calls onChange with the clicked option value", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Segmented options={options} value="weak" onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "viral" }));
    expect(onChange).toHaveBeenCalledWith("viral");
  });

  it.each([
    ["{ArrowRight}", "viral"],
    ["{ArrowDown}", "viral"],
    ["{ArrowLeft}", "weak"],
    ["{ArrowRight}{ArrowRight}", "weak"],
  ])("goes to another option with the arrows: %s", async (keys, value) => {
    const onChange = vi.fn();
    render(<Segmented options={options} value="strong" onChange={onChange} />);
    screen.getByRole("radio", { name: "strong" }).focus();
    await userEvent.keyboard(keys);
    expect(onChange).toHaveBeenLastCalledWith(value);
    expect(screen.getByRole("radio", { name: value })).toHaveFocus();
  });

  it.each(["Meta", "Alt", "Control"])(
    "leaves %s and an arrow to the browser, which goes back",
    async (key) => {
      const onChange = vi.fn();
      render(
        <Segmented options={options} value="strong" onChange={onChange} />,
      );
      screen.getByRole("radio", { name: "strong" }).focus();
      await userEvent.keyboard(`{${key}>}{ArrowLeft}{/${key}}`);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("default option (not selected) has ring-1 class", () => {
    render(
      <Segmented
        options={options}
        value="weak"
        onChange={() => {}}
        defaultValue="strong"
      />,
    );
    expect(screen.getByRole("radio", { name: "strong" })).toHaveClass("ring-1");
  });

  it("selected option does not have ring-1 even if it matches defaultValue", () => {
    render(
      <Segmented
        options={options}
        value="strong"
        onChange={() => {}}
        defaultValue="strong"
      />,
    );
    expect(screen.getByRole("radio", { name: "strong" })).not.toHaveClass(
      "ring-1",
    );
  });

  it("supports an optional tooltip per option", async () => {
    const user = userEvent.setup();
    render(
      <Segmented
        options={[
          { value: "a", label: "A", tooltip: "Alpha" },
          { value: "b", label: "B", tooltip: "Beta" },
        ]}
        value="a"
        onChange={() => {}}
      />,
    );
    await user.hover(screen.getByRole("radio", { name: "A" }));
    expect(
      await screen.findByRole("tooltip", { name: "Alpha" }),
    ).toBeInTheDocument();
  });

  it("can show an icon, whose name comes under the pointer", async () => {
    const user = userEvent.setup();
    render(
      <Segmented
        options={[
          { value: "across", label: "Left to right", icon: ArrowRight },
          { value: "down", label: "Top to bottom", icon: ArrowDown },
        ]}
        value="across"
        onChange={() => {}}
      />,
    );
    const down = screen.getByRole("radio", { name: "Top to bottom" });
    expect(down).toHaveTextContent(/^$/);
    await user.hover(down);
    expect(
      await screen.findByRole("tooltip", { name: "Top to bottom" }),
    ).toBeInTheDocument();
  });
});
