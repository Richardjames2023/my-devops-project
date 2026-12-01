const { defineConfig, devices } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: "pnpm dev -- --hostname 127.0.0.1",
    url: "http://127.0.0.1:3000/login",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:5000/api/v1",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "playwright-test-site-key",
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: "playwright-test-google-client",
      NEXT_PUBLIC_FACEBOOK_APP_ID: "playwright-test-facebook-app",
    },
  },
});
