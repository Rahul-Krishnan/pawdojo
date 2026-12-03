import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import { FreezeUsedNotification } from "@/components/dashboard/freeze-used-notification";
import { FreezeUsedGate } from "@/components/dashboard/freeze-used-gate";

describe("FreezeUsedNotification", () => {
  it("shows the meditating dog in the current belt", () => {
    const { container } = render(
      <FreezeUsedNotification count={1} freezeRemaining={1} currentLevel={10} onClose={() => {}} />
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "/images/dog/sit-purple.webp");
  });
});

describe("FreezeUsedGate", () => {
  beforeEach(() => localStorage.clear());

  it("passes the current level through to the notification it opens", async () => {
    // One save consumed since the marker was last written, so the gate opens.
    localStorage.setItem("pawdojo-freeze-seen-user-1", JSON.stringify(2));
    const { container } = render(
      <FreezeUsedGate userId="user-1" freezeUsedTotal={3} freezeRemaining={0} currentLevel={13} />
    );

    expect(await screen.findByText("A save protected your streak")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", "/images/dog/sit-brown.webp");
  });
});
