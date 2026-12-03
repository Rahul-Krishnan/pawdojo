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

// Collect the console errors and uncaught exceptions a page produces, so a
// spec can assert a flow is clean. The dev-only CSP block of Vercel's debug
// analytics scripts is ignored: it never happens in production, where those
// scripts are served from the app's own origin.
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (text.includes("va.vercel-scripts.com")) return;
    errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
  return errors;
}

// Total XP as shown on the dashboard belt card ("<n> XP").
export async function readDashboardXp(page: Page): Promise<number> {
  const text = await page.locator("text=/^\\d+ XP$/").first().innerText();
  return Number.parseInt(text, 10);
}

// Submit the session-log form on a lesson page and wait for the celebration.
// Returns how long the log took. If awards were earned their popup is
// dismissed, so the caller always ends up back on the dashboard.
export async function submitSessionLog(page: Page): Promise<number> {
  const startedAt = Date.now();
  await page.locator('button[type="submit"]').click();
  await page
    .locator('text="Session logged!"')
    .waitFor({ state: "visible", timeout: 30000 });
  const elapsedMs = Date.now() - startedAt;

  // The celebration waits for Continue. With awards their popup follows and
  // waits for "Awesome!"; without them Continue goes to the dashboard.
  await page.getByRole("button", { name: "Continue" }).click();
  const awesome = page.locator('button:has-text("Awesome!")');
  await Promise.race([
    awesome.waitFor({ state: "visible", timeout: 20000 }).catch(() => {}),
    page.waitForURL("**/dashboard", { timeout: 20000 }).catch(() => {}),
  ]);
  if (await awesome.isVisible()) await awesome.click();
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  return elapsedMs;
}
