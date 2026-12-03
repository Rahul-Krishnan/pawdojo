import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/sounds", () => ({
  playTap: vi.fn(),
}));

import { TodayLessonCard } from "@/components/dashboard/today-lesson-card";

describe("TodayLessonCard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the lesson title and skill name", () => {
    render(<TodayLessonCard lessonId="l1" title="Sit Basics" skillName="Sit" currentLevel={1} />);
    expect(screen.getByText("Sit Basics")).toBeInTheDocument();
    expect(screen.getByText("Sit")).toBeInTheDocument();
    expect(screen.getByText("Start Training →")).toBeInTheDocument();
  });

  it("links to the lesson route", () => {
    render(<TodayLessonCard lessonId="abc-123" title="Sit Basics" skillName="Sit" currentLevel={1} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/lesson/abc-123");
  });

  it("shows the bowing dog in the current belt", () => {
    const { container } = render(
      <TodayLessonCard lessonId="l1" title="Sit Basics" skillName="Sit" currentLevel={2} />
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "/images/dog/bow-yellow.webp");
    // It is a faded watermark on the red card, so it carries no glow.
    expect(container.querySelector(".belt-glow")).toBeNull();
  });
});
