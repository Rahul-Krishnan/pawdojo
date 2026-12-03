import { test, expect, type Page } from "playwright/test";
import { login, readDashboardXp } from "./helpers";
import {
  snapshotAccount,
  restoreAccount,
  resetAccount,
  getAdmin,
  getTestUserId,
  type AccountSnapshot,
} from "./account";

// Archiving a dog: it leaves the dashboard and the dog switcher, keeps
// everything it has, and comes back exactly as it was. Before this the only
// way to put a dog away was to delete it and its history.

let snapshot: AccountSnapshot;
let firstDogName: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  snapshot = await snapshotAccount();
  const firstDogId = await resetAccount();
  firstDogName = snapshot.dogs.find((d) => d.id === firstDogId)?.name as string;
});

test.afterAll(async () => {
  if (snapshot) await restoreAccount(snapshot);
});

async function dogRow(name: string) {
  const { data } = await getAdmin()
    .from("dogs")
    .select("id, total_xp, archived_at")
    .eq("user_id", await getTestUserId())
    .eq("name", name)
    .single();
  return data as { id: string; total_xp: number; archived_at: string | null };
}

async function activeDogId(): Promise<string> {
  const { data } = await getAdmin()
    .from("user_profiles")
    .select("active_dog_id")
    .eq("id", await getTestUserId())
    .single();
  return data?.active_dog_id as string;
}

function dogCard(page: Page, name: string) {
  return page.locator("div.rounded-2xl", {
    has: page.locator("h3", { hasText: name }),
  });
}

function archivedSection(page: Page) {
  return page.locator("section", {
    has: page.getByRole("heading", { name: "Archived" }),
  });
}

test.describe("archiving a dog", () => {
  test("the only dog cannot be archived", async ({ page }) => {
    await login(page);
    await page.goto("/profile");
    await expect(page.locator("h3", { hasText: firstDogName })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Archive/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Archived" })).toHaveCount(0);
  });

  test("archiving the active dog moves it to Archived and makes another dog active", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/onboarding");
    await page.fill("#name", "Archie");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/dashboard", { timeout: 15000 });
    await expect(page.locator("header h1")).toHaveText("Archie");
    // Give Archie something to lose, to prove archiving keeps it.
    const archie = await dogRow("Archie");
    await getAdmin().from("dogs").update({ total_xp: 120 }).eq("id", archie.id);

    await page.goto("/profile");
    await dogCard(page, "Archie").getByRole("button", { name: "Archive Archie" }).click();

    await expect(archivedSection(page).locator("h3", { hasText: "Archie" })).toBeVisible({
      timeout: 10000,
    });
    await expect(dogCard(page, firstDogName)).toContainText("Active");

    const after = await dogRow("Archie");
    expect(after.archived_at).not.toBeNull();
    expect(after.total_xp).toBe(120);
    expect(await activeDogId()).toBe((await dogRow(firstDogName)).id);

    // Gone from the dashboard and its dog switcher.
    await page.goto("/dashboard");
    await expect(page.locator("header h1")).toHaveText(firstDogName);
    await page.locator("header h1").click();
    await expect(page.locator("header").getByRole("button", { name: "Archie" })).toHaveCount(0);
  });

  test("the last unarchived dog can be neither archived nor deleted, and an archived dog cannot be made active", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/profile");

    const firstCard = dogCard(page, firstDogName);
    await expect(firstCard.getByRole("button", { name: /^Archive/ })).toHaveCount(0);
    await expect(firstCard.getByRole("button", { name: "Delete" })).toHaveCount(0);

    const archivedCard = archivedSection(page).locator("div.rounded-2xl", {
      has: page.locator("h3", { hasText: "Archie" }),
    });
    await expect(archivedCard).not.toContainText("Tap to make active");
    await expect(archivedCard.getByRole("button", { name: "Edit" })).toHaveCount(0);
  });

  test("unarchiving brings the dog back with its progress, without making it active", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Unarchive Archie" }).click();

    await expect(page.getByRole("heading", { name: "Archived" })).toHaveCount(0, {
      timeout: 10000,
    });
    const card = dogCard(page, "Archie");
    await expect(card).toContainText("Tap to make active");
    await expect(dogCard(page, firstDogName)).toContainText("Active");
    expect((await dogRow("Archie")).archived_at).toBeNull();

    await card.locator("button", { hasText: "Tap to make active" }).click();
    await expect(card).toContainText("Active", { timeout: 10000 });
    await page.goto("/dashboard");
    await expect(page.locator("header h1")).toHaveText("Archie");
    expect(await readDashboardXp(page)).toBe(120);
  });

  test("an archived dog can be deleted", async ({ page }) => {
    await login(page);
    await page.goto("/profile");
    // Archie is active again; archive it once more, then delete it from there.
    await dogCard(page, "Archie").getByRole("button", { name: "Archive Archie" }).click();
    const archived = archivedSection(page);
    await expect(archived.locator("h3", { hasText: "Archie" })).toBeVisible({ timeout: 10000 });

    await archived.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("h3", { hasText: "Delete Archie?" })).toBeVisible();
    await page.locator("div.fixed").getByRole("button", { name: "Delete", exact: true }).click();

    await expect(page.locator("h3", { hasText: "Archie" })).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByRole("heading", { name: "Archived" })).toHaveCount(0);
    await expect(dogCard(page, firstDogName)).toContainText("Active");
  });
});
