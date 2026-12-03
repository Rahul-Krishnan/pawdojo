import { createAdminClient } from "@/lib/supabase/admin";
import {
  evaluateAchievements,
  type AchievementDef,
  type AchievementState,
  type UserStats,
} from "./achievements";
import type { SessionData } from "./pipeline";

// Postgres error code for a unique-constraint violation.
const UNIQUE_VIOLATION = "23505";

export async function handleAchievementCheck(
  data: SessionData
): Promise<{
  achievementsUnlocked: string[];
  // XP the unlocked awards added to the dog's total.
  awardXp: number;
  // The dog's XP once the session and its awards are counted. Null when the
  // dog row could not be read.
  totalXp: number | null;
}> {
  const admin = createAdminClient();

  // Every read below is independent, so issue them together. Run one after
  // another they cost nine sequential round trips on every session log.
  const [
    { data: defs },
    { data: userAchievements },
    { data: dogRow },
    { data: dogStreakRows },
    { count: sessionCount },
    { data: completions },
    { data: allLessons },
    { count: perfectCount },
    { data: basicSkills },
  ] = await Promise.all([
    admin.from("achievement_definitions").select("*"),
    admin.from("user_achievements").select("*").eq("user_id", data.userId),
    // Stats are scoped to the active dog.
    admin.from("dogs").select("total_xp").eq("id", data.dogId).single(),
    // Read streak from dog_streaks (not user_profiles)
    admin
      .from("dog_streaks")
      .select("current_streak")
      .eq("dog_id", data.dogId)
      .limit(1),
    admin
      .from("training_sessions")
      .select("id", { count: "exact", head: true })
      .eq("dog_id", data.dogId),
    admin
      .from("lesson_completions")
      .select("lesson_id, lessons(skill_id, skills(key))")
      .eq("dog_id", data.dogId),
    admin.from("lessons").select("skill_id, skills(key)"),
    admin
      .from("training_sessions")
      .select("id", { count: "exact", head: true })
      .eq("dog_id", data.dogId)
      .eq("rating", 5),
    admin.from("skills").select("key").eq("category", "basics"),
  ]);

  // This read runs after the session's XP is awarded (the pipeline orders
  // it), so it is the dog's total with the session in and the awards not yet.
  // A second log for the same dog landing between this read and the return is
  // not counted, so the celebration can show a total short by that log's XP.
  // The stored total stays right; only that one screen is behind.
  const totalXpBeforeAwards: number | null = dogRow?.total_xp ?? null;

  if (!defs || defs.length === 0) {
    return { achievementsUnlocked: [], awardXp: 0, totalXp: totalXpBeforeAwards };
  }

  const dogStreak = dogStreakRows?.[0];

  const completedLessonsBySkill: Record<string, number> = {};
  const countedLessons = new Set<string>();
  for (const c of completions ?? []) {
    const lesson = c.lessons as unknown as { skill_id: string; skills: { key: string } };
    if (lesson?.skills?.key && !countedLessons.has(c.lesson_id)) {
      countedLessons.add(c.lesson_id);
      completedLessonsBySkill[lesson.skills.key] =
        (completedLessonsBySkill[lesson.skills.key] ?? 0) + 1;
    }
  }

  const totalLessonsPerSkill: Record<string, number> = {};
  for (const l of allLessons ?? []) {
    const skill = l.skills as unknown as { key: string };
    if (skill?.key) {
      totalLessonsPerSkill[skill.key] = (totalLessonsPerSkill[skill.key] ?? 0) + 1;
    }
  }

  const stats: UserStats = {
    currentStreak: dogStreak?.current_streak ?? 0,
    totalSessions: sessionCount ?? 0,
    totalXp: dogRow?.total_xp ?? 0,
    completedLessonsBySkill,
    totalLessonsPerSkill,
    hasSessionRating5: (perfectCount ?? 0) > 0,
    basicSkillKeys: (basicSkills ?? []).map((s) => s.key),
  };

  const currentState: AchievementState[] = (userAchievements ?? []).map(
    (a) => ({
      achievementDefId: a.achievement_def_id,
      progress: a.progress,
      isUnlocked: a.unlocked_at !== null,
    })
  );

  const achievementDefs: AchievementDef[] = defs.map((d) => ({
    id: d.id,
    key: d.key,
    name: d.name,
    description: d.description ?? "",
    conditionType: d.condition_type,
    conditionValue: d.condition_value as Record<string, unknown>,
    xpReward: d.xp_reward,
  }));

  const result = evaluateAchievements(achievementDefs, stats, currentState);

  // One upsert for all progress rows. Writing them one at a time made a
  // session log take ~10s (one round trip per achievement definition).
  if (result.progressUpdates.length > 0) {
    const unlockedAt = new Date().toISOString();
    const { error: progressError } = await admin.from("user_achievements").upsert(
      result.progressUpdates.map((update) => ({
        user_id: data.userId,
        achievement_def_id: update.achievementDefId,
        progress: update.progress,
        unlocked_at: result.newlyUnlocked.includes(update.achievementDefId)
          ? unlockedAt
          : null,
      })),
      { onConflict: "user_id,achievement_def_id" }
    );
    if (progressError) {
      // Stop here: with no unlocked_at stored, these awards would "unlock"
      // again on every later log. Paying or announcing them now would repeat
      // each time; the next successful log unlocks, pays and announces once.
      console.error("user_achievements upsert failed", progressError);
      return { achievementsUnlocked: [], awardXp: 0, totalXp: totalXpBeforeAwards };
    }
  }

  const unlockedDefs = result.newlyUnlocked
    .map((defId) => achievementDefs.find((d) => d.id === defId))
    .filter((def): def is AchievementDef => def !== undefined);

  // Each reward keeps its own insert so one idempotency-key conflict cannot
  // reject the others, but the inserts go out together and the XP totals are
  // bumped once with the sum.
  const rewarded = unlockedDefs.filter((def) => def.xpReward > 0);
  const insertResults = await Promise.all(
    rewarded.map((def) =>
      admin.from("xp_transactions").insert({
        user_id: data.userId,
        action_type: "achievement_unlock",
        action_ref: def.id,
        xp_amount: def.xpReward,
        idempotency_key: `${data.userId}:achievement:${def.id}`,
      })
    )
  );

  // The totals follow the ledger: only a reward whose row was written counts.
  // A unique violation means it was already paid (a concurrent log, or an
  // earlier one), which is expected and not worth a log line.
  let rewardXp = 0;
  insertResults.forEach(({ error }, index) => {
    if (!error) {
      rewardXp += rewarded[index].xpReward;
    } else if (error.code !== UNIQUE_VIOLATION) {
      console.error("achievement xp_transactions insert failed", error);
    }
  });

  // Check each RPC's error like xp-handler does: a silent failure here would
  // leave the dog/user XP totals behind the recorded transactions.
  let awardXp = 0;
  if (rewardXp > 0) {
    const [{ error: dogXpError }, { error: userXpError }] = await Promise.all([
      admin.rpc("increment_dog_xp", { dog_id_param: data.dogId, xp_amount: rewardXp }),
      admin.rpc("increment_user_xp", { user_id_param: data.userId, xp_amount: rewardXp }),
    ]);
    if (dogXpError) {
      console.error("increment_dog_xp failed (achievement reward)", dogXpError);
    } else {
      // Report only what reached the dog's total, so the figure the
      // celebration shows matches the dashboard.
      awardXp = rewardXp;
    }
    if (userXpError) {
      console.error("increment_user_xp failed (achievement reward)", userXpError);
    }
  }

  return {
    achievementsUnlocked: unlockedDefs.map((def) => def.name),
    awardXp,
    totalXp: totalXpBeforeAwards === null ? null : totalXpBeforeAwards + awardXp,
  };
}
