import { type Page } from "playwright/test";
import { loadE2EEnv } from "./env";

// Load env for any spec that imports these helpers (dev project preferred; see
// ./env.ts).
loadE2EEnv();

export const TEST_EMAIL = process.env.E2E_TEST_EMAIL!;
export const TEST_PASSWORD = process.env.E2E_TEST_PASSWORD!;

export async function login(page: Page) {
  await page.goto("/login");
  await page.fill('input[type="email"]', TEST_EMAIL);
  await page.fill('input[type="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard");
}
