import { test, expect } from "playwright/test";
import { login, readDashboardXp, submitSessionLog } from "./helpers";
import {
  snapshotAccount,
  restoreAccount,
  resetAccount,
  clearRateLimit,
  getAdmin,
  getTestUserId,
  type AccountSnapshot,
} from "./account";

// Session logging from a known-empty account. training-loop.spec.ts covers the
// loop with whatever history the account happens to have, so it can only
// assert "XP did not go down". Starting from zero lets these specs pin the
// exact numbers a brand-new user sees.
//
// The tests run in order and build on each other (first log, then a retake).

const FIRST_LESSON = "Sit: Lure and Capture";
const SECOND_LESSON = "Down: From Sit to Down";

let snapshot: AccountSnapshot;
let dogId: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  snapshot = await snapshotAccount();
  dogId = await resetAccount();
});

test.afterAll(async () => {
  if (snapshot) await restoreAccount(snapshot);
});

test.describe("session logging on a fresh account", () => {
  test("first log awards 35 XP, three awards, a 1-day streak, and advances the path", async ({
    page,
  }) => {
    await login(page);

    // Day zero.
    expect(await readDashboardXp(page)).toBe(0);
    await expect(page.locator("button", { hasText: /days? focus/ })).toContainText("0");
    await expect(page.locator('a[href^="/lesson/"]').first()).toContainText(FIRST_LESSON);

    await page.locator('a[href^="/lesson/"]').first().click();
    await page.waitForURL("**/lesson/**");
    await expect(page.locator("h1")).toHaveText(FIRST_LESSON);
    // Nothing practiced yet: no badge, no history.
    await expect(page.locator("text=/Practiced \\d+ time/")).toHaveCount(0);
    await expect(page.locator("text=/Session History/")).toHaveCount(0);

    await page.getByRole("button", { name: "5", exact: true }).click();
    await expect(page.locator("text=Nailed it")).toBeVisible();
    await page.fill("#notes", "<b>held it</b> for 3 seconds");

    const startedAt = Date.now();
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text="Session logged!"')).toBeVisible({ timeout: 30000 });
    const elapsedMs = Date.now() - startedAt;

    // 25 for the first session of the day + 10 for completing the lesson,
    // and 25 + 25 + 50 from the three awards it unlocks.
    await expect(page.locator('text="+135 XP"')).toBeVisible();
    await expect(page.locator('text="Includes 100 XP from awards"')).toBeVisible();
    await expect(page.locator('text="135 / 400"')).toBeVisible();

    // Regression: this took ~10s when each award's progress row was written in
    // its own round trip. It is ~4s against a remote database from a laptop;
    // the budget leaves room for a slow network without hiding a regression.
    expect(elapsedMs).toBeLessThan(8000);

    // First session ever: the focus streak starts at one day.
    await expect(page.locator('text="Focus extended"')).toBeVisible();
    await expect(page.locator('text="1 day"')).toBeVisible();

    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator('text="Award Earned!"')).toBeVisible({ timeout: 5000 });
    for (const award of ["First Steps", "Real Training", "Nailed It"]) {
      await expect(page.locator("h3", { hasText: award }).or(page.locator(`text="${award}"`)).first()).toBeVisible();
    }
    await page.locator('button:has-text("Awesome!")').click();
    await page.waitForURL("**/dashboard", { timeout: 15000 });

    // 35 from the session + 25 + 25 + 50 for the three awards.
    await expect(async () => {
      expect(await readDashboardXp(page)).toBe(135);
    }).toPass({ timeout: 10000 });
    const streakCard = page.locator("button", { hasText: /days? focus/ });
    await expect(streakCard).toContainText("1");
    await expect(streakCard).toContainText("day focus");
    await expect(streakCard).toContainText("2 saves remaining");
    await expect(page.locator('a[href^="/lesson/"]').first()).toContainText(SECOND_LESSON);

    // The note is shown as typed, never interpreted as markup.
    const recent = page.locator("section", { hasText: "Recent Sessions" });
    await expect(recent).toContainText("<b>held it</b> for 3 seconds");
    await expect(recent.locator("b")).toHaveCount(0);

    // The ledger agrees with what the dashboard shows.
    const admin = getAdmin();
    const userId = await getTestUserId();
    const { data: ledger } = await admin
      .from("xp_transactions")
      .select("xp_amount")
      .eq("user_id", userId);
    expect((ledger ?? []).reduce((sum, row) => sum + row.xp_amount, 0)).toBe(135);
    const { data: dog } = await admin
      .from("dogs")
      .select("total_xp")
      .eq("id", dogId)
      .single();
    expect(dog?.total_xp).toBe(135);
  });

  test("retaking a completed lesson logs a session without advancing the path or double-counting", async ({
    page,
  }) => {
    await clearRateLimit();
    await login(page);
    const xpBefore = await readDashboardXp(page);

    await page.goto("/progress");
    await page.locator("a", { hasText: FIRST_LESSON }).click();
    await page.waitForURL("**/lesson/**");
    await expect(page.locator("text=Practiced 1 time")).toBeVisible();
    await expect(page.locator("text=Practiced 1 times")).toHaveCount(0);

    await submitSessionLog(page);

    // A retake earns session XP but the path stays on the second lesson.
    await expect(async () => {
      expect(await readDashboardXp(page)).toBeGreaterThan(xpBefore);
    }).toPass({ timeout: 10000 });
    await expect(page.locator('a[href^="/lesson/"]').first()).toContainText(SECOND_LESSON);
    await expect(page.locator("button", { hasText: /days? focus/ })).toContainText("1");

    // Still one completed Sit lesson, now with two sessions behind it.
    await page.goto("/progress");
    const sitCard = page.locator("div.rounded-2xl", { hasText: FIRST_LESSON });
    await expect(sitCard).toContainText("1/5");
    await expect(page.locator("button", { hasText: "Sessions" })).toContainText("2");

    const admin = getAdmin();
    const { data: completions } = await admin
      .from("lesson_completions")
      .select("id")
      .eq("dog_id", dogId);
    expect(completions).toHaveLength(1);
    const { data: progress } = await admin
      .from("dog_skill_progress")
      .select("lessons_done")
      .eq("dog_id", dogId);
    expect(progress).toHaveLength(1);
    expect(progress?.[0].lessons_done).toBe(1);
  });

  test("session history lists every logged session", async ({ page }) => {
    await login(page);
    await page.goto("/progress");
    await page.locator("button", { hasText: "Sessions" }).click();

    await expect(page.locator("h2", { hasText: "Session History" })).toBeVisible();
    await expect(page.locator("text=All sessions loaded")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("text=<b>held it</b> for 3 seconds").last()).toBeVisible();

    await page.locator("button", { hasText: "Done" }).click();
    await expect(page.locator("h2", { hasText: "Session History" })).toHaveCount(0);
  });

  test("notes over 1000 characters are rejected and the form stays usable", async ({
    page,
  }) => {
    await clearRateLimit();
    await login(page);
    await page.locator('a[href^="/lesson/"]').first().click();
    await page.waitForURL("**/lesson/**");

    const sessionsBefore = await countSessions();

    await page.fill("#notes", "x".repeat(1001));
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("text=Notes too long (max 1000 characters)")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('button[type="submit"]')).toBeEnabled();
    await expect(page.locator('text="Session logged!"')).toHaveCount(0);
    expect(await countSessions()).toBe(sessionsBefore);
  });

  // Regression: sessions only recorded their skill, so every screen that names
  // a session's lesson showed the FIRST lesson of that skill. Logging "Sit:
  // Adding the Cue" appeared as "Sit: Lure and Capture", and a lesson that had
  // never been practiced showed another lesson's history. Sessions now carry
  // their lesson (migration 013).
  test("a session is listed under the lesson that was practiced", async ({ page }) => {
    const OTHER_SIT_LESSON = "Sit: Adding the Cue";
    await clearRateLimit();
    await login(page);
    await page.goto("/progress");
    await page.locator("a", { hasText: OTHER_SIT_LESSON }).click();
    await page.waitForURL("**/lesson/**");
    await expect(page.locator("h1")).toHaveText(OTHER_SIT_LESSON);

    // Never practiced: no history borrowed from "Sit: Lure and Capture", which
    // has two sessions by now.
    await expect(page.locator("text=/Session History/")).toHaveCount(0);
    await expect(page.locator("text=/Practiced \\d+ time/")).toHaveCount(0);

    await page.fill("#notes", "cue only");
    await submitSessionLog(page);

    // Recent Sessions names the right lesson and links to it.
    const recent = page.locator("section", { hasText: "Recent Sessions" });
    const newest = recent.locator("a").first();
    await expect(newest).toContainText("cue only");
    await expect(newest).toContainText(OTHER_SIT_LESSON);
    await expect(recent.locator("a", { hasText: FIRST_LESSON })).toHaveCount(2);

    await newest.click();
    await page.waitForURL("**/lesson/**");
    await expect(page.locator("h1")).toHaveText(OTHER_SIT_LESSON);
    // Its own single session, not the skill's three.
    await expect(page.locator("text=Practiced 1 time")).toBeVisible();
    await expect(page.locator("text=Session History (1)")).toBeVisible();

    // The first lesson still shows only its own two.
    await page.goto("/progress");
    await page.locator("a", { hasText: FIRST_LESSON }).click();
    await page.waitForURL("**/lesson/**");
    await expect(page.locator("text=Practiced 2 times")).toBeVisible();
    await expect(page.locator("text=Session History (2)")).toBeVisible();

    // The full history modal agrees.
    await page.goto("/progress");
    await page.locator("button", { hasText: "Sessions" }).click();
    await expect(page.locator("text=All sessions loaded")).toBeVisible({ timeout: 10000 });
    const modal = page.locator("div.fixed", { hasText: "Session History" });
    await expect(modal.locator("a", { hasText: OTHER_SIT_LESSON })).toHaveCount(1);
    await expect(modal.locator("a", { hasText: FIRST_LESSON })).toHaveCount(2);
  });

  // Sessions logged before migration 013 have no lesson. They are labelled by
  // skill rather than guessed at, and do not appear in any lesson's history.
  test("a session with no recorded lesson is labelled by its skill", async ({ page }) => {
    const admin = getAdmin();
    const { data: lesson } = await admin
      .from("lessons")
      .select("id, skill_id, skills(name)")
      .eq("title", "Stay: Building Duration")
      .single();
    const skillName = (lesson!.skills as unknown as { name: string }).name;
    const { error } = await admin.from("training_sessions").insert({
      user_id: await getTestUserId(),
      dog_id: dogId,
      skill_id: lesson!.skill_id,
      lesson_id: null,
      rating: 4,
      notes: "legacy session",
    });
    expect(error).toBeNull();

    await login(page);
    const card = page
      .locator("section", { hasText: "Recent Sessions" })
      .locator("div.rounded-xl, a", { hasText: "legacy session" })
      .first();
    await expect(card).toContainText(skillName);
    await expect(card).not.toContainText("Stay: Building Duration");

    await page.goto(`/lesson/${lesson!.id}`);
    await expect(page.locator("h1")).toHaveText("Stay: Building Duration");
    await expect(page.locator("text=/Session History/")).toHaveCount(0);
  });
});

async function countSessions(): Promise<number> {
  const { count } = await getAdmin()
    .from("training_sessions")
    .select("id", { count: "exact", head: true })
    .eq("dog_id", dogId);
  return count ?? 0;
}
