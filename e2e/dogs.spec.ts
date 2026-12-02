import { test, expect, type Page } from "playwright/test";
import { login } from "./helpers";
import {
  snapshotAccount,
  restoreAccount,
  resetAccount,
  getAdmin,
  getTestUserId,
  type AccountSnapshot,
} from "./account";

// Dog management: add, edit, switch, delete, and the validation around them.

let snapshot: AccountSnapshot;
let firstDogId: string;
let firstDogName: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  snapshot = await snapshotAccount();
  firstDogId = await resetAccount();
  firstDogName = snapshot.dogs.find((d) => d.id === firstDogId)?.name as string;
});

test.afterAll(async () => {
  if (snapshot) await restoreAccount(snapshot);
});

async function dogNames(): Promise<string[]> {
  const { data } = await getAdmin()
    .from("dogs")
    .select("name")
    .eq("user_id", await getTestUserId())
    .order("created_at");
  return (data ?? []).map((d) => d.name as string);
}

async function openEdit(page: Page, dogName: string) {
  const card = page.locator("div.rounded-2xl", {
    has: page.locator("h3", { hasText: dogName }),
  });
  await card.getByRole("button", { name: "Edit" }).click();
  return card;
}

test.describe("dog management", () => {
  test("the only dog cannot be deleted", async ({ page }) => {
    await login(page);
    await page.goto("/profile");
    await expect(page.locator("h3", { hasText: firstDogName })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  });

  test("add-dog form rejects a blank name and an over-long breed", async ({ page }) => {
    await login(page);
    await page.goto("/onboarding");
    await expect(page.locator("h1")).toHaveText("Add another dog");

    await page.fill("#name", "   ");
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("text=Dog name is required")).toBeVisible();

    await page.fill("#name", "Pixel");
    await page.fill("#breed", "b".repeat(101));
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("text=Breed name too long")).toBeVisible();

    expect(page.url()).toContain("/onboarding");
    expect(await dogNames()).toEqual([firstDogName]);
  });

  // Regression: "Add another dog" was a dead end. The page has no nav, so the
  // only way out without creating a dog was the browser's back button.
  test("add-dog page can be cancelled when the user already has a dog", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/profile");
    await page.locator('a[href="/onboarding"]').click();
    await page.waitForURL("**/onboarding");

    await page.getByRole("link", { name: "Cancel" }).click();
    await page.waitForURL("**/profile");
    expect(await dogNames()).toEqual([firstDogName]);
  });

  test("adding a dog makes it active with a day-0 dashboard, and switching back restores the first dog", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/onboarding");
    await page.fill("#name", "Pixel");
    await page.fill("#breed", "Corgi");
    await page.fill("#birthday", "2024-06-15");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/dashboard", { timeout: 15000 });

    await expect(page.locator("header h1")).toHaveText("Pixel");
    await expect(page.locator("button", { hasText: /days? focus/ })).toContainText("0");

    await page.goto("/profile");
    const pixelCard = page.locator("div.rounded-2xl", {
      has: page.locator("h3", { hasText: "Pixel" }),
    });
    await expect(pixelCard).toContainText("Active");
    await expect(pixelCard).toContainText("Corgi");
    await expect(pixelCard).toContainText(/\dy( \d+m)? old|\d years? old/);

    // Switch back from the profile card.
    await page.locator("button", { hasText: "Tap to make active" }).click();
    const firstCard = page.locator("div.rounded-2xl", {
      has: page.locator("h3", { hasText: firstDogName }),
    });
    await expect(firstCard).toContainText("Active", { timeout: 10000 });
    await page.goto("/dashboard");
    await expect(page.locator("header h1")).toHaveText(firstDogName);
  });

  test("editing a dog validates the name and saves changes", async ({ page }) => {
    await login(page);
    await page.goto("/profile");
    const card = await openEdit(page, "Pixel");
    const nameInput = card.locator('input[type="text"]').first();

    await nameInput.fill("n".repeat(51));
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.locator("text=Dog name too long (max 50 characters)")).toBeVisible();

    await nameInput.fill("   ");
    await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();

    await nameInput.fill("  Pixel Two  ");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("h3", { hasText: "Pixel Two" })).toBeVisible({ timeout: 10000 });
    expect(await dogNames()).toEqual([firstDogName, "Pixel Two"]);

    // Cancel discards edits.
    const again = await openEdit(page, "Pixel Two");
    await again.locator('input[type="text"]').first().fill("Discarded");
    await again.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator("h3", { hasText: "Pixel Two" })).toBeVisible();
    expect(await dogNames()).toEqual([firstDogName, "Pixel Two"]);
  });

  // Regression: only the date input's max attribute stopped a future birthday.
  // With it bypassed the server stored the date and the profile showed
  // "< 1 month old" indefinitely.
  test("a future birthday is rejected by the server", async ({ page }) => {
    await login(page);
    await page.goto("/profile");
    const card = await openEdit(page, "Pixel Two");
    const dateInput = card.locator('input[type="date"]');
    await dateInput.evaluate((el) => el.removeAttribute("max"));
    await dateInput.fill("2031-01-01");
    await card.getByRole("button", { name: "Save" }).click();

    await expect(card.locator("text=Birthday can't be in the future")).toBeVisible();
    const { data } = await getAdmin()
      .from("dogs")
      .select("birthday")
      .eq("user_id", await getTestUserId())
      .eq("name", "Pixel Two")
      .single();
    expect(data?.birthday).toBe("2024-06-15");
  });

  test("deleting the active dog asks first, then falls back to the remaining dog", async ({
    page,
  }) => {
    const admin = getAdmin();
    const userId = await getTestUserId();
    const { data: pixel } = await admin
      .from("dogs")
      .select("id")
      .eq("user_id", userId)
      .eq("name", "Pixel Two")
      .single();
    await admin.from("user_profiles").update({ active_dog_id: pixel!.id }).eq("id", userId);

    await login(page);
    await expect(page.locator("header h1")).toHaveText("Pixel Two");
    await page.goto("/profile");

    const card = page.locator("div.rounded-2xl", {
      has: page.locator("h3", { hasText: "Pixel Two" }),
    });
    await card.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("h3", { hasText: "Delete Pixel Two?" })).toBeVisible();

    // Cancel keeps the dog.
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator("h3", { hasText: "Delete Pixel Two?" })).toHaveCount(0);
    expect(await dogNames()).toEqual([firstDogName, "Pixel Two"]);

    await card.getByRole("button", { name: "Delete" }).click();
    await page
      .locator("div.fixed")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(page.locator("h3", { hasText: "Pixel Two" })).toHaveCount(0, { timeout: 10000 });

    expect(await dogNames()).toEqual([firstDogName]);
    const { data: profile } = await admin
      .from("user_profiles")
      .select("active_dog_id")
      .eq("id", userId)
      .single();
    expect(profile?.active_dog_id).toBe(firstDogId);

    await page.goto("/dashboard");
    await expect(page.locator("header h1")).toHaveText(firstDogName);
    // Back to a single dog: delete is gone again.
    await page.goto("/profile");
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  });
});
