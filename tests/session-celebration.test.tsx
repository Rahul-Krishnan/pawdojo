import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const sounds = vi.hoisted(() => ({
  playSuccess: vi.fn(),
  playXpEarned: vi.fn(),
  playStreak: vi.fn(),
  playLevelUp: vi.fn(),
}));
vi.mock("@/lib/sounds", () => sounds);

import { SessionCelebration } from "@/components/lesson/session-celebration";

function renderCelebration(
  props: Partial<React.ComponentProps<typeof SessionCelebration>> = {}
) {
  const onContinue = vi.fn();
  render(
    <SessionCelebration
      xpAwarded={20}
      awardXp={0}
      totalXp={365}
      rating={4}
      currentStreak={3}
      streakUpdated
      onContinue={onContinue}
      {...props}
    />
  );
  return { onContinue };
}

describe("SessionCelebration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens as a modal dialog titled by the confirmation", () => {
    renderCelebration();
    const dialog = screen.getByRole("dialog", { name: "Session logged!" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("counts the XP up to the amount awarded", async () => {
    renderCelebration({ xpAwarded: 35 });
    expect(await screen.findByText("+35 XP", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("shows the belt with the XP total after the session", () => {
    renderCelebration({ xpAwarded: 20, totalXp: 365 });
    expect(screen.getByText("White Belt")).toBeInTheDocument();
    expect(screen.getByText("365 / 400")).toBeInTheDocument();
    // (365 - 0) / (400 - 0)
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "91");
  });

  it("leaves the belt row out when the dog's XP is unknown", () => {
    renderCelebration({ totalXp: null });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("counts award XP into the figure and says so", async () => {
    renderCelebration({ xpAwarded: 35, awardXp: 100, totalXp: 135 });
    expect(await screen.findByText("+135 XP", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("Includes 100 XP from awards")).toBeInTheDocument();
    expect(screen.getByText("135 / 400")).toBeInTheDocument();
  });

  it("does not mention awards when none paid XP", () => {
    renderCelebration({ awardXp: 0 });
    expect(screen.queryByText(/from awards/)).not.toBeInTheDocument();
  });

  it("promotes when award XP is what crosses the belt line", () => {
    vi.useFakeTimers();
    try {
      // 350 before; the session's 20 stays under 400, the award's 50 crosses it.
      renderCelebration({ xpAwarded: 20, awardXp: 50, totalXp: 420 });
      expect(screen.getByText("White Belt")).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(1600));
      expect(screen.getByText("Yellow Belt")).toBeInTheDocument();
      expect(screen.getByText("New belt")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the XP row out when no XP was awarded", () => {
    renderCelebration({ xpAwarded: 0, totalXp: 345 });
    expect(screen.queryByText("XP earned")).not.toBeInTheDocument();
    expect(sounds.playXpEarned).not.toHaveBeenCalled();
  });

  it("says the focus streak was extended when this session moved it", () => {
    renderCelebration({ currentStreak: 3, streakUpdated: true });
    expect(screen.getByText("Focus extended")).toBeInTheDocument();
    expect(screen.getByText("3 days")).toBeInTheDocument();
  });

  it("says the focus streak started when this session set it to one day", () => {
    renderCelebration({ currentStreak: 1, streakUpdated: true });
    expect(screen.getByText("Focus started")).toBeInTheDocument();
    expect(screen.queryByText("Focus extended")).not.toBeInTheDocument();
  });

  it("says the focus streak was kept on a second session the same day", () => {
    renderCelebration({ currentStreak: 1, streakUpdated: false });
    expect(screen.getByText("Focus kept today")).toBeInTheDocument();
    expect(screen.getByText("1 day")).toBeInTheDocument();
  });

  it("leaves the focus row out when the streak could not be read", () => {
    renderCelebration({ currentStreak: null, streakUpdated: false });
    expect(screen.queryByText(/Focus/)).not.toBeInTheDocument();
  });

  it("matches its encouragement to how the session went", () => {
    renderCelebration({ rating: 1 });
    expect(screen.getByText(/Rough sessions count too/)).toBeInTheDocument();
  });

  it("continues on the button and on Escape", () => {
    const { onContinue } = renderCelebration();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onContinue).toHaveBeenCalledTimes(2);
  });

  it("plays each sound on its beat and none after it closes", () => {
    vi.useFakeTimers();
    try {
      renderCelebration({ xpAwarded: 20, streakUpdated: true });
      expect(sounds.playSuccess).toHaveBeenCalledTimes(1);
      expect(sounds.playXpEarned).not.toHaveBeenCalled();

      act(() => void vi.advanceTimersByTime(450));
      expect(sounds.playXpEarned).toHaveBeenCalledTimes(1);
      expect(sounds.playStreak).not.toHaveBeenCalled();

      act(() => void vi.advanceTimersByTime(600));
      expect(sounds.playStreak).toHaveBeenCalledTimes(1);
      expect(sounds.playLevelUp).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not play queued sounds once it has unmounted", () => {
    vi.useFakeTimers();
    try {
      const view = render(
        <SessionCelebration
          xpAwarded={20}
          awardXp={0}
          totalXp={365}
          rating={4}
          currentStreak={3}
          streakUpdated
          onContinue={vi.fn()}
        />
      );
      view.unmount();
      act(() => void vi.advanceTimersByTime(5000));
      expect(sounds.playXpEarned).not.toHaveBeenCalled();
      expect(sounds.playStreak).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips to the new belt on a tap that comes before it, and leaves on the next", () => {
    vi.useFakeTimers();
    try {
      const { onContinue } = renderCelebration({ xpAwarded: 20, totalXp: 415 });
      const button = screen.getByRole("button", { name: "Continue" });

      act(() => void vi.advanceTimersByTime(500));
      fireEvent.click(button);
      expect(onContinue).not.toHaveBeenCalled();
      expect(screen.getByText("Yellow Belt")).toBeInTheDocument();
      expect(screen.getByText("New belt")).toBeInTheDocument();
      expect(sounds.playLevelUp).toHaveBeenCalledTimes(1);

      // The timer that would have promoted does not play the sound again.
      act(() => void vi.advanceTimersByTime(2000));
      expect(sounds.playLevelUp).toHaveBeenCalledTimes(1);

      fireEvent.click(button);
      expect(onContinue).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips to the new belt on an early Escape too", () => {
    const { onContinue } = renderCelebration({ xpAwarded: 20, totalXp: 415 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.getByText("New belt")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab on its own button, off the page behind", () => {
    render(<button type="button">Behind</button>);
    renderCelebration();
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toHaveFocus();

    const tab = fireEvent.keyDown(window, { key: "Tab" });
    // The press is cancelled, so the browser does not move focus on.
    expect(tab).toBe(false);
    expect(button).toHaveFocus();
    expect(fireEvent.keyDown(window, { key: "Tab", shiftKey: true })).toBe(false);

    screen.getByRole("button", { name: "Behind" }).focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(button).toHaveFocus();
  });

  // The mascot images are decorative (empty alt), so they are found by file.
  function shownDog(container: HTMLElement) {
    return Array.from(container.querySelectorAll("img"))
      .filter((img) => !img.className.includes("opacity-0"))
      .map((img) => img.getAttribute("src"));
  }

  it("dresses the mascot in the dog's belt", () => {
    // 2,000 XP is level 4, the Orange Belt.
    renderCelebration({ xpAwarded: 20, totalXp: 2000 });
    expect(shownDog(document.body)).toEqual(["/images/dog/bow-orange.webp"]);
  });

  it("swaps the mascot's belt at the promotion", () => {
    vi.useFakeTimers();
    try {
      renderCelebration({ xpAwarded: 20, totalXp: 415 });
      expect(shownDog(document.body)).toEqual(["/images/dog/bow-white.webp"]);
      act(() => void vi.advanceTimersByTime(1600));
      expect(shownDog(document.body)).toEqual(["/images/dog/bow-yellow.webp"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the brand mascot when the belt is unknown", () => {
    renderCelebration({ totalXp: null });
    expect(shownDog(document.body)).toEqual(["/images/logo.svg"]);
  });

  it("promotes to the new belt after the old one fills", () => {
    vi.useFakeTimers();
    try {
      // 395 + 20 = 415 XP crosses level 2 (400 XP), the Yellow Belt.
      renderCelebration({ xpAwarded: 20, totalXp: 415 });
      expect(screen.getByText("White Belt")).toBeInTheDocument();
      // The old belt fills to its target, not past it.
      expect(screen.getByText("400 / 400")).toBeInTheDocument();
      expect(screen.queryByText("New belt")).not.toBeInTheDocument();
      // The bar's value is for the belt on screen: full, not the new belt's 1%.
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");

      act(() => void vi.advanceTimersByTime(1600));
      expect(screen.getByText("Yellow Belt")).toBeInTheDocument();
      expect(screen.getByText("New belt")).toBeInTheDocument();
      expect(screen.getByText("415 / 1,600")).toBeInTheDocument();
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
      expect(sounds.playLevelUp).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws confetti when motion is allowed", () => {
    renderCelebration();
    expect(screen.getByTestId("celebration-confetti")).toBeInTheDocument();
  });
});
