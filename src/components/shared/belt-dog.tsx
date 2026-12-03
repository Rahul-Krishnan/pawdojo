import type { CSSProperties } from "react";
import Image from "next/image";
import { getBelt } from "@/lib/gamification/xp";

export type DogPose = "bow" | "sit";

// The mascot wearing the belt for a level. The files are written by
// scripts/generate-belt-dogs.mjs, one per pose and belt.
export function beltDogSrc(pose: DogPose, level: number): string {
  return `/images/dog/${pose}-${getBelt(level).slug}.webp`;
}

// The belt is only a few pixels tall at the sizes the mascot is shown, so by
// default the dog sits on a soft glow of the belt colour (.belt-glow in
// globals.css). className goes on the outermost element either way.
export function BeltDog({
  pose,
  level,
  size,
  alt = "",
  className,
  glow = true,
}: {
  pose: DogPose;
  level: number;
  size: number;
  alt?: string;
  className?: string;
  glow?: boolean;
}) {
  const belt = getBelt(level);
  const image = (
    <Image
      src={beltDogSrc(pose, level)}
      alt={alt}
      width={size}
      height={size}
      className={glow ? undefined : className}
      // One 512px WebP of about 20 KB serves every slot. Skipping the optimizer
      // trades a few KB in the small slots for a single cacheable file per belt.
      unoptimized
    />
  );
  if (!glow) return image;

  return (
    <span
      className={className ? `belt-glow ${className}` : "belt-glow"}
      data-belt={belt.slug}
      style={{ "--belt": belt.hex, width: size, height: size } as CSSProperties}
    >
      {image}
    </span>
  );
}
