"use client";

import { motion } from "motion/react";
import { BeltDog } from "@/components/shared/belt-dog";

export function FocusModal({
  currentStreak,
  longestStreak,
  freezeAvailable,
  currentLevel,
  onClose,
}: {
  currentStreak: number;
  longestStreak: number;
  freezeAvailable: number;
  currentLevel: number;
  onClose: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-surface-elevated dark:bg-dark-elevated border border-gray-100 dark:border-dark-border p-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold font-heading text-gray-900 dark:text-gray-50">
            Focus
          </h2>
          <button
            onClick={onClose}
            className="text-xs font-semibold text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            Done
          </button>
        </div>

        <div className="flex items-center justify-center mb-6">
          <BeltDog pose="sit" level={currentLevel} size={128} className="dark:brightness-90" />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-surface-muted dark:bg-dark-muted px-4 py-3">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Current Focus</p>
            <p className="text-2xl font-bold font-heading text-gray-900 dark:text-gray-50">
              {currentStreak} <span className="text-sm font-normal text-gray-400">{currentStreak === 1 ? "day" : "days"}</span>
            </p>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-surface-muted dark:bg-dark-muted px-4 py-3">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Best Focus</p>
            <p className="text-2xl font-bold font-heading text-gray-900 dark:text-gray-50">
              {longestStreak} <span className="text-sm font-normal text-gray-400">{longestStreak === 1 ? "day" : "days"}</span>
            </p>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-surface-muted dark:bg-dark-muted px-4 py-3">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Saves Remaining</p>
            <p className="text-2xl font-bold font-heading text-gray-900 dark:text-gray-50">
              {freezeAvailable}
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs text-gray-400 dark:text-gray-500 text-center">
          Saves protect your streak if you miss a day.
          Earn one back every 7 days of focus.
        </p>
      </motion.div>
    </motion.div>
  );
}
