import { describe, it, expect } from "vitest";
import { pickNextLesson } from "@/lib/lessons/next-lesson";

const lessons = [
  { id: "sit-1", skill_id: "sit" },
  { id: "down-1", skill_id: "down" },
  { id: "stay-1", skill_id: "stay" },
  { id: "come-1", skill_id: "come" },
  { id: "heel-1", skill_id: "heel" },
];

function rated(skillId: string, rating: number) {
  return { skill_id: skillId, rating, logged_at: "2026-12-01T00:00:00Z" };
}

function pick(opts: {
  completed?: string[];
  skipped?: string[];
  ratings?: ReturnType<typeof rated>[];
  lessons?: typeof lessons;
}) {
  return pickNextLesson({
    lessons: opts.lessons ?? lessons,
    completedLessonIds: new Set(opts.completed ?? []),
    skippedLessonIds: new Set(opts.skipped ?? []),
    sessionRatings: opts.ratings ?? [],
  });
}

describe("pickNextLesson", () => {
  it("suggests the first lesson not yet completed", () => {
    expect(pick({ completed: ["sit-1"] })).toEqual({
      lesson: lessons[1],
      isReview: false,
    });
  });

  it("moves to the following lesson when a new lesson is skipped", () => {
    expect(pick({ completed: ["sit-1"], skipped: ["down-1"] }).lesson?.id).toBe("stay-1");
  });

  it("brings a skipped lesson back once nothing new is left", () => {
    const result = pick({
      completed: ["sit-1", "down-1", "stay-1", "come-1"],
      skipped: ["heel-1"],
      ratings: [rated("sit", 5)],
    });
    expect(result).toEqual({ lesson: lessons[4], isReview: false });
  });

  describe("review of a weak skill", () => {
    const threeDoneSitWeak = {
      completed: ["sit-1", "down-1", "stay-1"],
      ratings: [rated("sit", 2), rated("down", 5), rated("stay", 5)],
    };

    it("is suggested after every third completed lesson", () => {
      expect(pick(threeDoneSitWeak)).toEqual({ lesson: lessons[0], isReview: true });
    });

    it("moves on to the next new lesson when the review is skipped", () => {
      const result = pick({ ...threeDoneSitWeak, skipped: ["sit-1"] });
      expect(result).toEqual({ lesson: lessons[3], isReview: false });
    });

    it("offers the next weak skill when the weakest one's review is skipped", () => {
      const result = pick({
        completed: ["sit-1", "down-1", "stay-1"],
        ratings: [rated("sit", 1), rated("down", 3), rated("stay", 5)],
        skipped: ["sit-1"],
      });
      expect(result).toEqual({ lesson: lessons[1], isReview: true });
    });

    it("shows nothing when every lesson is done and the only review is skipped", () => {
      const result = pick({
        completed: lessons.map((lesson) => lesson.id),
        ratings: [rated("sit", 2)],
        skipped: ["sit-1"],
      });
      expect(result).toEqual({ lesson: null, isReview: false });
    });
  });
});
