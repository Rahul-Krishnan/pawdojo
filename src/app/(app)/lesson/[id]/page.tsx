import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import { LessonContent } from "@/components/lesson/lesson-content";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: lesson } = await supabase
    .from("lessons")
    .select("*, skills(id, name, key)")
    .eq("id", id)
    .single();

  if (!lesson) {
    notFound();
  }

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("active_dog_id")
    .eq("id", user.id)
    .single();

  const activeDogId = profile?.active_dog_id;

  const skillId = (lesson.skills as { id: string }).id;

  const completionQuery = supabase
    .from("lesson_completions")
    .select("id")
    .eq("lesson_id", id);

  const sessionsQuery = supabase
    .from("training_sessions")
    .select("id, rating, notes, logged_at, reps, duration_min")
    // This lesson's sessions only. Filtering by skill mixed in the sessions of
    // every other lesson in the skill.
    .eq("lesson_id", id)
    .order("logged_at", { ascending: false })
    .limit(10);

  if (activeDogId) {
    completionQuery.eq("dog_id", activeDogId);
    sessionsQuery.eq("dog_id", activeDogId);
  } else {
    completionQuery.eq("user_id", user.id);
    sessionsQuery.eq("user_id", user.id);
  }

  // The dog's XP before the session, so the celebration can fill the belt bar
  // from where it stood. Read here rather than on the log path, which is kept
  // to as few round trips as it can be.
  const dogXpQuery = activeDogId
    ? supabase.from("dogs").select("total_xp").eq("id", activeDogId).maybeSingle()
    : Promise.resolve({ data: null });

  const [{ data: completion }, { data: sessions }, { data: dogXp }] = await Promise.all([
    completionQuery.limit(1),
    sessionsQuery,
    dogXpQuery,
  ]);

  const isCompleted = completion && completion.length > 0;

  return (
    <div className="px-4 pt-6">
      <LessonContent
        lessonId={lesson.id}
        skillId={skillId}
        skillName={(lesson.skills as { name: string }).name}
        title={lesson.title}
        contentMd={lesson.content_md}
        xpReward={lesson.xp_reward}
        dogTotalXp={dogXp?.total_xp ?? null}
        isCompleted={isCompleted ?? false}
        sessions={(sessions ?? []).map((session) => ({
          id: session.id,
          rating: session.rating,
          notes: session.notes,
          loggedAt: session.logged_at,
          reps: session.reps,
          durationMin: session.duration_min,
        }))}
      />
    </div>
  );
}
