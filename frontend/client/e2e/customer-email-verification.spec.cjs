const { test, expect } = require("@playwright/test");
const api = "**/api/v1";


test("valid verification link verifies once and shows success", async ({ page }) => {
  let calls = 0;

  await page.route(`${api}/auth/verify-email`, async (route) => {
    calls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        message: "Your email address has been verified.",
      }),
    });
  });

  await page.goto("/verify-email#token=" + "v".repeat(64));

  await expect(
    page.getByRole("heading", { name: "Email verified!" }),
  ).toBeVisible();

  // NEW: Confirm the token has disappeared from the browser URL.
  await expect(page).toHaveURL(/\/verify-email$/);
  expect(page.url()).not.toContain("v".repeat(64));

  await expect(
    page.getByRole("link", { name: "Continue to Sign In" }),
  ).toHaveAttribute("href", "/login");

  expect(calls).toBe(1);
});


test("expired verification link shows the backend error and recovery path", async ({ page }) => {
  await page.route(`${api}/auth/verify-email`, (route) => route.fulfill({
    status: 410, contentType: "application/json", body: JSON.stringify({ message: "This verification link has expired." }),
  }));
  await page.goto("/verify-email?token=" + "e".repeat(64));
  await expect(page.getByRole("heading", { name: "Verification unsuccessful" })).toBeVisible();

  // Confirm the sensitive token has been removed from the browser URL.
  await expect(page).toHaveURL(/\/verify-email$/);

  await expect(page.getByText("This verification link has expired.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to registration" })).toBeVisible();
});

test("unverified login offers resend and displays the generic response", async ({ page }) => {
  let resendBody;
  await page.route(`${api}/auth/login`, (route) => route.fulfill({
    status: 403, contentType: "application/json", body: JSON.stringify({ message: "Please verify your email address before logging in" }),
  }));
  await page.route(`${api}/auth/verify-email/resend`, async (route) => {
    resendBody = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "If an unverified account exists for this email, a verification link will be sent." }) });
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill("customer@example.com");
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("CorrectHorseBattery1!");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByRole("button", { name: "Resend verification email" })).toBeVisible();
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByText(/If an unverified account exists/)).toBeVisible();
  expect(resendBody).toEqual({ email: "customer@example.com" });
});

test("registration conflict gives neutral guidance and allows resend", async ({ page }) => {
  let resendBody;
  await page.addInitScript(() => {
    window.turnstile = {
      render: (_container, options) => { window.__turnstileCallback = options.callback; options.callback("playwright-turnstile-token"); return "test-widget"; },
      reset: () => {}, remove: () => {},
    };
  });
  await page.route(`${api}/auth/register`, (route) => route.fulfill({
    status: 409, contentType: "application/json", body: JSON.stringify({ message: "Unable to create account", code: "EMAIL_ALREADY_EXISTS" }),
  }));
  await page.route(`${api}/auth/verify-email/resend`, async (route) => {
    resendBody = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "If an unverified account exists for this email, a verification link will be sent." }) });
  });
  await page.goto("/register");
  await page.getByLabel("First name *").fill("Ada");
  await page.getByLabel("Last name *").fill("Lovelace");
  await page.getByLabel("Email address *").fill("ada@example.com");
  await page.getByLabel("Phone number *").fill("8012345678");
  await page.getByRole("textbox", { name: "Password *", exact: true }).fill("StrongPassword123!");
  await page.getByLabel("Confirm password *").fill("StrongPassword123!");
  await page.getByLabel(/I have read and agree/).check();
  await expect.poll(() => page.evaluate(() => typeof window.__turnstileCallback)).toBe("function");
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("heading", { name: "Already registered?" })).toBeVisible();
  await expect(page.getByText(/may already exist/)).toBeVisible();
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByText(/If an unverified account exists/)).toBeVisible();
  expect(resendBody).toEqual({ email: "ada@example.com" });
});

test("phone-number conflict does not display the existing-email verification screen", async ({ page }) => {
  await page.addInitScript(() => {
    window.turnstile = {
      render: (_container, options) => { window.__turnstileCallback = options.callback; options.callback("playwright-turnstile-token"); return "test-widget"; },
      reset: () => {}, remove: () => {},
    };
  });
  await page.route(`${api}/auth/register`, (route) => route.fulfill({
    status: 409,
    contentType: "application/json",
    body: JSON.stringify({
      message: "This phone number cannot be used for this registration.",
      code: "PHONE_ALREADY_EXISTS",
    }),
  }));

  await page.goto("/register");
  await page.getByLabel("First name *").fill("Ada");
  await page.getByLabel("Last name *").fill("Lovelace");
  await page.getByLabel("Email address *").fill("new-customer@example.com");
  await page.getByLabel("Phone number *").fill("8012345678");
  await page.getByRole("textbox", { name: "Password *", exact: true }).fill("StrongPassword123!");
  await page.getByLabel("Confirm password *").fill("StrongPassword123!");
  await page.getByLabel(/I have read and agree/).check();
  await expect.poll(() => page.evaluate(() => typeof window.__turnstileCallback)).toBe("function");
  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(page.getByText("This phone number cannot be used for this registration.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Already registered?" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resend verification email" })).toHaveCount(0);
});

test("Google sign-in pending verification offers resend without creating a session", async ({ page }) => {
  await page.addInitScript(() => {
    window.google = { accounts: { id: {
      initialize: (options) => { window.__googleCallback = options.callback; },
      renderButton: (parent) => { const button = document.createElement("button"); button.type = "button"; button.textContent = "Google test sign-in"; button.onclick = () => window.__googleCallback({ credential: "mock-google-id-token" }); parent.appendChild(button); },
    } } };
  });
  let resendBody;
  await page.route(`${api}/auth/google`, (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ verificationRequired: true, email: "google-user@example.com", message: "Verify your email address to finish signing in." }),
  }));
  await page.route(`${api}/auth/verify-email/resend`, async (route) => {
    resendBody = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "If an unverified account exists for this email, a verification link will be sent." }) });
  });
  await page.goto("/login");
  await expect(page.locator(".customer-auth-socials button").filter({ hasText: "Google test sign-in" })).toBeVisible({ timeout: 10000 });
  await page.locator(".customer-auth-socials button").filter({ hasText: "Google test sign-in" }).click();
  await expect(page.getByText("Verify your email address to finish signing in.")).toBeVisible();
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByText(/If an unverified account exists/)).toBeVisible();
  expect(resendBody).toEqual({ email: "google-user@example.com" });
  await expect(page).not.toHaveURL(/account/);
});

test("Facebook sign-in pending verification offers resend", async ({ page }) => {
  await page.addInitScript(() => {
    window.FB = { init: () => {}, login: (callback) => callback({ authResponse: { accessToken: "mock-facebook-access-token" } }) };
  });
  let resendBody;
  await page.route(`${api}/auth/facebook`, (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ verificationRequired: true, email: "facebook-user@example.com", message: "Verify your email address to finish signing in." }),
  }));
  await page.route(`${api}/auth/verify-email/resend`, async (route) => {
    resendBody = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "If an unverified account exists for this email, a verification link will be sent." }) });
  });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continue with Facebook" })).toBeEnabled({ timeout: 10000 });
  await page.getByRole("button", { name: "Continue with Facebook" }).click();
  await expect(page.getByText("Verify your email address to finish signing in.")).toBeVisible();
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByText(/If an unverified account exists/)).toBeVisible();
  expect(resendBody).toEqual({ email: "facebook-user@example.com" });
  await expect(page).not.toHaveURL(/account/);
});
