import { test, expect, type Locator, type Page } from "playwright/test";
import { login } from "./helpers";
import {
  snapshotAccount,
  restoreAccount,
  resetAccount,
  getAdmin,
  type AccountSnapshot,
} from "./account";

// The mascot wears the active dog's current belt on the dashboard, progress
// and profile pages. Onboarding and the logged-out pages keep the brand logo.
// Seeds the dog's level, renders the real pages, and checks both which image
// each surface asks for and that the file actually loaded.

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

// total_xp is level^2 * 100, the same curve the app levels a dog on.
async function setLevel(level: number) {
  const { error } = await getAdmin()
    .from("dogs")
    .update({ current_level: level, total_xp: level * level * 100 })
    .eq("id", dogId);
  if (error) throw new Error(`seed level ${level}: ${error.message}`);
}

// next/image lazy-loads, and Next appends ?dpl=<id> to the src on a deploy.
async function expectDog(image: Locator, file: string) {
  await expect(image).toHaveAttribute("src", new RegExp(`/images/dog/${file}\\.webp(\\?|$)`));
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
}

async function expectDashboardDogs(page: Page, belt: string) {
  await expectDog(page.locator('img[alt="Paw Dojo"]'), `bow-${belt}`);
  const streakCard = page.locator("button", { hasText: /days? focus/ });
  await expectDog(streakCard.locator("img"), `sit-${belt}`);
  const lessonCard = page.locator('a[href^="/lesson/"]', { hasText: "Start Training" });
  await expectDog(lessonCard.locator("img"), `bow-${belt}`);

  // The belt colour also glows behind the dog, except on the lesson card,
  // where the dog is a faded watermark.
  await expect(streakCard.locator(".belt-glow")).toHaveAttribute("data-belt", belt);
  await expect(streakCard.locator(".belt-glow")).not.toHaveCSS("background-image", "none");
  await expect(lessonCard.locator(".belt-glow")).toHaveCount(0);
}

test.describe("belt-coloured mascot", () => {
  test("a green belt dog shows the green belt on dashboard, progress and profile", async ({
    page,
  }) => {
    await setLevel(6);
    await login(page);

    await expectDashboardDogs(page, "green");
    await page.screenshot({ path: "e2e/screenshots/belt-dog-dashboard-green.png" });

    // The streak card's modal carries the same dog.
    await page.locator("button", { hasText: /days? focus/ }).click();
    await expectDog(
      page.locator("div.fixed", { hasText: "Current Focus" }).locator("img"),
      "sit-green"
    );
    await page.getByRole("button", { name: "Done" }).click();

    await page.goto("/progress");
    const focusCard = page.locator('button:has-text("Best Focus")');
    await expectDog(focusCard.locator("img"), "sit-green");

    await page.goto("/profile");
    await expectDog(page.locator("div.rounded-2xl", { has: page.locator("h3") }).locator("img").first(), "bow-green");
    await page.screenshot({ path: "e2e/screenshots/belt-dog-profile-green.png" });
  });

  test("the dog changes belt when the level does", async ({ page }) => {
    await setLevel(20);
    await login(page);
    await expectDashboardDogs(page, "black");
    await page.screenshot({ path: "e2e/screenshots/belt-dog-dashboard-black.png" });

    await setLevel(1);
    await page.reload();
    await expectDashboardDogs(page, "white");
    await page.screenshot({ path: "e2e/screenshots/belt-dog-dashboard-white.png" });
  });

  test("logged-out pages keep the red brand logo", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator('img[src*="logo-with-title.svg"]')).toBeVisible();
    await expect(page.locator('img[src*="/images/dog/"]')).toHaveCount(0);
  });
});
