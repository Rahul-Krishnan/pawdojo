// Chooses the lesson the dashboard suggests next.

type LessonRef = { id: string; skill_id: string | null };

type RatedSession = {
  skill_id: string | null;
  rating: number | null;
  logged_at: string;
};

export function pickNextLesson<T extends LessonRef>({
  lessons,
  completedLessonIds,
  skippedLessonIds,
  sessionRatings,
}: {
  // In path order.
  lessons: T[];
  completedLessonIds: Set<string>;
  skippedLessonIds: Set<string>;
  // Newest first.
  sessionRatings: RatedSession[];
}): { lesson: T | null; isReview: boolean } {
  const ratingsBySkill = new Map<string, { total: number; count: number; lastDate: string }>();
  for (const session of sessionRatings) {
    if (!session.skill_id || !session.rating) continue;
    const existing = ratingsBySkill.get(session.skill_id);
    if (existing) {
      existing.total += session.rating;
      existing.count += 1;
    } else {
      ratingsBySkill.set(session.skill_id, {
        total: session.rating,
        count: 1,
        lastDate: session.logged_at,
      });
    }
  }

  const weakSkills: { skillId: string; avg: number; lastDate: string }[] = [];
  for (const [skillId, data] of ratingsBySkill) {
    const avg = data.total / data.count;
    if (avg <= 3) {
      weakSkills.push({ skillId, avg, lastDate: data.lastDate });
    }
  }
  weakSkills.sort((a, b) => a.avg - b.avg);

  // A skipped review stays away, the same as a skipped new lesson.
  let reviewLesson: T | null = null;
  for (const weak of weakSkills) {
    const found = lessons.find(
      (lesson) =>
        lesson.skill_id === weak.skillId &&
        completedLessonIds.has(lesson.id) &&
        !skippedLessonIds.has(lesson.id)
    );
    if (found) {
      reviewLesson = found;
      break;
    }
  }

  const nextNewLesson = lessons.find(
    (lesson) => !completedLessonIds.has(lesson.id) && !skippedLessonIds.has(lesson.id)
  );

  // Skipped lessons aren't permanent: if nothing new remains, resurface the first skipped one.
  const nextSkippedLesson = !nextNewLesson
    ? lessons.find(
        (lesson) => !completedLessonIds.has(lesson.id) && skippedLessonIds.has(lesson.id)
      )
    : null;

  // Surface a review every third completed lesson, when a weak skill exists.
  const completedCount = completedLessonIds.size;
  const showReview = reviewLesson && completedCount > 0 && completedCount % 3 === 0;

  let nextLesson = nextNewLesson ?? nextSkippedLesson ?? null;
  let isReview = false;

  if (showReview && reviewLesson) {
    nextLesson = reviewLesson;
    isReview = true;
  } else if (!nextNewLesson && !nextSkippedLesson && reviewLesson) {
    nextLesson = reviewLesson;
    isReview = true;
  }

  return { lesson: nextLesson, isReview };
}
