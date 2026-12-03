import { createAdminClient } from "@/lib/supabase/admin";
import { calculateStreakUpdate, type StreakState } from "./streaks";
import type { SessionData } from "./pipeline";

export async function handleStreakUpdate(
  data: SessionData
): Promise<{ streakUpdated: boolean; currentStreak: number | null }> {
  const admin = createAdminClient();

  let { data: streakRow } = await admin
    .from("dog_streaks")
    .select("*")
    .eq("dog_id", data.dogId)
    .single();

  if (!streakRow) {
    const { data: newRow } = await admin
      .from("dog_streaks")
      .insert({
        dog_id: data.dogId,
        current_streak: 0,
        longest_streak: 0,
        last_streak_date: null,
        freeze_available: 2,
      })
      .select()
      .single();
    streakRow = newRow;
  }

  if (!streakRow) {
    return { streakUpdated: false, currentStreak: null };
  }

  let storedTimezone = data.timezone;
  if (storedTimezone === undefined) {
    const { data: profile } = await admin
      .from("user_profiles")
      .select("timezone")
      .eq("id", data.userId)
      .single();
    storedTimezone = profile?.timezone;
  }

  const timezone = storedTimezone ?? "UTC";

  const currentState: StreakState = {
    currentStreak: streakRow.current_streak,
    longestStreak: streakRow.longest_streak,
    lastStreakDate: streakRow.last_streak_date,
    freezeAvailable: streakRow.freeze_available,
  };

  const { newState, events } = calculateStreakUpdate(
    currentState,
    new Date(),
    timezone
  );

  // No change (same day activity)
  if (events.length === 0) {
    return { streakUpdated: false, currentStreak: newState.currentStreak };
  }

  // The streak row and its event log do not read each other, so they are
  // written together.
  const [{ error: streakError }] = await Promise.all([
    admin
      .from("dog_streaks")
      .update({
        current_streak: newState.currentStreak,
        longest_streak: newState.longestStreak,
        last_streak_date: newState.lastStreakDate,
        freeze_available: newState.freezeAvailable,
        updated_at: new Date().toISOString(),
      })
      .eq("dog_id", data.dogId),
    ...events.map((event) =>
      admin.from("streak_events").insert({
        user_id: data.userId,
        event_type: event.eventType,
        streak_value: event.streakValue,
      })
    ),
  ]);

  if (streakError) {
    // The new streak was not saved, so there is no figure to report: the
    // computed one would disagree with the dashboard.
    console.error("dog_streaks update failed", streakError);
    return { streakUpdated: false, currentStreak: null };
  }

  return { streakUpdated: true, currentStreak: newState.currentStreak };
}
