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
};

export type PipelineResult = {
  streakUpdated: boolean;
  xpAwarded: number;
  achievementsUnlocked: string[];
};

export async function runGamificationPipeline(
  data: SessionData
): Promise<PipelineResult> {
  // Streak and XP are independent of each other (XP never reads the streak),
  // so they run together. Achievements read both results, so they run last.
  const [streakResult, xpResult] = await Promise.all([
    handleStreakUpdate(data),
    handleXPAward(data),
  ]);
  const achievementResult = await handleAchievementCheck(data);

  return {
    streakUpdated: streakResult.streakUpdated,
    xpAwarded: xpResult.xpAwarded,
    achievementsUnlocked: achievementResult.achievementsUnlocked,
  };
}
