import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/sounds", () => ({
  playSuccess: vi.fn(),
  playXpEarned: vi.fn(),
  playStreak: vi.fn(),
  playLevelUp: vi.fn(),
}));

// motion reads the OS preference once per process, so it is stubbed here and
// kept in its own file, away from the tests that expect motion.
vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));

import { SessionCelebration } from "@/components/lesson/session-celebration";

describe("SessionCelebration with reduced motion", () => {
  it("shows the final values at once, on the new belt, with no confetti", () => {
    // 395 + 20 = 415 XP crosses level 2 (400 XP), the Yellow Belt.
    render(
      <SessionCelebration
        xpAwarded={20}
        awardXp={0}
        totalXp={415}
        rating={4}
        currentStreak={3}
        streakUpdated
        onContinue={vi.fn()}
      />
    );
    expect(screen.getByText("+20 XP")).toBeInTheDocument();
    expect(screen.getByText("Yellow Belt")).toBeInTheDocument();
    expect(screen.getByText("New belt")).toBeInTheDocument();
    expect(screen.queryByTestId("celebration-confetti")).not.toBeInTheDocument();
  });
});
