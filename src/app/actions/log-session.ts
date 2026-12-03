"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runGamificationPipeline } from "@/lib/gamification/pipeline";
import { revalidatePath } from "next/cache";

export async function logSession(formData: {
  lessonId: string;
  skillId: string;
  rating: number;
  reps: number | null;
  durationMin: number | null;
  notes: string;
  isRetake?: boolean;
}) {
  // Phase timings for one log, written to the function log on success. The
  // success card waits on this whole action, so this is the number to watch.
  const startedAt = performance.now();
  const sinceStart = () => Math.round(performance.now() - startedAt);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const authMs = sinceStart();

  if (!user) {
    return { error: "Not authenticated" };
  }

  if (!formData.lessonId || !formData.skillId) {
    return { error: "Missing lesson or skill" };
  }

  // Independent reads: issue them together rather than back to back.
  const [{ data: lessonCheck }, { data: profileData }] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, skill_id")
      .eq("id", formData.lessonId)
      .single(),
    supabase
      .from("user_profiles")
      .select("active_dog_id, timezone")
      .eq("id", user.id)
      .single(),
  ]);

  if (!lessonCheck) {
    return { error: "Lesson not found" };
  }
  if (lessonCheck.skill_id !== formData.skillId) {
    return { error: "Lesson does not belong to this skill" };
  }
  if (typeof formData.rating !== "number" || formData.rating < 1 || formData.rating > 5) {
    return { error: "Rating must be between 1 and 5" };
  }
  if (formData.reps !== null && (typeof formData.reps !== "number" || formData.reps < 0)) {
    return { error: "Invalid reps value" };
  }
  if (formData.durationMin !== null && (typeof formData.durationMin !== "number" || formData.durationMin < 0)) {
    return { error: "Invalid duration value" };
  }
  if (formData.notes && formData.notes.length > 1000) {
    return { error: "Notes too long (max 1000 characters)" };
  }

  let dogId = profileData?.active_dog_id;

  if (!dogId) {
    const { data: firstDog } = await supabase
      .from("dogs")
      .select("id")
      .eq("user_id", user.id)
      .order("created_at")
      .limit(1)
      .single();
    dogId = firstDog?.id;
  }

  if (!dogId) {
    return { error: "No dog found" };
  }

  const dog = { id: dogId };

  const admin = createAdminClient();

  // Rate limit (L2): at most one session log per RATE_LIMIT_MS per user.
  // check_session_rate (migration 012) takes a per-user advisory lock and does
  // the check-and-record atomically, so concurrent logs cannot both pass the
  // way the old read-then-insert soft check could. This bounds row-flooding of
  // training_sessions; the authoritative daily XP cap stays in award_session_xp.
  // Fail open: a transient rate-limiter error must not block a legitimate log.
  const RATE_LIMIT_MS = 2000;
  const { data: rateAllowed, error: rateError } = await admin.rpc("check_session_rate", {
    p_user_id: user.id,
    p_min_interval_ms: RATE_LIMIT_MS,
  });

  if (rateError) {
    console.error("check_session_rate failed:", rateError.message);
  } else if (rateAllowed === false) {
    return { error: "You're logging sessions too quickly. Please wait a moment." };
  }

  // Create training session (always, even on retake)
  const { data: session, error: sessionError } = await admin
    .from("training_sessions")
    .insert({
      user_id: user.id,
      dog_id: dog.id,
      skill_id: formData.skillId,
      // Which lesson was practiced (migration 013). Without it a session can
      // only be traced to its skill, and the UI named the wrong lesson.
      lesson_id: formData.lessonId,
      rating: formData.rating,
      reps: formData.reps,
      duration_min: formData.durationMin,
      notes: formData.notes || null,
    })
    .select()
    .single();

  if (sessionError) {
    console.error("Failed to create training session:", sessionError.message);
    return { error: "Failed to log session. Please try again." };
  }

  const sessionInsertedMs = sinceStart();

  // Streak and XP read neither of these writes, so they all start together.
  // The pipeline holds its achievement check, which counts completions, until
  // both have landed.
  const bookkeeping = [
    recordLessonCompletion(admin, user.id, dog.id, formData),
    recordSkillProgress(admin, user.id, dog.id, formData),
  ];

  const pipelineResult = await runGamificationPipeline(
    {
      userId: user.id,
      dogId: dog.id,
      sessionId: session.id,
      lessonId: formData.isRetake ? null : formData.lessonId,
      skillId: formData.skillId,
      rating: formData.rating,
      // undefined when the profile row could not be read: the handlers then
      // look the timezone up themselves.
      timezone: profileData?.timezone,
    },
    bookkeeping
  );

  console.log(
    "logSession timing",
    JSON.stringify({ authMs, sessionInsertedMs, totalMs: sinceStart() })
  );

  revalidatePath("/dashboard");
  revalidatePath("/progress");
  revalidatePath("/practice");

  return {
    success: true,
    xpAwarded: pipelineResult.xpAwarded,
    achievementsUnlocked: pipelineResult.achievementsUnlocked,
    streakUpdated: pipelineResult.streakUpdated,
    currentStreak: pipelineResult.currentStreak,
    awardXp: pipelineResult.awardXp,
    totalXp: pipelineResult.totalXp,
  };
}

type AdminClient = ReturnType<typeof createAdminClient>;
type SessionLogInput = {
  lessonId: string;
  skillId: string;
  rating: number;
  isRetake?: boolean;
};

// Only create lesson completion on first time (not retake). Upsert on the
// unique constraint so a double-submit cannot create duplicates.
async function recordLessonCompletion(
  admin: AdminClient,
  userId: string,
  dogId: string,
  formData: SessionLogInput
) {
  if (formData.isRetake) return;
  await admin.from("lesson_completions").upsert({
    user_id: userId,
    dog_id: dogId,
    lesson_id: formData.lessonId,
    score: formData.rating / 5,
    xp_awarded: 0,
  }, { onConflict: "dog_id,lesson_id", ignoreDuplicates: true });
}

async function recordSkillProgress(
  admin: AdminClient,
  userId: string,
  dogId: string,
  formData: SessionLogInput
) {
  const { data: existingProgress } = await admin
    .from("dog_skill_progress")
    .select("*")
    .eq("dog_id", dogId)
    .eq("skill_id", formData.skillId)
    .single();

  if (existingProgress) {
    await admin
      .from("dog_skill_progress")
      .update({
        lessons_done: formData.isRetake
          ? existingProgress.lessons_done
          : existingProgress.lessons_done + 1,
        last_practiced_at: new Date().toISOString(),
      })
      .eq("id", existingProgress.id);
  } else {
    await admin.from("dog_skill_progress").insert({
      user_id: userId,
      dog_id: dogId,
      skill_id: formData.skillId,
      lessons_done: formData.isRetake ? 0 : 1,
      last_practiced_at: new Date().toISOString(),
    });
  }
}
