import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { AchievementPopup } from "@/components/lesson/achievement-popup";

describe("AchievementPopup", () => {
  it("renders nothing when there are no achievements", () => {
    const { container } = render(
      <AchievementPopup achievements={[]} onDone={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders each unlocked achievement name", () => {
    render(
      <AchievementPopup
        achievements={["First Steps", "Streak Master"]}
        onDone={vi.fn()}
      />
    );
    expect(screen.getByText("Award Earned!")).toBeInTheDocument();
    expect(screen.getByText("First Steps")).toBeInTheDocument();
    expect(screen.getByText("Streak Master")).toBeInTheDocument();
  });

  it("calls onDone when the Awesome button is clicked", () => {
    const onDone = vi.fn();
    render(<AchievementPopup achievements={["First Steps"]} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Awesome!" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("opens as a dialog with focus on its button", () => {
    render(<AchievementPopup achievements={["First Steps"]} onDone={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Award earned" })).toHaveAttribute(
      "aria-modal",
      "true"
    );
    expect(screen.getByRole("button", { name: "Awesome!" })).toHaveFocus();
  });

  it("closes on Escape", () => {
    const onDone = vi.fn();
    render(<AchievementPopup achievements={["First Steps"]} onDone={onDone} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab on its button and stops the page scrolling while open", () => {
    const { unmount } = render(
      <AchievementPopup achievements={["First Steps"]} onDone={vi.fn()} />
    );
    expect(document.body.style.overflow).toBe("hidden");
    expect(fireEvent.keyDown(window, { key: "Tab" })).toBe(false);
    expect(screen.getByRole("button", { name: "Awesome!" })).toHaveFocus();
    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
