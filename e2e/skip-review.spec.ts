import { test, expect } from "playwright/test";
import { login } from "./helpers";
import {
  snapshotAccount,
  restoreAccount,
  resetAccount,
  getAdmin,
  getTestUserId,
  type AccountSnapshot,
} from "./account";

// The dashboard suggests a review after every third completed lesson when a
// skill is rated 3 or lower. Skipping that review used to bring the same
// lesson straight back. This seeds exactly that state: three lessons done, the
// first one's skill rated low.

type Lesson = { id: string; title: string; skill_id: string };

let snapshot: AccountSnapshot;
let lessons: Lesson[];

test.beforeAll(async () => {
  snapshot = await snapshotAccount();
  const dogId = await resetAccount();
  const admin = getAdmin();
  const userId = await getTestUserId();

  const { data, error } = await admin
    .from("lessons")
    .select("id, title, skill_id")
    .order("path_order", { ascending: true })
    .limit(4);
  if (error || !data || data.length < 4) {
    throw new Error(`Need four seeded lessons: ${error?.message ?? data?.length}`);
  }
  lessons = data as Lesson[];

  const completions = await admin.from("lesson_completions").insert(
    lessons.slice(0, 3).map((lesson) => ({
      user_id: userId,
      dog_id: dogId,
      lesson_id: lesson.id,
    }))
  );
  if (completions.error) throw new Error(completions.error.message);

  const session = await admin.from("training_sessions").insert({
    user_id: userId,
    dog_id: dogId,
    skill_id: lessons[0].skill_id,
    lesson_id: lessons[0].id,
    rating: 2,
  });
  if (session.error) throw new Error(session.error.message);
});

test.afterAll(async () => {
  if (snapshot) await restoreAccount(snapshot);
});

test("skipping a review moves the dashboard on to the next new lesson", async ({
  page,
}) => {
  await login(page);

  await expect(page.locator('h2:has-text("Next Lesson (Review)")')).toBeVisible();
  const suggested = page.locator('a[href^="/lesson/"]').first();
  await expect(suggested).toHaveAttribute("href", `/lesson/${lessons[0].id}`);

  await page.locator('button:has-text("Skip this lesson")').click();

  await expect(suggested).toHaveAttribute("href", `/lesson/${lessons[3].id}`, {
    timeout: 10000,
  });
  await expect(page.locator('h2:has-text("Next Lesson (Review)")')).toHaveCount(0);

  // The skip is remembered, not just applied to this render.
  await page.reload();
  await expect(suggested).toHaveAttribute("href", `/lesson/${lessons[3].id}`);
});
