import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";

const logSession = vi.fn();
const push = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/actions/log-session", () => ({
  logSession: (...args: unknown[]) => logSession(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh, back: vi.fn() }),
}));

const playBadgeUnlock = vi.fn();

vi.mock("@/lib/sounds", () => ({
  playTap: vi.fn(),
  playSuccess: vi.fn(),
  playXpEarned: vi.fn(),
  playStreak: vi.fn(),
  playLevelUp: vi.fn(),
  playBadgeUnlock: () => playBadgeUnlock(),
}));

import { SessionLogForm } from "@/components/lesson/session-log-form";

function renderForm(props: Partial<React.ComponentProps<typeof SessionLogForm>> = {}) {
  return render(
    <SessionLogForm
      lessonId="lesson-1"
      skillId="skill-1"
      xpReward={10}
      onClose={vi.fn()}
      {...props}
    />
  );
}

describe("SessionLogForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    logSession.mockResolvedValue({ success: true, xpAwarded: 10, achievementsUnlocked: [] });
  });

  it("renders the rating, reps, duration controls and submit button", () => {
    renderForm({ xpReward: 15 });
    expect(screen.getByText("How did it go?")).toBeInTheDocument();
    expect(screen.getByText("Reps completed")).toBeInTheDocument();
    expect(screen.getByText("Session length")).toBeInTheDocument();
    expect(screen.getByText("I trained my dog! (+15 XP)")).toBeInTheDocument();
  });

  it("defaults to rating 3 ('OK') and updates the label when a rating is picked", () => {
    renderForm();
    expect(screen.getByText("OK")).toBeInTheDocument();
    fireEvent.click(screen.getByText("5"));
    expect(screen.getByText("Nailed it")).toBeInTheDocument();
  });

  it("submits the selected rating, reps and notes to the server action", async () => {
    renderForm();
    fireEvent.click(screen.getByText("4"));
    fireEvent.click(screen.getByText("8+"));
    fireEvent.change(screen.getByLabelText("Notes (optional)"), {
      target: { value: "great session" },
    });
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    await waitFor(() => expect(logSession).toHaveBeenCalledTimes(1));
    expect(logSession).toHaveBeenCalledWith(
      expect.objectContaining({
        lessonId: "lesson-1",
        skillId: "skill-1",
        rating: 4,
        reps: 8,
        notes: "great session",
        isRetake: false,
      })
    );
  });

  it("passes isRetake through when set", async () => {
    renderForm({ isRetake: true });
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
    await waitFor(() => expect(logSession).toHaveBeenCalled());
    expect(logSession).toHaveBeenCalledWith(
      expect.objectContaining({ isRetake: true })
    );
  });

  it("shows a loading state and disables the submit button while submitting", async () => {
    let resolve!: (v: unknown) => void;
    logSession.mockReturnValue(new Promise((r) => (resolve = r)));
    renderForm();
    const button = screen.getByRole("button", { name: /I trained my dog/ });
    fireEvent.click(button);

    await waitFor(() => expect(screen.getByText("Logging...")).toBeInTheDocument());
    expect(button).toBeDisabled();

    resolve({ success: true, xpAwarded: 10, achievementsUnlocked: [] });
    await waitFor(() => expect(screen.getByText("Session logged!")).toBeInTheDocument());
  });

  it("renders a validation/error message returned by the server action and does not navigate", async () => {
    logSession.mockResolvedValue({ error: "Daily XP cap reached" });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    await waitFor(() =>
      expect(screen.getByText("Daily XP cap reached")).toBeInTheDocument()
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("renders the success confirmation with awarded XP", async () => {
    logSession.mockResolvedValue({ success: true, xpAwarded: 25, achievementsUnlocked: [] });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    await waitFor(() => expect(screen.getByText("Session logged!")).toBeInTheDocument());
    // The XP counts up, so the final figure arrives a moment later.
    expect(await screen.findByText("+25 XP", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("shows the server's XP total, awards included, and the focus streak", async () => {
    logSession.mockResolvedValue({
      success: true,
      xpAwarded: 35,
      awardXp: 100,
      totalXp: 135,
      achievementsUnlocked: ["First Steps"],
      currentStreak: 4,
      streakUpdated: true,
    });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    expect(await screen.findByText("135 / 400")).toBeInTheDocument();
    expect(await screen.findByText("+135 XP", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("Includes 100 XP from awards")).toBeInTheDocument();
    expect(screen.getByText("Focus extended")).toBeInTheDocument();
    expect(screen.getByText("4 days")).toBeInTheDocument();
  });

  it("leaves the belt row out when the action returns no total", async () => {
    logSession.mockResolvedValue({ success: true, xpAwarded: 20, achievementsUnlocked: [] });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    await screen.findByText("Session logged!");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("stays on the celebration until Continue, then goes to the dashboard", async () => {
    vi.useFakeTimers();
    try {
      renderForm();
      fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("Session logged!")).toBeInTheDocument();

      // It used to leave by itself after 2.5s, before the numbers could be read.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });
      expect(push).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(push).toHaveBeenCalledWith("/dashboard");
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the awards after Continue, then goes to the dashboard", async () => {
    logSession.mockResolvedValue({
      success: true,
      xpAwarded: 10,
      achievementsUnlocked: ["First Steps"],
    });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    await screen.findByText("Session logged!");
    expect(screen.queryByText("Award Earned!")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Award Earned!")).toBeInTheDocument();
    expect(screen.getByText("First Steps")).toBeInTheDocument();
    expect(playBadgeUnlock).toHaveBeenCalledTimes(1);
    // With awards to show it should not go to the dashboard yet.
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Awesome!" }));
    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  // The overlays stay on screen until the route changes, so a second tap
  // lands on the same button.
  it("goes to the dashboard once however many times Continue is tapped", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
    const button = await screen.findByRole("button", { name: "Continue" });

    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.keyDown(window, { key: "Escape" });

    expect(push).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("goes to the dashboard once however many times Awesome is tapped", async () => {
    logSession.mockResolvedValue({
      success: true,
      xpAwarded: 10,
      achievementsUnlocked: ["First Steps"],
    });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    const awesome = screen.getByRole("button", { name: "Awesome!" });

    fireEvent.click(awesome);
    fireEvent.click(awesome);

    expect(push).toHaveBeenCalledTimes(1);
    expect(playBadgeUnlock).toHaveBeenCalledTimes(1);
  });

  it("gives the button back with a message when the server action throws", async () => {
    logSession.mockRejectedValue(new Error("network down"));
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    expect(
      await screen.findByText("Something went wrong logging your session. Please try again.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /I trained my dog/ })).not.toBeDisabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("stops waiting after 15 seconds and warns the session may have been saved", async () => {
    vi.useFakeTimers();
    try {
      logSession.mockReturnValue(new Promise(() => {}));
      renderForm();
      fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
      expect(screen.getByRole("button", { name: "Logging..." })).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(14999);
      });
      expect(screen.getByRole("button", { name: "Logging..." })).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(screen.getByText(/Your session may still have been saved/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /I trained my dog/ })).not.toBeDisabled();
      expect(push).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears the previous error when the form is submitted again", async () => {
    logSession.mockRejectedValueOnce(new Error("network down"));
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));
    await screen.findByText("Something went wrong logging your session. Please try again.");

    fireEvent.click(screen.getByRole("button", { name: /I trained my dog/ }));

    expect(await screen.findByText("Session logged!")).toBeInTheDocument();
    expect(
      screen.queryByText("Something went wrong logging your session. Please try again.")
    ).not.toBeInTheDocument();
  });
});
