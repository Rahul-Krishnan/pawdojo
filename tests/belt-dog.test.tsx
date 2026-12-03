import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { existsSync } from "node:fs";
import path from "node:path";

import { BeltDog, beltDogSrc, type DogPose } from "@/components/shared/belt-dog";
import { BELTS } from "@/lib/gamification/xp";
import { BELT_FILLS } from "../scripts/belt-fills.mjs";

const POSES: DogPose[] = ["bow", "sit"];

describe("beltDogSrc", () => {
  it.each([
    [0, "white"],
    [1, "white"],
    [2, "yellow"],
    [4, "orange"],
    [6, "green"],
    [8, "blue"],
    [10, "purple"],
    [13, "brown"],
    [16, "red"],
    [19, "red"],
    [20, "black"],
    [99, "black"],
  ])("level %i wears the %s belt in both poses", (level, slug) => {
    expect(beltDogSrc("bow", level)).toBe(`/images/dog/bow-${slug}.webp`);
    expect(beltDogSrc("sit", level)).toBe(`/images/dog/sit-${slug}.webp`);
  });
});

describe("belt slugs", () => {
  it("are unique, lowercase, and safe to use in a file name", () => {
    const slugs = BELTS.map((belt) => belt.slug);
    expect(new Set(slugs).size).toBe(BELTS.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+$/);
  });
});

describe("belt colours", () => {
  it("every belt has a six-digit hex colour for its glow", () => {
    for (const belt of BELTS) expect(belt.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  // The glow behind the dog and the belt painted on it must be the same
  // colour. Red has no fill because it keeps the original art.
  it("the generator paints each belt in that belt's colour", () => {
    const fills: Record<string, string | null> = BELT_FILLS;
    for (const belt of BELTS) {
      if (fills[belt.slug] !== null) expect(fills[belt.slug]).toBe(belt.hex);
    }
  });
});

describe("generated belt dog images", () => {
  // A belt the generator does not know about would 404 for every dog that
  // reaches it.
  it("the generator has a fill for exactly the belts that exist", () => {
    expect(Object.keys(BELT_FILLS).sort()).toEqual(BELTS.map((belt) => belt.slug).sort());
  });

  // Run `npm run generate:belt-dogs` to fix a failure here.
  it.each(BELTS.flatMap((belt) => POSES.map((pose) => [pose, belt.slug] as const)))(
    "%s-%s.webp exists",
    (pose, slug) => {
      const file = path.join(process.cwd(), "public", "images", "dog", `${pose}-${slug}.webp`);
      expect(existsSync(file)).toBe(true);
    }
  );
});

describe("BeltDog", () => {
  it("renders the image for the pose and level at the given size", () => {
    const { container } = render(<BeltDog pose="sit" level={6} size={72} />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "/images/dog/sit-green.webp");
    expect(img).toHaveAttribute("width", "72");
    expect(img).toHaveAttribute("height", "72");
  });

  it("sits on a glow in the belt's colour, the same size as the image", () => {
    const { container } = render(<BeltDog pose="sit" level={6} size={72} />);
    const glow = container.querySelector<HTMLElement>(".belt-glow")!;
    expect(glow).toContainElement(container.querySelector("img"));
    expect(glow).toHaveAttribute("data-belt", "green");
    expect(glow.style.getPropertyValue("--belt")).toBe(BELTS.find((b) => b.slug === "green")!.hex);
    expect(glow).toHaveStyle({ width: "72px", height: "72px" });
  });

  it("puts layout classes on the glow so it sizes and dims as one piece", () => {
    const { container } = render(
      <BeltDog pose="sit" level={6} size={72} className="shrink-0" />
    );
    expect(container.querySelector(".belt-glow")).toHaveClass("shrink-0");
    expect(container.querySelector("img")).not.toHaveClass("shrink-0");
  });

  it("renders the bare image when the glow is turned off", () => {
    const { container } = render(
      <BeltDog pose="bow" level={2} size={48} glow={false} className="opacity-30" />
    );
    expect(container.querySelector(".belt-glow")).toBeNull();
    expect(container.querySelector("img")).toHaveClass("opacity-30");
  });

  it("is decorative by default and passes alt through", () => {
    const { container, rerender } = render(<BeltDog pose="bow" level={0} size={56} />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "");

    rerender(<BeltDog pose="bow" level={0} size={56} alt="Paw Dojo" />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "Paw Dojo");
  });
});
