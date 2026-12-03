"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { animate, motion, useReducedMotion } from "motion/react";
import { BoneIcon, HeadbandIcon } from "@/components/icons";
import { BeltDog } from "@/components/shared/belt-dog";
import { useModal } from "@/components/shared/use-modal";
import { calculateLevel, getBeltProgress } from "@/lib/gamification/xp";
import { playSuccess, playXpEarned, playStreak, playLevelUp } from "@/lib/sounds";

// When each beat of the sequence lands, in seconds from the overlay opening.
// The sounds and the animations read the same numbers so they stay in step.
const XP_AT = 0.45;
const XP_COUNT_DURATION = 0.7;
const BELT_AT = 0.75;
const BELT_FILL_DURATION = 0.7;
const FOCUS_AT = 1.05;
const PROMOTION_AT = BELT_AT + BELT_FILL_DURATION + 0.15;

// The last piece is ink on the light background and cream on the dark one,
// where ink would be the background's own colour.
const CONFETTI_COLORS = ["#EA171D", "#d4a94e", "#036D46", "#e8cc96", null];
const MASCOT_SIZE = 184;
const CONFETTI_COUNT = 36;

// Render must stay pure, so the confetti spread comes from a fixed hash of
// each piece's index instead of Math.random().
function spread(index: number, salt: number) {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

// A streak of one that this session set is a first day, or a fresh start
// after a lapse. Neither is an extension.
function focusLabel(streakUpdated: boolean, currentStreak: number) {
  if (!streakUpdated) return "Focus kept today";
  return currentStreak === 1 ? "Focus started" : "Focus extended";
}

function headlineNote(rating: number) {
  if (rating <= 2) return "Rough sessions count too. You showed up.";
  if (rating === 3) return "Solid practice. That is how it sticks.";
  return "Great work, both of you.";
}

export function SessionCelebration({
  xpAwarded,
  awardXp,
  totalXp,
  rating,
  currentStreak,
  streakUpdated,
  onContinue,
}: {
  // XP for the session itself.
  xpAwarded: number;
  // XP from awards this session unlocked, on top of xpAwarded.
  awardXp: number;
  // The dog's XP after both, as the server counted it. Null when it could not
  // be read, and the belt row is left out rather than drawn from a guess.
  totalXp: number | null;
  rating: number;
  currentStreak: number | null;
  streakUpdated: boolean;
  onContinue: () => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const titleId = useId();

  const earnedXp = xpAwarded + awardXp;
  const totalXpAfter = totalXp;
  const totalXpBefore = totalXp === null ? null : Math.max(totalXp - earnedXp, 0);
  const before =
    totalXpBefore === null
      ? null
      : getBeltProgress(calculateLevel(totalXpBefore), totalXpBefore);
  const after =
    totalXpAfter === null
      ? null
      : getBeltProgress(calculateLevel(totalXpAfter), totalXpAfter);
  const beltUp = before !== null && after !== null && before.belt.name !== after.belt.name;

  const [shownXp, setShownXp] = useState(reduceMotion ? earnedXp : 0);
  // On a belt-up the bar first fills the old belt, then swaps to the new one.
  const [promoted, setPromoted] = useState(Boolean(reduceMotion));
  const promotedRef = useRef(Boolean(reduceMotion));
  const levelUpPlayed = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Shows the new belt and plays its sound, once, whether the timer or an
  // early tap gets here first.
  const promote = useCallback(() => {
    promotedRef.current = true;
    setPromoted(true);
    if (!levelUpPlayed.current) {
      levelUpPlayed.current = true;
      playLevelUp();
    }
  }, []);

  // A tap before the new belt has appeared skips ahead to it, so a quick
  // Continue never leaves without showing the promotion. The next tap leaves.
  const handleContinue = useCallback(() => {
    if (beltUp && !promotedRef.current) {
      promote();
      return;
    }
    onContinue();
  }, [beltUp, promote, onContinue]);

  useModal(dialogRef, handleContinue);

  useEffect(() => {
    if (reduceMotion || earnedXp <= 0) return;
    const controls = animate(0, earnedXp, {
      delay: XP_AT,
      duration: XP_COUNT_DURATION,
      ease: "easeOut",
      onUpdate: (value) => setShownXp(Math.round(value)),
    });
    return () => controls.stop();
  }, [reduceMotion, earnedXp]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    playSuccess();
    if (earnedXp > 0) {
      timers.push(setTimeout(playXpEarned, XP_AT * 1000));
    }
    if (streakUpdated) {
      timers.push(setTimeout(playStreak, FOCUS_AT * 1000));
    }
    if (beltUp) {
      timers.push(setTimeout(promote, PROMOTION_AT * 1000));
    }
    return () => timers.forEach(clearTimeout);
  }, [earnedXp, streakUpdated, beltUp, promote]);

  const shownBelt = beltUp && !promoted ? before : after;
  const barFrom = beltUp && promoted ? 0 : before?.progressPercent ?? 0;
  const barTo = beltUp && !promoted ? 100 : after?.progressPercent ?? 0;

  function rowMotion(delay: number) {
    if (reduceMotion) return {};
    return {
      initial: { opacity: 0, y: 14 },
      animate: { opacity: 1, y: 0 },
      transition: { delay, type: "spring" as const, stiffness: 320, damping: 24 },
    };
  }

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[60] flex flex-col overflow-x-hidden overflow-y-auto bg-surface dark:bg-dark-base"
    >
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-1 flex-col items-center justify-center">
          <div className="relative flex h-52 w-52 items-center justify-center">
            <div aria-hidden className="absolute -inset-12 dark:opacity-15">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
                animate={reduceMotion ? undefined : { opacity: 1, scale: 1, rotate: 360 }}
                transition={{
                  opacity: { duration: 0.4 },
                  scale: { type: "spring", stiffness: 200, damping: 18 },
                  rotate: { duration: 40, ease: "linear", repeat: Infinity },
                }}
                className="h-full w-full rounded-full [background:repeating-conic-gradient(from_0deg,var(--color-accent-300)_0deg_10deg,transparent_10deg_30deg)] [mask-image:radial-gradient(closest-side,black_35%,transparent_100%)]"
              />
            </div>
            {!reduceMotion && <Confetti />}
            <motion.div
              initial={reduceMotion ? false : { scale: 0, rotate: 0 }}
              animate={
                reduceMotion ? undefined : { scale: 1, rotate: [0, 0, 9, 0] }
              }
              transition={{
                scale: { type: "spring", stiffness: 380, damping: 14 },
                rotate: { delay: 0.35, duration: 0.7, times: [0, 0.1, 0.5, 1], ease: "easeInOut" },
              }}
              style={{ transformOrigin: "50% 90%" }}
              className="relative"
            >
              {before && after ? (
                // The dog wears the belt it has. On a belt-up both belts are
                // loaded from the start and cross-fade at the promotion, so
                // the new one never pops in late.
                <span className="relative block">
                  <BeltDog
                    pose="bow"
                    level={before.belt.minLevel}
                    size={MASCOT_SIZE}
                    glow={false}
                    className={`transition-opacity duration-300 ${beltUp && promoted ? "opacity-0" : "opacity-100"}`}
                  />
                  {beltUp && (
                    <BeltDog
                      pose="bow"
                      level={after.belt.minLevel}
                      size={MASCOT_SIZE}
                      glow={false}
                      className={`absolute inset-0 transition-opacity duration-300 ${promoted ? "opacity-100" : "opacity-0"}`}
                    />
                  )}
                </span>
              ) : (
                // No total, so no belt is known: the brand mascot stands in.
                <Image
                  src="/images/logo.svg"
                  alt=""
                  width={MASCOT_SIZE}
                  height={MASCOT_SIZE}
                  priority
                />
              )}
            </motion.div>
          </div>

          <motion.h2
            id={titleId}
            {...rowMotion(0.2)}
            className="mt-4 text-3xl font-bold text-gray-900 dark:text-gray-50"
          >
            Session logged!
          </motion.h2>
          <motion.p
            {...rowMotion(0.28)}
            className="mt-1.5 text-center text-sm text-gray-600 dark:text-gray-300"
          >
            {headlineNote(rating)}
          </motion.p>

          <div className="mt-7 w-full space-y-2.5">
            {earnedXp > 0 && (
              <motion.div
                {...rowMotion(XP_AT - 0.1)}
                className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-surface-elevated px-4 py-3.5 dark:border-dark-border dark:bg-dark-elevated"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-100 text-success-600 dark:bg-success-900/40 dark:text-success-300">
                  <BoneIcon size={20} />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                    XP earned
                  </span>
                  {awardXp > 0 && (
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Includes {awardXp} XP from awards
                    </span>
                  )}
                </span>
                <span className="font-heading text-2xl font-bold text-xp dark:text-success-300">
                  +{shownXp} XP
                </span>
              </motion.div>
            )}

            {shownBelt && totalXpAfter !== null && (
              <motion.div
                {...rowMotion(BELT_AT - 0.1)}
                className="rounded-2xl border border-gray-100 bg-surface-elevated px-4 py-3.5 dark:border-dark-border dark:bg-dark-elevated"
              >
                <div className="flex items-center gap-3">
                  <motion.span
                    key={shownBelt.belt.name}
                    initial={beltUp && promoted && !reduceMotion ? { scale: 0.3 } : false}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 11 }}
                    className={`h-10 w-10 shrink-0 rounded-full border-2 border-gray-300/60 dark:border-gray-600/60 ${shownBelt.belt.color}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                        {shownBelt.belt.name}
                        {beltUp && promoted && (
                          <span className="ml-2 rounded-full bg-primary-500 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                            New belt
                          </span>
                        )}
                      </p>
                      <p className="shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                        {/* While the old belt fills on a belt-up, stop at its
                            target instead of reading "420 / 400". */}
                        {shownBelt.nextBelt
                          ? `${Math.min(totalXpAfter, shownBelt.nextBeltXp).toLocaleString()} / ${shownBelt.nextBeltXp.toLocaleString()}`
                          : totalXpAfter.toLocaleString()}
                      </p>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Progress to ${shownBelt.nextBelt?.name ?? shownBelt.belt.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(barTo)}
                      className="mt-2 h-2.5 overflow-hidden rounded-full bg-gray-200/70 dark:bg-gray-700/50"
                    >
                      <motion.div
                        key={promoted ? "new-belt" : "old-belt"}
                        initial={reduceMotion ? false : { width: `${barFrom}%` }}
                        animate={{ width: `${barTo}%` }}
                        transition={{
                          delay: promoted && beltUp ? 0.15 : BELT_AT,
                          duration: BELT_FILL_DURATION,
                          ease: "easeOut",
                        }}
                        style={reduceMotion ? { width: `${barTo}%` } : undefined}
                        className="h-full rounded-full bg-primary-500"
                      />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {currentStreak !== null && currentStreak > 0 && (
              <motion.div
                {...rowMotion(FOCUS_AT - 0.1)}
                className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-surface-elevated px-4 py-3.5 dark:border-dark-border dark:bg-dark-elevated"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-500 dark:bg-primary-900/40 dark:text-primary-300">
                  <HeadbandIcon size={20} />
                </span>
                <span className="flex-1 text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {focusLabel(streakUpdated, currentStreak)}
                </span>
                <motion.span
                  initial={streakUpdated && !reduceMotion ? { scale: 0.4 } : false}
                  animate={{ scale: 1 }}
                  transition={{ delay: FOCUS_AT, type: "spring", stiffness: 420, damping: 10 }}
                  className="font-heading text-2xl font-bold text-gray-900 dark:text-gray-50"
                >
                  {currentStreak} {currentStreak === 1 ? "day" : "days"}
                </motion.span>
              </motion.div>
            )}
          </div>
        </div>

        <motion.button
          type="button"
          autoFocus
          onClick={handleContinue}
          whileTap={{ scale: 0.97 }}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mt-6 w-full rounded-2xl bg-primary-500 py-4 text-base font-semibold text-white shadow-lg shadow-primary-500/25 transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 dark:focus-visible:outline-primary-300"
        >
          Continue
        </motion.button>
      </div>
    </motion.div>
  );
}

function Confetti() {
  return (
    <div aria-hidden data-testid="celebration-confetti" className="pointer-events-none absolute inset-0">
      {Array.from({ length: CONFETTI_COUNT }, (_, index) => {
        const angle = spread(index, 1) * Math.PI * 2;
        const reach = 90 + spread(index, 2) * 130;
        const x = Math.cos(angle) * reach;
        const rise = -(60 + spread(index, 3) * 150);
        const fall = 220 + spread(index, 4) * 200;
        const width = 8 + spread(index, 5) * 7;
        // A third of the pieces are long strips, like a loose belt end.
        const height = index % 3 === 0 ? width * 2.4 : width;
        // Each value carries the timing itself: a value with its own
        // transition does not inherit the shared duration or delay.
        const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
        const timing = {
          delay: 0.1 + spread(index, 7) * 0.15,
          duration: 1.7 + spread(index, 8) * 0.8,
        };
        return (
          <motion.span
            key={index}
            initial={{ x: 0, y: 0, opacity: 0, rotate: 0, scale: 0.4 }}
            animate={{
              x: [0, x, x * 1.25],
              y: [0, rise, fall],
              opacity: [0, 1, 1, 0],
              rotate: (spread(index, 6) - 0.5) * 900,
              scale: 1,
            }}
            transition={{
              ...timing,
              x: { ...timing, times: [0, 0.35, 1], ease: "easeOut" },
              y: { ...timing, times: [0, 0.3, 1], ease: ["easeOut", "easeIn"] },
              opacity: { ...timing, times: [0, 0.06, 0.75, 1] },
            }}
            style={{
              width,
              height,
              backgroundColor: color ?? undefined,
              borderRadius: index % 4 === 1 ? "9999px" : "2px",
            }}
            className={`absolute left-1/2 top-1/2 ${color ? "" : "bg-dark-base dark:bg-surface"}`}
          />
        );
      })}
    </div>
  );
}
