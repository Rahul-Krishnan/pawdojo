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

// The account timezone decides when a streak day ends and when the daily XP
// cap resets, so a wrong value quietly breaks the core loop.

let snapshot: AccountSnapshot;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  snapshot = await snapshotAccount();
});

test.afterAll(async () => {
  if (snapshot) await restoreAccount(snapshot);
});

async function storedTimezone(): Promise<string> {
  return (await storedProfile()).timezone;
}

async function storedProfile(): Promise<{ timezone: string; timezone_set: boolean }> {
  const { data } = await getAdmin()
    .from("user_profiles")
    .select("timezone, timezone_set")
    .eq("id", await getTestUserId())
    .single();
  return data as { timezone: string; timezone_set: boolean };
}

// Leave the account with no dogs, as a brand-new user has. afterAll restores
// the real dog (and everything hanging off it) from the snapshot.
async function removeAllDogs() {
  const { error } = await getAdmin()
    .from("dogs")
    .delete()
    .eq("user_id", await getTestUserId());
  expect(error).toBeNull();
}

test.describe("timezone picker", () => {
  test("changing the timezone saves and shows the new value", async ({ page }) => {
    await resetAccount({ timezone: "UTC" });
    await login(page);
    await page.goto("/profile");
    await expect(page.locator("text=Timezone: UTC")).toBeVisible();

    await page.getByRole("button", { name: "Change" }).click();
    await page.locator("select").selectOption("Asia/Tokyo");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.locator("text=Timezone: Asia/Tokyo")).toBeVisible({ timeout: 10000 });
    // Saved, and recorded as the user's own choice.
    expect(await storedProfile()).toEqual({ timezone: "Asia/Tokyo", timezone_set: true });
  });

  // Regression: a stored zone outside the picker's short list had no matching
  // <option>, so the select displayed "America/New York" while still holding
  // the old value, and Save changed nothing.
  test("a timezone outside the common list is shown as selected, and can be changed", async ({
    page,
  }) => {
    await resetAccount({ timezone: "America/Phoenix" });
    await login(page);
    await page.goto("/profile");
    await expect(page.locator("text=Timezone: America/Phoenix")).toBeVisible();

    await page.getByRole("button", { name: "Change" }).click();
    const select = page.locator("select");
    await expect(select).toHaveValue("America/Phoenix");
    expect(
      await select.evaluate(
        (el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent
      )
    ).toBe("America/Phoenix");

    // Cancel leaves it alone.
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(await storedTimezone()).toBe("America/Phoenix");

    await page.getByRole("button", { name: "Change" }).click();
    await page.locator("select").selectOption("America/Denver");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("text=Timezone: America/Denver")).toBeVisible({ timeout: 10000 });
    expect(await storedTimezone()).toBe("America/Denver");
  });
});

// Accounts are created with timezone 'UTC' and nothing ever set it, so for a
// user in California the streak day ended at 4pm. Creating a dog now adopts
// the browser's zone, but only until the timezone has been set once
// (user_profiles.timezone_set): a zone the user picked is never overwritten.
test.describe("timezone adoption when a dog is created", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  async function addDog(page: import("playwright/test").Page, name: string) {
    await page.goto("/onboarding");
    await page.fill("#name", name);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/dashboard", { timeout: 15000 });
    await expect(page.locator("header h1")).toHaveText(name);
  }

  test("a new user's first dog adopts the browser timezone, once", async ({ page }) => {
    await resetAccount({ timezone: "UTC" });
    await removeAllDogs();

    await login(page);
    // No dogs: the dashboard sends a new user to onboarding.
    await page.waitForURL("**/onboarding", { timeout: 15000 });
    await expect(page.locator("h1")).toHaveText("Tell us about your dog");
    // Nothing to go back to yet, so no cancel link.
    await expect(page.getByRole("link", { name: "Cancel" })).toHaveCount(0);

    await page.fill("#name", "Tz Pup");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/dashboard", { timeout: 15000 });
    expect(await storedProfile()).toEqual({
      timezone: "America/Los_Angeles",
      timezone_set: true,
    });

    // The user then picks another zone in their profile; a second dog keeps it.
    await page.goto("/profile");
    await page.getByRole("button", { name: "Change" }).click();
    await page.locator("select").selectOption("Europe/Paris");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("text=Timezone: Europe/Paris")).toBeVisible({ timeout: 10000 });

    await addDog(page, "Tz Pup Two");
    expect(await storedTimezone()).toBe("Europe/Paris");
  });

  // Review finding: "has no dogs" was used to mean "never chose a timezone".
  // The profile page is reachable before the first dog exists, and a zone
  // picked there was silently replaced by the browser's.
  test("a timezone picked before the first dog exists is kept", async ({ page }) => {
    await resetAccount({ timezone: "UTC" });
    await removeAllDogs();

    await login(page);
    await page.waitForURL("**/onboarding", { timeout: 15000 });
    await page.goto("/profile");
    await page.getByRole("button", { name: "Change" }).click();
    await page.locator("select").selectOption("Asia/Tokyo");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("text=Timezone: Asia/Tokyo")).toBeVisible({ timeout: 10000 });

    await addDog(page, "Tokyo Pup");
    expect(await storedProfile()).toEqual({ timezone: "Asia/Tokyo", timezone_set: true });
  });

  test("a deliberately chosen UTC is kept", async ({ page }) => {
    await resetAccount({ timezone: "UTC", timezoneSet: true });
    await login(page);
    await addDog(page, "Utc Pup");
    expect(await storedProfile()).toEqual({ timezone: "UTC", timezone_set: true });
  });

  // Accounts that already have a dog and were left on the default get fixed
  // the next time they add one.
  test("an existing account still on the untouched default adopts on its next dog", async ({
    page,
  }) => {
    await resetAccount({ timezone: "UTC", timezoneSet: false });
    await login(page);
    await addDog(page, "Late Pup");
    expect(await storedProfile()).toEqual({
      timezone: "America/Los_Angeles",
      timezone_set: true,
    });
  });
});
