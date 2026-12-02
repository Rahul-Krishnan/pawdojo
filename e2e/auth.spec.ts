import { test, expect } from "playwright/test";
import { login, TEST_EMAIL } from "./helpers";

test.describe("Auth flow", () => {
  test("login form has email, password, submit, forgot password, and create account", async ({ page }) => {
    await page.goto("/login");

    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toContainText("Log In");
    await expect(page.locator('button:has-text("Forgot password?")')).toBeVisible();
    await expect(page.locator('button:has-text("Create an account")')).toBeVisible();
  });

  test("clicking 'Create an account' switches to signup mode", async ({ page }) => {
    await page.goto("/login");

    await page.click('button:has-text("Create an account")');

    await expect(page.locator('button[type="submit"]')).toContainText("Sign Up");

    await expect(page.locator('button:has-text("Already have an account?")')).toBeVisible();

    await expect(page.locator('button:has-text("Forgot password?")')).not.toBeVisible();
  });

  test("clicking 'Already have an account?' switches back to login mode", async ({ page }) => {
    await page.goto("/login");

    await page.click('button:has-text("Create an account")');
    await expect(page.locator('button[type="submit"]')).toContainText("Sign Up");

    await page.click('button:has-text("Already have an account?")');
    await expect(page.locator('button[type="submit"]')).toContainText("Log In");
    await expect(page.locator('button:has-text("Forgot password?")')).toBeVisible();
  });

  test("clicking 'Forgot password?' switches to forgot mode", async ({ page }) => {
    await page.goto("/login");

    await page.click('button:has-text("Forgot password?")');

    // Submit button should say "Send Reset Link"
    await expect(page.locator('button[type="submit"]')).toContainText("Send Reset Link");

    // Password field should be hidden
    await expect(page.locator('input[type="password"]')).not.toBeVisible();

    // Email field should still be visible
    await expect(page.locator('input[type="email"]')).toBeVisible();

    // Should show "Back to login"
    await expect(page.locator('button:has-text("Back to login")')).toBeVisible();
  });

  test("clicking 'Back to login' returns from forgot mode", async ({ page }) => {
    await page.goto("/login");

    await page.click('button:has-text("Forgot password?")');
    await expect(page.locator('input[type="password"]')).not.toBeVisible();

    await page.click('button:has-text("Back to login")');
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toContainText("Log In");
  });

  test("login with wrong password shows error", async ({ page }) => {
    await page.goto("/login");

    await page.fill('input[type="email"]', TEST_EMAIL);
    await page.fill('input[type="password"]', "wrongpassword123");
    await page.click('button[type="submit"]');

    await expect(page.locator("text=Invalid login credentials")).toBeVisible({ timeout: 10000 });
  });

  test("login with valid credentials redirects to dashboard", async ({ page }) => {
    await login(page);
    expect(page.url()).toContain("/dashboard");
  });

  test("authenticated user on /login is redirected to dashboard", async ({ page }) => {
    await login(page);

    // Going back to /login while authenticated; middleware should 307 us to /dashboard.
    await page.goto("/login", { waitUntil: "networkidle" });
    expect(page.url()).toContain("/dashboard");
  });

  test("reset password page is accessible", async ({ page }) => {
    await page.goto("/reset-password");

    // Should show the page (not redirect to login) since it's in public paths
    await expect(page.locator("h1")).toContainText("Set New Password");
    await expect(page.locator('input[placeholder="New password"]')).toBeVisible();
    await expect(page.locator('input[placeholder="Confirm new password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toContainText("Update Password");
  });

  test("reset password form validates matching passwords", async ({ page }) => {
    await page.goto("/reset-password");

    await page.fill('input[placeholder="New password"]', "newpass123");
    await page.fill('input[placeholder="Confirm new password"]', "differentpass");
    await page.click('button[type="submit"]');

    await expect(page.locator("text=Passwords don't match")).toBeVisible();
  });

  test("sign out button works", async ({ page }) => {
    await login(page);

    await page.goto("/profile");

    await page.click('button:has-text("Sign Out")');

    // Should redirect to login
    await page.waitForURL("**/login", { timeout: 10000 });
  });

  test("forgot password submits and shows response", async ({ page }) => {
    await page.goto("/login");

    await page.click('button:has-text("Forgot password?")');
    await page.fill('input[type="email"]', TEST_EMAIL);
    await page.click('button[type="submit"]');

    // Should show either success or rate limit message (Supabase rate limits in test)
    await expect(
      page.locator("text=Check your email").or(page.locator("text=rate limit"))
    ).toBeVisible({ timeout: 10000 });
  });

  // Regression: the auth callback redirects to /login?error=auth_failed when a
  // confirmation or reset link is expired or already used, but the login page
  // ignored the parameter, so the user landed on a blank form with no idea
  // why the link had not worked.
  test("a failed auth link explains itself on the login page", async ({ page }) => {
    await page.goto("/login?error=auth_failed");

    // Scoped to the form: Next.js adds its own role="alert" route announcer.
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "That link is invalid or has expired"
    );
    // The form is still usable.
    await expect(page.locator('button[type="submit"]')).toContainText("Log In");
  });

  test("an invalid auth callback code lands on the login page with the explanation", async ({
    page,
  }) => {
    await page.goto("/api/auth/callback?code=not-a-real-code");
    await page.waitForURL("**/login?error=auth_failed");
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "That link is invalid or has expired"
    );
  });

  // Review finding: names inherited from Object.prototype slipped through the
  // "known codes only" lookup and crashed the page for anyone given the link.
  test("an unknown or hostile error code is ignored and the form still works", async ({
    page,
  }) => {
    for (const code of ["constructor", "__proto__", "toString", "nope"]) {
      const response = await page.goto(`/login?error=${code}`);
      expect(response?.status(), `status for ?error=${code}`).toBe(200);
      await expect(page.locator('button[type="submit"]')).toContainText("Log In");
      await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
    }
  });

  test("the login page shows no error without the error parameter", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator('button[type="submit"]')).toContainText("Log In");
    await expect(page.locator("text=That link is invalid")).toHaveCount(0);
  });
});
