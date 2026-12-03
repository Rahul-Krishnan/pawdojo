import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const updateTimezone = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/actions/update-profile", () => ({
  updateTimezone: (...args: unknown[]) => updateTimezone(...args),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/sounds", () => ({ playSuccess: vi.fn() }));

import { TimezoneSelector } from "@/components/profile/timezone-selector";

// Found by e2e exploration (2026-12-02). With a stored timezone that is not in
// the short "common" list (eg America/Phoenix), the <select> had no matching
// option, so the browser displayed the first entry (America/New York) while
// the component state still held Phoenix. Pressing Save "saved" Phoenix again
// and the profile never changed, with no feedback.

describe("TimezoneSelector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateTimezone.mockResolvedValue({ success: true });
  });

  it("shows the stored timezone as the selected option even when it is not a common one", () => {
    render(<TimezoneSelector currentTimezone="America/Phoenix" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("America/Phoenix");
    expect(select.selectedOptions[0].textContent).toBe("America/Phoenix");
  });

  it("does not list a common timezone twice", () => {
    render(<TimezoneSelector currentTimezone="Asia/Tokyo" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getAllByRole("option", { name: "Asia/Tokyo" })).toHaveLength(1);
  });

  it("saves the timezone the user picked", async () => {
    render(<TimezoneSelector currentTimezone="America/Phoenix" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "America/Los_Angeles" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateTimezone).toHaveBeenCalledWith("America/Los_Angeles")
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows the error and stays open when the save fails", async () => {
    updateTimezone.mockResolvedValue({ error: "Failed to update. Please try again." });
    render(<TimezoneSelector currentTimezone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Failed to update. Please try again.")
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  // A server action can reject outright (network drop, a deploy that changed
  // the action id). The button used to stay disabled on "..." forever.
  it("recovers when the save request itself fails", async () => {
    updateTimezone.mockRejectedValue(new Error("Failed to fetch"));
    render(<TimezoneSelector currentTimezone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Failed to update. Please try again.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
