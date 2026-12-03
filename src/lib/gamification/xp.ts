// Pure XP calculation logic. No DB calls.

export type XPAction = "lesson_complete" | "session_log" | "rating_submit";

const XP_VALUES: Record<XPAction, number> = {
  lesson_complete: 10,
  session_log: 20,
  rating_submit: 5,
};

export const DAILY_SESSION_XP_CAP = 200;
const FIRST_OF_DAY_BONUS = 5;

export type XPAwardInput = {
  action: XPAction;
  dailySessionXpSoFar: number;
  isFirstOfDay: boolean;
};

export type XPAwardResult = {
  baseAmount: number;
  bonus: number;
  totalAwarded: number;
  cappedAmount: number; // what was actually awarded after daily cap
  idempotencyKey: string;
};

export function calculateXPAward(
  input: XPAwardInput,
  userId: string,
  actionRef: string
): XPAwardResult {
  const baseAmount = XP_VALUES[input.action];
  const bonus = input.isFirstOfDay ? FIRST_OF_DAY_BONUS : 0;
  const totalBeforeCap = baseAmount + bonus;

  let cappedAmount = totalBeforeCap;

  // Apply daily cap only to session_log actions
  if (input.action === "session_log") {
    const remainingCap = Math.max(
      0,
      DAILY_SESSION_XP_CAP - input.dailySessionXpSoFar
    );
    cappedAmount = Math.min(totalBeforeCap, remainingCap);
  }

  const idempotencyKey = `${userId}:${input.action}:${actionRef}`;

  return {
    baseAmount,
    bonus,
    totalAwarded: totalBeforeCap,
    cappedAmount,
    idempotencyKey,
  };
}

export function calculateLevel(totalXp: number): number {
  return Math.floor(Math.sqrt(totalXp / 100));
}

export function xpForLevel(level: number): number {
  return level * level * 100;
}

export type Belt = {
  name: string;
  // Stable key for anything named after the belt, such as the mascot images
  // in public/images/dog. Never derived from the display name.
  slug: string;
  // The belt as painted on the mascot and glowing behind it. Brighter than the
  // chip classes below, because on the mascot it has to read at 40px.
  hex: string;
  color: string;
  textColor: string;
  minLevel: number;
};

const BELTS: Belt[] = [
  { name: "White Belt",   slug: "white",  hex: "#ffffff", color: "bg-gray-100",    textColor: "text-gray-500",    minLevel: 0 },
  { name: "Yellow Belt",  slug: "yellow", hex: "#ffc400", color: "bg-yellow-300",  textColor: "text-yellow-800",  minLevel: 2 },
  { name: "Orange Belt",  slug: "orange", hex: "#ff7a00", color: "bg-orange-400",  textColor: "text-orange-900",  minLevel: 4 },
  { name: "Green Belt",   slug: "green",  hex: "#12b84a", color: "bg-green-500",   textColor: "text-green-950",   minLevel: 6 },
  { name: "Blue Belt",    slug: "blue",   hex: "#1f7aff", color: "bg-blue-500",    textColor: "text-blue-950",    minLevel: 8 },
  { name: "Purple Belt",  slug: "purple", hex: "#9b3dff", color: "bg-purple-500",  textColor: "text-purple-950",  minLevel: 10 },
  { name: "Brown Belt",   slug: "brown",  hex: "#8a4b12", color: "bg-amber-700",   textColor: "text-amber-100",   minLevel: 13 },
  { name: "Red Belt",     slug: "red",    hex: "#e8181e", color: "bg-red-600",     textColor: "text-red-100",     minLevel: 16 },
  { name: "Black Belt",   slug: "black",  hex: "#2b2f36", color: "bg-gray-900",    textColor: "text-gray-100",    minLevel: 20 },
];

export function getBelt(level: number): Belt {
  let current = BELTS[0];
  for (const belt of BELTS) {
    if (level >= belt.minLevel) current = belt;
    else break;
  }
  return current;
}

export function getNextBelt(level: number): Belt | null {
  for (const belt of BELTS) {
    if (belt.minLevel > level) return belt;
  }
  return null;
}

export type BeltProgress = {
  belt: Belt;
  nextBelt: Belt | null;
  currentBeltXp: number;
  nextBeltXp: number;
  progressPercent: number;
};

export function getBeltProgress(currentLevel: number, totalXp: number): BeltProgress {
  const belt = getBelt(currentLevel);
  const nextBelt = getNextBelt(currentLevel);
  const currentBeltXp = xpForLevel(belt.minLevel);
  const nextBeltXp = nextBelt ? xpForLevel(nextBelt.minLevel) : currentBeltXp;
  const progressPercent = nextBelt
    ? Math.min(((totalXp - currentBeltXp) / (nextBeltXp - currentBeltXp)) * 100, 100)
    : 100;
  return { belt, nextBelt, currentBeltXp, nextBeltXp, progressPercent };
}

export { BELTS };
