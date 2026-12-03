import { handleStreakUpdate } from "./streak-handler";
import { handleXPAward } from "./xp-handler";
import { handleAchievementCheck } from "./achievement-handler";

export type SessionData = {
  userId: string;
  dogId: string;
  sessionId: string;
  lessonId: string | null;
  skillId: string | null;
  rating: number;
  // The user's stored timezone, when the caller has already read the profile.
  // Leave it undefined and the handlers read it themselves.
  timezone?: string | null;
};

export type PipelineResult = {
  streakUpdated: boolean;
  // The streak this session leaves the dog on. Null when it could not be read.
  currentStreak: number | null;
  xpAwarded: number;
  achievementsUnlocked: string[];
  // XP the unlocked awards added, on top of xpAwarded.
  awardXp: number;
  // The dog's XP after the session and its awards. Null when it could not be
  // read, or when the session's XP did not reach it: the total would then
  // lack XP that xpAwarded reports, and a belt drawn from the two would be
  // wrong.
  totalXp: number | null;
};

export async function runGamificationPipeline(
  data: SessionData,
  // Writes the caller started that the achievement check reads (the lesson
  // completion, for one). They run alongside streak and XP instead of ahead of
  // them, and the achievement check waits for all of it.
  prerequisites: PromiseLike<unknown>[] = []
): Promise<PipelineResult> {
  // Streak and XP are independent of each other (XP never reads the streak),
  // so they run together. Achievements read both results, so they run last.
  const [streakResult, xpResult] = await Promise.all([
    handleStreakUpdate(data),
    handleXPAward(data),
    ...prerequisites,
  ]);
  const achievementResult = await handleAchievementCheck(data);

  return {
    streakUpdated: streakResult.streakUpdated,
    currentStreak: streakResult.currentStreak,
    xpAwarded: xpResult.xpAwarded,
    achievementsUnlocked: achievementResult.achievementsUnlocked,
    awardXp: achievementResult.awardXp,
    totalXp: xpResult.dogXpCredited ? achievementResult.totalXp : null,
  };
}
