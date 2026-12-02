import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { SkillRadar } from "@/components/practice/skill-radar";

describe("SkillRadar", () => {
  it("renders nothing with fewer than 3 skills", () => {
    const { container } = render(
      <SkillRadar skills={[{ name: "Sit", score: 0.8 }, { name: "Stay", score: 0.5 }]} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders an svg with one label per skill", () => {
    const { container } = render(
      <SkillRadar
        skills={[
          { name: "Sit", score: 0.8 },
          { name: "Stay", score: 0.6 },
          { name: "Recall", score: 0.4 },
        ]}
      />
    );
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(screen.getByText("Sit")).toBeInTheDocument();
    expect(screen.getByText("Stay")).toBeInTheDocument();
    expect(screen.getByText("Recall")).toBeInTheDocument();
  });

  it("abbreviates long skill names", () => {
    render(
      <SkillRadar
        skills={[
          { name: "Loose Leash Walking", score: 0.7 },
          { name: "Come (Recall)", score: 0.5 },
          { name: "Focus (Watch Me)", score: 0.9 },
        ]}
      />
    );
    expect(screen.getByText("Leash")).toBeInTheDocument();
    expect(screen.getByText("Recall")).toBeInTheDocument();
    expect(screen.getByText("Focus")).toBeInTheDocument();
  });

  // Found by e2e exploration (2026-12-02): /progress logged a React hydration
  // mismatch because Node and the browser disagree in the last digit of
  // Math.cos/Math.sin results (x="113.63202268935869" vs 113.6320226893587).
  // Coordinates must be rounded so server and client markup are identical.
  it("emits coordinates rounded to at most 2 decimals", () => {
    const skills = Array.from({ length: 15 }, (_, i) => ({
      name: `Skill ${i}`,
      score: (i % 7) / 7,
    }));
    const { container } = render(<SkillRadar skills={skills} />);
    const values: string[] = [];
    for (const el of container.querySelectorAll("path, text, circle, line")) {
      for (const attr of ["d", "x", "y", "cx", "cy", "x1", "y1", "x2", "y2"]) {
        const value = el.getAttribute(attr);
        if (value) values.push(...(value.match(/-?\d+\.\d+/g) ?? []));
      }
    }
    expect(values.length).toBeGreaterThan(0);
    const tooPrecise = values.filter((v) => v.split(".")[1].length > 2);
    expect(tooPrecise).toEqual([]);
  });
});
